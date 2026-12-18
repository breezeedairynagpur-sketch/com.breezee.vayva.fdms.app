
const { pool } = require("../../config/database");
const { hashPassword } = require("../auth/auth.helpers");
const crypto = require("crypto");

// =====================================================
// HELPERS
// =====================================================

const EMPLOYEE_ROLES = [
    "admin",
    "production",
    "delivery",
    "manager",
    "staff"
];

const requiredId = (value, name = "id") => {
    const id = Number(value);

    if (!Number.isInteger(id) || id <= 0) {
        throw new Error(`Invalid ${name}`);
    }

    return id;
};

const clean = value =>
    value === undefined || value === null || value === ""
        ? null
        : String(value).trim();

const validateRole = role => {
    if (!EMPLOYEE_ROLES.includes(role)) {
        throw new Error("Invalid employee role");
    }
};
const generateEmployeeCode = () =>
    `EMP${crypto.randomBytes(3).toString("hex").slice(0, 5).toUpperCase()}`;

const generateTemporaryPassword = () =>
    `Breezee@${crypto.randomBytes(4).toString("hex")}`;

const normalizeEmployeeData = data => {
    const firstName = clean(data.first_name);
    const lastName = clean(data.last_name);

    if (!firstName) {
        throw new Error("First name is required");
    }

    if (!data.mobile) {
        throw new Error("Mobile number is required");
    }

    if (!/^\d{10,15}$/.test(String(data.mobile).trim())) {
        throw new Error("Invalid mobile number");
    }

    const fullName = `${firstName} ${lastName || ""}`.trim();

    return {
        first_name: firstName,
        last_name: lastName,
        full_name: fullName,
        mobile: String(data.mobile).trim(),
        email: clean(data.email),
        employee_role: data.employee_role,
        designation: clean(data.designation),
        department: clean(data.department),
        joining_date: clean(data.joining_date),
        alternate_mobile: clean(data.alternate_mobile),
        address: clean(data.address),
        salary:
            data.salary === undefined ||
            data.salary === null ||
            data.salary === ""
                ? null
                : Number(data.salary)
    };
};

const validateEmployeeData = data => {
    validateRole(data.employee_role);

    if (data.salary !== null && (
        !Number.isFinite(data.salary) ||
        data.salary < 0
    )) {
        throw new Error("Invalid salary");
    }

    if (
        data.alternate_mobile &&
        !/^\d{10,15}$/.test(data.alternate_mobile)
    ) {
        throw new Error("Invalid alternate mobile number");
    }
};

// =====================================================
// LIST EMPLOYEES + KPI
// GET /api/admin/employees
// =====================================================

async function getAdminEmployees(filters = {}) {

    const search = clean(filters.search);
    const role = clean(filters.role);
    const status = clean(filters.status);

    const where = [
        "u.account_type = 'employee'"
    ];

    const params = [];

    if (search) {
        where.push(`
            (
                ep.full_name LIKE ?
                OR ep.employee_code LIKE ?
                OR ep.mobile LIKE ?
                OR ep.email LIKE ?
                OR ep.designation LIKE ?
                OR ep.department LIKE ?
            )
        `);

        const s = `%${search}%`;

        params.push(s, s, s, s, s, s);
    }

    if (role && role !== "all") {
        validateRole(role);

        where.push("ep.employee_role = ?");
        params.push(role);
    }

    if (status && status !== "all") {
        if (!["active", "inactive", "terminated", "blocked"].includes(status)) {
            throw new Error("Invalid employee status filter");
        }

        if (status === "blocked") {
            where.push("u.status = 'blocked'");
        } 
        else {
                where.push("ep.employment_status = ?");
                params.push(status);
            }
    }

    const whereSQL = where.join(" AND ");

    const [employees] = await pool.execute(`
        SELECT
            ep.id,
            ep.user_id,
            ep.employee_code,
            ep.first_name,
            ep.last_name,
            ep.full_name,
            ep.mobile,
            ep.email,
            ep.employee_role,
            ep.designation,
            ep.department,
            ep.joining_date,
            ep.alternate_mobile,
            ep.address,
            ep.salary,
            ep.employment_status,
            ep.last_login_at,
            ep.created_at,
            ep.updated_at,
            u.status AS user_status,
            u.user_role,
            u.last_login_at AS user_last_login
        FROM employee_profiles ep
        INNER JOIN users u ON u.id = ep.user_id
        WHERE ${whereSQL}
        ORDER BY ep.created_at DESC
    `, params);

    // KPI should represent all non-deleted employees,
    // irrespective of the applied list filters.
    const [kpiRows] = await pool.execute(`
        SELECT
            COUNT(*) AS total_employees,
            SUM(ep.employment_status = 'active'
                AND u.status = 'active') AS active_employees,
            SUM(ep.employment_status = 'inactive'
                OR u.status = 'inactive') AS inactive_employees,
            SUM(u.status = 'blocked') AS blocked_employees,
            SUM(ep.employment_status = 'terminated') AS terminated_employees,
            SUM(ep.employee_role = 'admin') AS admins,
            SUM(ep.employee_role = 'production') AS production,
            SUM(ep.employee_role = 'delivery') AS delivery,
            SUM(ep.employee_role = 'manager') AS managers,
            SUM(ep.employee_role = 'staff') AS staff
        FROM employee_profiles ep
        INNER JOIN users u ON u.id = ep.user_id
        WHERE  u.account_type = 'employee'
    `);

    return {
        kpi: kpiRows[0],
        employees
    };
}

// =====================================================
// GET EMPLOYEE DETAILS
// GET /api/admin/employees/:id
// =====================================================

async function getAdminEmployeeDetails(employeeId) {

    const id = requiredId(employeeId, "employeeId");

    const [employees] = await pool.execute(`
        SELECT
            ep.*,
            u.user_code,
            u.status AS user_status,
            u.user_role,
            u.account_type,
            u.email_verified,
            u.mobile_verified,
            u.last_login_at AS auth_last_login
        FROM employee_profiles ep
        INNER JOIN users u ON u.id = ep.user_id
        WHERE ep.id = ?
          AND u.account_type = 'employee'
        LIMIT 1
    `, [id]);

    if (!employees.length) {
        throw new Error("Employee not found");
    }

    return employees[0];
}

// =====================================================
// CREATE EMPLOYEE
// POST /api/admin/employees
// =====================================================

async function createAdminEmployee(data) {

    const employee = normalizeEmployeeData(data);

    validateEmployeeData(employee);

    const connection = await pool.getConnection();

    // Admin may supply a temporary password.
    // Otherwise one is generated.
    const temporaryPassword =
        clean(data.password) || generateTemporaryPassword();

    if (temporaryPassword.length < 8) {
        connection.release();
        throw new Error("Password must contain at least 8 characters");
    }

    const passwordHash = await hashPassword(temporaryPassword);

    const employeeCode = clean(data.employee_code) ||
        generateEmployeeCode();

    try {
        await connection.beginTransaction();

        // Duplicate check
        const [existing] = await connection.execute(`
            SELECT id
            FROM users
            WHERE deleted_at IS NULL
              AND (
                    mobile = ?
                    OR (? IS NOT NULL AND email = ?)
                  )
            LIMIT 1
            FOR UPDATE
        `, [
            employee.mobile,
            employee.email,
            employee.email
        ]);

        if (existing.length) {
            throw new Error("Mobile or email already registered");
        }

        // INSERT INTO AUTH USERS TABLE
        const [userResult] = await connection.execute(`
            INSERT INTO users (
                user_code,
                full_name,
                email,
                mobile,
                password_hash,
                status,
                email_verified,
                mobile_verified,
                user_role,
                employee_role,
                account_type
            )
            VALUES (?, ?, ?, ?, ?, 'active', 0, 0, ?, ?, 'employee')
        `, [
            employeeCode,
            employee.full_name,
            employee.email,
            employee.mobile,
            passwordHash,
            employee.employee_role,
            employee.employee_role
        ]);

        const userId = userResult.insertId;

        // INSERT EMPLOYEE PROFILE
        const [profileResult] = await connection.execute(`
            INSERT INTO employee_profiles (
                user_id,
                employee_code,
                first_name,
                last_name,
                full_name,
                mobile,
                email,
                password_hash,
                employee_role,
                designation,
                department,
                joining_date,
                alternate_mobile,
                address,
                salary,
                employment_status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
        `, [
            userId,
            employeeCode,
            employee.first_name,
            employee.last_name,
            employee.full_name,
            employee.mobile,
            employee.email,
            passwordHash,
            employee.employee_role,
            employee.designation,
            employee.department,
            employee.joining_date,
            employee.alternate_mobile,
            employee.address,
            employee.salary
        ]);

        await connection.commit();

        return {
            id: profileResult.insertId,
            user_id: userId,
            employee_code: employeeCode,
            full_name: employee.full_name,
            employee_role: employee.employee_role,
            mobile: employee.mobile,
            email: employee.email,
            employment_status: "active",
            user_status: "active",
            temporary_password: temporaryPassword,
            message: "Employee created successfully"
        };

    } catch (error) {
        await connection.rollback();

        if (error.code === "ER_DUP_ENTRY") {
            throw new Error(
                "Employee code, mobile or email already exists"
            );
        }

        throw error;
    } finally {
        connection.release();
    }
}

// =====================================================
// UPDATE EMPLOYEE
// PUT /api/admin/employees/:id
// =====================================================

async function updateAdminEmployee(employeeId, data) {

    const id = requiredId(employeeId, "employeeId");

    const employee = normalizeEmployeeData(data);

    validateEmployeeData(employee);

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [existing] = await connection.execute(`
            SELECT ep.id, ep.user_id, ep.employee_code, u.status
            FROM employee_profiles ep
            INNER JOIN users u ON u.id = ep.user_id
            WHERE ep.id = ?
            LIMIT 1
            FOR UPDATE
        `, [id]);

        if (!existing.length) {
            throw new Error("Employee not found");
        }

        const current = existing[0];

        // Check mobile/email uniqueness excluding this employee
        const [duplicates] = await connection.execute(`
            SELECT id
            FROM users
            WHERE deleted_at IS NULL
              AND id <> ?
              AND (
                    mobile = ?
                    OR (? IS NOT NULL AND email = ?)
                  )
            LIMIT 1
        `, [
            current.user_id,
            employee.mobile,
            employee.email,
            employee.email
        ]);

        if (duplicates.length) {
            throw new Error("Mobile or email already registered");
        }

        await connection.execute(`
            UPDATE users
            SET
                full_name = ?,
                email = ?,
                mobile = ?,
                user_role = ?,
                employee_role = ?
            WHERE id = ?
        `, [
            employee.full_name,
            employee.email,
            employee.mobile,
            employee.employee_role,
            employee.employee_role,
            current.user_id
        ]);

        await connection.execute(`
            UPDATE employee_profiles
            SET
                first_name = ?,
                last_name = ?,
                full_name = ?,
                mobile = ?,
                email = ?,
                employee_role = ?,
                designation = ?,
                department = ?,
                joining_date = ?,
                alternate_mobile = ?,
                address = ?,
                salary = ?
            WHERE id = ?
        `, [
            employee.first_name,
            employee.last_name,
            employee.full_name,
            employee.mobile,
            employee.email,
            employee.employee_role,
            employee.designation,
            employee.department,
            employee.joining_date,
            employee.alternate_mobile,
            employee.address,
            employee.salary,
            id
        ]);

        await connection.commit();

        return {
            id,
            user_id: current.user_id,
            employee_code: current.employee_code,
            message: "Employee updated successfully"
        };

    } catch (error) {
        await connection.rollback();

        if (error.code === "ER_DUP_ENTRY") {
            throw new Error("Mobile or email already exists");
        }

        throw error;
    } finally {
        connection.release();
    }
}

// =====================================================
// CHANGE EMPLOYEE STATUS
// PATCH /api/admin/employees/:id/status
// =====================================================

async function updateAdminEmployeeStatus(employeeId, status) {

    const id = requiredId(employeeId, "employeeId");

    const allowed = [
        "active",
        "inactive",
        "blocked",
        "terminated"
    ];

    if (!allowed.includes(status)) {
        throw new Error("Invalid employee status");
    }

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [employees] = await connection.execute(`
            SELECT ep.id, ep.user_id
            FROM employee_profiles ep
            INNER JOIN users u ON u.id = ep.user_id
            WHERE ep.id = ?
              AND ep.deleted_at IS NULL
              AND u.deleted_at IS NULL
            LIMIT 1
            FOR UPDATE
        `, [id]);

        if (!employees.length) {
            throw new Error("Employee not found");
        }

        const userId = employees[0].user_id;

        if (status === "blocked") {
            await connection.execute(`
                UPDATE users
                SET status = 'blocked'
                WHERE id = ?
            `, [userId]);

            await connection.execute(`
                UPDATE employee_profiles
                SET employment_status = 'inactive'
                WHERE id = ?
            `, [id]);
        } else if (status === "terminated") {
            await connection.execute(`
                UPDATE users
                SET status = 'inactive'
                WHERE id = ?
            `, [userId]);

            await connection.execute(`
                UPDATE employee_profiles
                SET employment_status = 'terminated'
                WHERE id = ?
            `, [id]);
        } else {
            await connection.execute(`
                UPDATE users
                SET status = ?
                WHERE id = ?
            `, [status, userId]);

            await connection.execute(`
                UPDATE employee_profiles
                SET employment_status = ?
                WHERE id = ?
            `, [status, id]);
        }

        await connection.commit();

        return {
            id,
            status,
            message: "Employee status updated successfully"
        };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// =====================================================
// ADMIN PASSWORD RESET
// PATCH /api/admin/employees/:id/reset-password
// =====================================================

async function resetAdminEmployeePassword(employeeId, data = {}) {

    const id = requiredId(employeeId, "employeeId");

    const password = clean(data.password) ||
        generateTemporaryPassword();

    if (password.length < 8) {
        throw new Error("Password must contain at least 8 characters");
    }

    const passwordHash = await hashPassword(password);

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [employees] = await connection.execute(`
            SELECT ep.id, ep.user_id
            FROM employee_profiles ep
            INNER JOIN users u ON u.id = ep.user_id
            WHERE ep.id = ?
              AND ep.deleted_at IS NULL
              AND u.deleted_at IS NULL
            LIMIT 1
            FOR UPDATE
        `, [id]);

        if (!employees.length) {
            throw new Error("Employee not found");
        }

        const userId = employees[0].user_id;

        // Keep password hashes in both records synchronized.
        await connection.execute(`
            UPDATE employee_profiles
            SET password_hash = ?
            WHERE id = ?
        `, [passwordHash, id]);

        await connection.execute(`
            UPDATE users
            SET password_hash = ?
            WHERE id = ?
        `, [passwordHash, userId]);

        await connection.commit();

        return {
            id,
            temporary_password: password,
            message: "Employee password reset successfully"
        };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// =====================================================
// SOFT DELETE EMPLOYEE
// DELETE /api/admin/employees/:id
// =====================================================

async function deleteAdminEmployee(employeeId) {

    const id = requiredId(employeeId, "employeeId");

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [employees] = await connection.execute(`
            SELECT ep.id, ep.user_id
            FROM employee_profiles ep
            INNER JOIN users u ON u.id = ep.user_id
            WHERE ep.id = ?
            LIMIT 1
            FOR UPDATE
        `, [id]);

        if (!employees.length) {
            throw new Error("Employee not found");
        }

        const userId = employees[0].user_id;

        await connection.execute(`
            UPDATE employee_profiles
            SET
                deleted_at = NOW(),
                employment_status = 'deleted'
            WHERE id = ?
        `, [id]);

        await connection.execute(`
            UPDATE users
            SET
                deleted_at = NOW(),
                status = 'inactive'
            WHERE id = ?
        `, [userId]);

        await connection.commit();

        return {
            id,
            message: "Employee removed successfully"
        };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// =====================================================
// EXPORT
// =====================================================

module.exports = {
    getAdminEmployees,
    getAdminEmployeeDetails,
    createAdminEmployee,
    updateAdminEmployee,
    updateAdminEmployeeStatus,
    resetAdminEmployeePassword,
    deleteAdminEmployee
};
