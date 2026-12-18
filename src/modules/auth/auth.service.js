const crypto = require("crypto");
const { pool } = require("../../config/database");

const { hashPassword, comparePassword, generateToken } = require("./auth.helpers");

    
// ==========================================
// VAYVA FDMS AUTH SERVICE
// ==========================================

// ==========================================
// RESET TOKEN HELPERS
// ==========================================

const generateResetToken = () => crypto.randomBytes(32).toString("hex");

const hashResetToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// ==========================================
// CUSTOMER SIGNUP
// ==========================================

const signup = async (data) => {
    const full_name = data.full_name || data.name;
    const { email, mobile, password } = data;

    if (!full_name || !mobile || !password) throw new Error("Required registration fields are missing");
    if (password.length < 8) throw new Error("Password must contain at least 8 characters");

    const passwordHash = await hashPassword(password);
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // CHECK EXISTING CUSTOMER
        const [existingUsers] = await connection.execute(
            `SELECT id FROM users
             WHERE (email = ? AND email IS NOT NULL) OR mobile = ?
             LIMIT 1 FOR UPDATE`,
            [email || null, mobile]
        );

        if (existingUsers.length > 0) throw new Error("Email or mobile already registered");

        // CHECK VERIFIED OTP
        const [verifiedOTP] = await connection.execute(
            `SELECT id FROM user_otp_logs
             WHERE mobile = ? AND purpose = 'registration' AND status = 'verified' AND expires_at > NOW()
             ORDER BY verified_at DESC LIMIT 1 FOR UPDATE`,
            [mobile]
        );

        if (!verifiedOTP.length) throw new Error("Please verify your mobile number first");

        const otpId = verifiedOTP[0].id;

        // GENERATE CUSTOMER CODE
        const userCode = `CUS${Date.now()}`;

        // INSERT CUSTOMER
        const [result] = await connection.execute(
            `INSERT INTO users (user_code, full_name, email, mobile, password_hash, status, email_verified, mobile_verified, user_role)
             VALUES (?, ?, ?, ?, ?, 'active', 0, 1, 'customer')`,
            [userCode, full_name.trim(), email || null, mobile, passwordHash]
        );

        // CONSUME VERIFIED OTP
        await connection.execute(
            `UPDATE user_otp_logs SET status = 'consumed', user_id = ?
             WHERE id = ? AND status = 'verified'`,
            [result.insertId, otpId]
        );

        await connection.commit();

        return {
            id: result.insertId,
            user_code: userCode,
            full_name: full_name.trim(),
            email: email || null,
            mobile,
            email_verified: 0,
            mobile_verified: 1,
            user_role: "customer"
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};


// ==========================================
// Staff LOGIN
//  EMPLOYEE
// ==========================================

const staffLogin = async (employeeCode, password) => { 

    if (!employeeCode || !password) {
        throw new Error("Employee Code and password are required");
    }

    let account = null;
    let accountType = null;
    let role = null;

    // CHECK CUSTOMER USING USER CODE
    const [customers] = await pool.execute(
        `SELECT id, user_code, full_name, email, mobile,
                password_hash, status, user_role
         FROM users
         WHERE user_code = ?
         AND deleted_at IS NULL
         LIMIT 1`,
        [employeeCode]
    );

    if (customers.length > 0) {
        account = customers[0];
        accountType = "customer";
        role = account.user_role;
    }

    // CHECK EMPLOYEE USING EMPLOYEE CODE
    if (!account) {

        const [employees] = await pool.execute(
            `SELECT id, employee_code, first_name, last_name,
                    full_name, email, mobile, password_hash,
                    employee_role, employment_status
             FROM employee_profiles
             WHERE employee_code = ?
             AND deleted_at IS NULL
             LIMIT 1`,
            [employeeCode]
        );

        if (employees.length > 0) {
            account = employees[0];
            accountType = "employee";
            role = account.employee_role;
        }
    }

    // ACCOUNT NOT FOUND
    if (!account) {
        throw new Error("Invalid Employee Code or password");
    }

    // ACCOUNT STATUS VALIDATION
    if (accountType === "customer") {

        if (account.status !== "active") {
            throw new Error("Employee Code account is inactive or blocked");
        }

    } else {

        if (account.employment_status !== "active") {
            throw new Error("Employee account is inactive");
        }

    }

    // VERIFY PASSWORD
    const isPasswordValid = await comparePassword(
        password,
        account.password_hash
    );

    if (!isPasswordValid) {
        throw new Error("Invalid Employee Code or password");
    }

    const applicationRole = role;

    // UPDATE CUSTOMER LAST LOGIN
    if (accountType === "customer") {
        await pool.execute(
            `UPDATE users
             SET last_login_at = NOW()
             WHERE id = ?`,
            [account.id]
        );
    }

    // GENERATE TOKEN
    const token = generateToken({
        id: account.id,
        account_type: accountType,
        role: applicationRole
    });

    // RETURN RESPONSE
    return {
        token,
        user: {
            id: account.id,
            account_type: accountType,
            user_code: account.user_code || account.employee_code,
            full_name: account.full_name,
            email: account.email,
            mobile: account.mobile,
            role: applicationRole
        }
    };
};




// ==========================================
// LOGIN
// CUSTOMER + EMPLOYEE
// ==========================================

const login = async (identifier, password) => {
    if (!identifier || !password) throw new Error("Email/mobile and password are required");

    let account = null;
    let accountType = null;
    let role = null;

    // CHECK CUSTOMER
    // const [customers] = await pool.execute(
    //     `SELECT id, user_code, full_name, email, mobile, password_hash, status, user_role
    //      FROM users
    //      WHERE (email = ? OR mobile = ?) AND deleted_at IS NULL
    //      LIMIT 1`,
    //     [identifier, identifier]
    // );
    const [customers] = await pool.execute(
    `SELECT
        u.id,
        u.user_code,
        u.full_name,
        u.email,
        u.mobile,
        u.password_hash,
        u.status,
        u.user_role,

        (
            SELECT ca.pincode
            FROM customer_addresses ca
            WHERE ca.customer_id = u.id
              AND ca.is_default = 1
              AND ca.status = 1
            LIMIT 1
        ) AS default_pincode

     FROM users u
     WHERE (u.email = ? OR u.mobile = ?)
       AND u.deleted_at IS NULL
     LIMIT 1`,
    [identifier, identifier]
);

    if (customers.length > 0) {
        account = customers[0];
        accountType = "customer";
        role = account.user_role;
    }

    // CHECK EMPLOYEE
    if (!account) {
       const [employees] = await pool.execute(
                `SELECT id, employee_code, first_name, last_name,
                        full_name, email, mobile, password_hash,
                        employee_role, employment_status
                FROM employee_profiles
                WHERE (email = ? OR mobile = ?)
                AND deleted_at IS NULL
                LIMIT 1`,
                [identifier, identifier]
            );

        if (employees.length > 0) {
            account = employees[0];
            accountType = "employee";
            role = account.employee_role;
        }
    }

    if (!account) throw new Error("Invalid login credentials");

    // ACCOUNT STATUS VALIDATION
    if (accountType === "customer") {
        if (account.status !== "active") throw new Error("Account is inactive or blocked");
    } else {
        if (account.employment_status !== "active") throw new Error("Employee account is inactive");
    }

    // VERIFY PASSWORD
    const isPasswordValid = await comparePassword(password, account.password_hash);
    if (!isPasswordValid) throw new Error("Invalid login credentials");

    const applicationRole = role;

    // UPDATE CUSTOMER LAST LOGIN
    if (accountType === "customer") {
        await pool.execute(`UPDATE users SET last_login_at = NOW() WHERE id = ?`, [account.id]);
    }

    const token = generateToken({ id: account.id, account_type: accountType, role: applicationRole });

    return {
    token,
    user: {
        id: account.id,
        account_type: accountType,
        user_code: account.user_code || account.employee_code,
        full_name: account.full_name,
        email: account.email,
        mobile: account.mobile,
        role: applicationRole,
        default_pincode: account.default_pincode
    }
};
};

// ==========================================
// GET CURRENT USER
// ==========================================

const getCurrentUser = async (id, accountType) => {
    let query;
    const params = [id];

    if (accountType === "customer") {
        query = `SELECT id, user_code, full_name, email, mobile, status, user_role, last_login_at, created_at
                 FROM users WHERE id = ? AND deleted_at IS NULL LIMIT 1`;
    } else if (accountType === "employee") {
        query = `SELECT id, employee_code, full_name, email, mobile, employee_role, employment_status, designation, department, created_at
                 FROM employee_profiles WHERE id = ? AND deleted_at IS NULL LIMIT 1`;
    } else {
        throw new Error("Invalid account type");
    }

    const [rows] = await pool.execute(query, params);
    if (!rows.length) throw new Error("Account not found");

    const user = rows[0];

    return {
    ...user,
    account_type: accountType,
    role: user.employee_role || user.user_role
};
};

// ==========================================
// FORGOT PASSWORD
// DEVELOPMENT IMPLEMENTATION
// ==========================================

const forgotPassword = async (identifier) => {
    if (!identifier) throw new Error("Email or mobile is required");

    let account = null;
    let accountType = null;

    // CHECK CUSTOMERS
    const [customers] = await pool.execute(
        `SELECT id, email, mobile FROM users
         WHERE (email = ? OR mobile = ?) AND deleted_at IS NULL AND status = 'active'
         LIMIT 1`,
        [identifier, identifier]
    );

    if (customers.length) {
        account = customers[0];
        accountType = "customer";
    }

    // CHECK EMPLOYEES
    if (!account) {
        const [employees] = await pool.execute(
            `SELECT id, email, mobile FROM employee_profiles
             WHERE (email = ? OR mobile = ?) AND deleted_at IS NULL AND employment_status = 'active'
             LIMIT 1`,
            [identifier, identifier]
        );

        if (employees.length) {
            account = employees[0];
            accountType = "employee";
        }
    }

    // GENERIC RESPONSE
    if (!account) return { message: "If the account exists, reset instructions will be provided." };

    const resetToken = generateResetToken();
    const tokenHash = hashResetToken(resetToken);
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // INVALIDATE PREVIOUS UNUSED TOKENS
        await connection.execute(
            `UPDATE password_reset_tokens SET used_at = NOW()
             WHERE account_id = ? AND account_type = ? AND used_at IS NULL`,
            [account.id, accountType]
        );

        // CREATE NEW TOKEN
        await connection.execute(
            `INSERT INTO password_reset_tokens (account_id, account_type, email, mobile, token_hash, expires_at)
             VALUES (?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 15 MINUTE))`,
            [account.id, accountType, account.email, account.mobile, tokenHash]
        );

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    // DEVELOPMENT ONLY
    if (process.env.NODE_ENV !== "production") {
        return { message: "Password reset token generated", development_token: resetToken };
    }

    return { message: "If the account exists, reset instructions will be provided." };
};

// ==========================================
// RESET PASSWORD
// ==========================================

const resetPassword = async (token, newPassword) => {
    if (!token || !newPassword) throw new Error("Reset token and new password are required");
    if (newPassword.length < 8) throw new Error("Password must contain at least 8 characters");

    const tokenHash = hashResetToken(token);
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [tokens] = await connection.execute(
            `SELECT * FROM password_reset_tokens
             WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW()
             LIMIT 1 FOR UPDATE`,
            [tokenHash]
        );

        if (!tokens.length) throw new Error("Invalid or expired reset token");

        const resetData = tokens[0];
        const table = resetData.account_type === "customer" ? "users" : "employee_profiles";
        const passwordHash = await hashPassword(newPassword);

        await connection.execute(
            `UPDATE ${table} SET password_hash = ? WHERE id = ? AND deleted_at IS NULL`,
            [passwordHash, resetData.account_id]
        );

        await connection.execute(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?`, [resetData.id]);

        // INVALIDATE OTHER OUTSTANDING TOKENS
        await connection.execute(
            `UPDATE password_reset_tokens SET used_at = NOW()
             WHERE account_id = ? AND account_type = ? AND used_at IS NULL`,
            [resetData.account_id, resetData.account_type]
        );

        await connection.commit();

        return { message: "Password reset successfully" };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// ==========================================
// CHANGE PASSWORD
// ==========================================

const changePassword = async (id, accountType, currentPassword, newPassword) => {
    if (!currentPassword || !newPassword) throw new Error("Current and new passwords are required");
    if (newPassword.length < 8) throw new Error("New password must contain at least 8 characters");

    const table = accountType === "customer" ? "users" : accountType === "employee" ? "employee_profiles" : null;
    if (!table) throw new Error("Invalid account type");

    const [rows] = await pool.execute(
        `SELECT password_hash FROM ${table} WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [id]
    );

    if (!rows.length) throw new Error("Account not found");

    const validPassword = await comparePassword(currentPassword, rows[0].password_hash);
    if (!validPassword) throw new Error("Current password is incorrect");

    const passwordHash = await hashPassword(newPassword);
    await pool.execute(`UPDATE ${table} SET password_hash = ? WHERE id = ?`, [passwordHash, id]);

    return { message: "Password changed successfully" };
};

// ==========================================
// OTP CONFIGURATION
// ==========================================

const OTP_SECRET = process.env.OTP_SECRET;
const OTP_EXPIRY_MINUTES = Number(process.env.OTP_EXPIRY_MINUTES || 5);
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS || 5);
const OTP_RESEND_LIMIT = Number(process.env.OTP_RESEND_LIMIT || 3);
const OTP_RESEND_WINDOW_MINUTES = Number(process.env.OTP_RESEND_WINDOW_MINUTES || 15);

if (!OTP_SECRET) throw new Error("OTP_SECRET is required");

// ==========================================
// GENERATE OTP
// ==========================================

const generateOTP = () => process.env.OTP_PROVIDER === "development" ? "123123" : crypto.randomInt(100000, 1000000).toString();

// ==========================================
// HASH OTP
// ==========================================

const hashOTP = (otp) => crypto.createHmac("sha256", OTP_SECRET).update(String(otp)).digest("hex");

// ==========================================
// COMPARE OTP
// ==========================================

const compareOTP = (otp, storedHash) => {
    const inputHash = Buffer.from(hashOTP(otp), "hex");
    const databaseHash = Buffer.from(storedHash, "hex");

    return inputHash.length === databaseHash.length && crypto.timingSafeEqual(inputHash, databaseHash);
};

// ==========================================
// SEND OTP
// POST /api/auth/send-otp
// ==========================================

const sendOTP = async ({ mobile, purpose = "registration" }) => {
    if (!mobile) throw new Error("Mobile number required");
    if (!/^\d{10,15}$/.test(String(mobile))) throw new Error("Invalid mobile number");

    if (!["registration", "mobile_verification", "forgot_password"].includes(purpose)) {
        throw new Error("Invalid OTP purpose");
    }

    // CHECK CUSTOMER
    const [users] = await pool.execute(
        `SELECT id, mobile_verified, status FROM users
         WHERE mobile = ? AND deleted_at IS NULL LIMIT 1`,
        [mobile]
    );

    if (purpose === "registration" && users.length) throw new Error("Mobile number already registered");
    if (purpose === "mobile_verification" && !users.length) throw new Error("User not found");

    if (purpose === "forgot_password") {
        if (!users.length) throw new Error("No customer account found");
        if (users[0].status !== "active") throw new Error("Customer account is inactive");
    }

    const userId = users.length ? users[0].id : null;

    if (purpose === "mobile_verification" && users[0].mobile_verified === 1) {
        throw new Error("Mobile number already verified");
    }

    // CHECK RESEND LIMIT
    const [recentOTPs] = await pool.execute(
        `SELECT COUNT(*) AS total FROM user_otp_logs
         WHERE mobile = ? AND purpose = ? AND created_at >= DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
        [mobile, purpose, OTP_RESEND_WINDOW_MINUTES]
    );

    if (Number(recentOTPs[0].total) >= OTP_RESEND_LIMIT) throw new Error("OTP resend limit reached. Try again later");

    // GENERATE OTP
    const otp = generateOTP();
    const otpHash = hashOTP(otp);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    // EXPIRE PREVIOUS OTP
    await pool.execute(
        `UPDATE user_otp_logs SET status = 'expired'
         WHERE mobile = ? AND purpose = ? AND status IN ('pending', 'sent')`,
        [mobile, purpose]
    );

    // INSERT OTP LOG
    await pool.execute(
        `INSERT INTO user_otp_logs (user_id, mobile, otp_hash, purpose, status, attempts, max_attempts, expires_at, sent_at, resend_count)
         VALUES (?, ?, ?, ?, 'sent', 0, ?, ?, NOW(), ?)`,
        [userId, mobile, otpHash, purpose, OTP_MAX_ATTEMPTS, expiresAt, Number(recentOTPs[0].total) + 1]
    );

    // DEVELOPMENT MODE
    if (process.env.OTP_PROVIDER === "development") {
        console.log("--------------------------------");
        console.log("VAYVA DEVELOPMENT OTP");
        console.log("Mobile:", mobile);
        console.log("OTP:", otp);
        console.log("--------------------------------");
    }

    /*
    ==========================================
    FUTURE SMS INTEGRATION
    ==========================================

    Uncomment after SMS provider integration.

    await smsService.sendOTP({
        mobile,
        otp
    });

    ==========================================
    */

    return {
        success: true,
        message: "OTP sent successfully",
        expires_in: OTP_EXPIRY_MINUTES * 60,
        ...(process.env.NODE_ENV !== "production" ? { development_otp: otp } : {})
    };
};

// ==========================================
// VERIFY OTP
// POST /api/auth/verify-otp
// ==========================================

const verifyOTP = async ({ mobile, otp, purpose = "registration" }) => {
    if (!mobile || !otp) throw new Error("Mobile number and OTP required");
    if (!/^\d{6}$/.test(String(otp))) throw new Error("Invalid OTP");

    if (!["registration", "mobile_verification", "forgot_password"].includes(purpose)) {
        throw new Error("Invalid OTP purpose");
    }

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // GET LATEST OTP
        const [records] = await connection.execute(
            `SELECT * FROM user_otp_logs
             WHERE mobile = ? AND purpose = ? AND status = 'sent'
             ORDER BY id DESC LIMIT 1 FOR UPDATE`,
            [mobile, purpose]
        );

        if (!records.length) throw new Error("Please request OTP again");

        const record = records[0];

        // CHECK EXPIRY
        if (new Date(record.expires_at).getTime() <= Date.now()) {
            await connection.execute(`UPDATE user_otp_logs SET status = 'expired' WHERE id = ?`, [record.id]);
            throw new Error("OTP expired");
        }

        // CHECK ATTEMPTS
        if (record.attempts >= record.max_attempts) {
            await connection.execute(`UPDATE user_otp_logs SET status = 'blocked' WHERE id = ?`, [record.id]);
            throw new Error("Maximum OTP attempts reached");
        }

        // VERIFY HASH
        const isValid = compareOTP(otp, record.otp_hash);

        if (!isValid) {
    const nextAttempts = record.attempts + 1;

    await connection.execute(
        `UPDATE user_otp_logs
         SET attempts = ?, status = ?
         WHERE id = ?`,
        [
            nextAttempts,
            nextAttempts >= record.max_attempts ? "blocked" : "sent",
            record.id
        ]
    );

    await connection.commit();

    return {
        success: false,
        verified: false,
        message: nextAttempts >= record.max_attempts
            ? "Maximum OTP attempts reached"
            : "Invalid OTP"
    };
}

        // UPDATE OTP STATUS
        await connection.execute(`UPDATE user_otp_logs SET status = 'verified', verified_at = NOW() WHERE id = ?`, [record.id]);

        // CUSTOMER MOBILE VERIFICATION
        if (purpose === "mobile_verification" && record.user_id) {
            await connection.execute(`UPDATE users SET mobile_verified = 1 WHERE id = ?`, [record.user_id]);
        }

        await connection.commit();

        return { success: true, verified: true, message: "Mobile verified successfully" };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// ==========================================
// FORGOT PASSWORD - SEND MOBILE OTP
// ==========================================

const sendForgotPasswordOTP = async (mobile) => {
    if (!mobile) throw new Error("Mobile number is required");

    mobile = String(mobile).trim();
    if (!/^\d{10,15}$/.test(mobile)) throw new Error("Invalid mobile number");

    const result = await sendOTP({ mobile, purpose: "forgot_password" });

    return {
        success: true,
        message: result.message,
        expires_in: result.expires_in,
        ...(result.development_otp ? { development_otp: result.development_otp } : {})
    };
};

// ==========================================
// FORGOT PASSWORD - VERIFY MOBILE OTP
// ==========================================

const verifyForgotPasswordOTP = async (mobile, otp) => {
    if (!mobile || !otp) throw new Error("Mobile number and OTP are required");

    mobile = String(mobile).trim();

    await verifyOTP({ mobile, otp, purpose: "forgot_password" });

    const connection = await pool.getConnection();
    const resetToken = generateResetToken();
    const tokenHash = hashResetToken(resetToken);

    try {
        await connection.beginTransaction();

        // FIND VERIFIED OTP RECORD
        const [otpRecords] = await connection.execute(
            `SELECT id, user_id FROM user_otp_logs
             WHERE mobile = ? AND purpose = 'forgot_password' AND status = 'verified' AND expires_at > NOW()
             ORDER BY verified_at DESC, id DESC LIMIT 1 FOR UPDATE`,
            [mobile]
        );

        if (!otpRecords.length || !otpRecords[0].user_id) throw new Error("OTP verification expired. Please try again");

        const otpRecord = otpRecords[0];

        // CONFIRM ACTIVE CUSTOMER
        const [users] = await connection.execute(
            `SELECT id FROM users
             WHERE id = ? AND mobile = ? AND status = 'active' AND deleted_at IS NULL
             LIMIT 1 FOR UPDATE`,
            [otpRecord.user_id, mobile]
        );

        if (!users.length) throw new Error("Customer account not found");

        // INVALIDATE PREVIOUS UNUSED TOKENS
        await connection.execute(
            `UPDATE password_reset_tokens SET used_at = NOW()
             WHERE account_id = ? AND account_type = 'customer' AND used_at IS NULL`,
            [otpRecord.user_id]
        );

        // CREATE ONE-TIME RESET TOKEN
        await connection.execute(
            `INSERT INTO password_reset_tokens (account_id, account_type, email, mobile, token_hash, expires_at)
             SELECT id, 'customer', email, mobile, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE)
             FROM users WHERE id = ?`,
            [tokenHash, otpRecord.user_id]
        );

        // CONSUME VERIFIED OTP
        await connection.execute(
            `UPDATE user_otp_logs SET status = 'consumed'
             WHERE id = ? AND status = 'verified'`,
            [otpRecord.id]
        );

        await connection.commit();

        return {
            success: true,
            verified: true,
            resetToken,
            message: "Mobile number verified successfully"
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// ==========================================
// FORGOT PASSWORD - UPDATE CUSTOMER PASSWORD
// ==========================================

const resetPasswordWithOTP = async (resetToken, newPassword) => {
    if (!resetToken || !newPassword) throw new Error("Reset token and new password are required");
    if (newPassword.length < 8) throw new Error("Password must contain at least 8 characters");

    const tokenHash = hashResetToken(resetToken);
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // FIND VALID RESET TOKEN
        const [tokens] = await connection.execute(
            `SELECT id, account_id, account_type FROM password_reset_tokens
             WHERE token_hash = ? AND account_type = 'customer' AND used_at IS NULL AND expires_at > NOW()
             LIMIT 1 FOR UPDATE`,
            [tokenHash]
        );

        if (!tokens.length) throw new Error("Invalid or expired password reset token");

        const resetData = tokens[0];
        const passwordHash = await hashPassword(newPassword);

        // UPDATE CUSTOMER PASSWORD
        const [updateResult] = await connection.execute(
            `UPDATE users SET password_hash = ?
             WHERE id = ? AND status = 'active' AND deleted_at IS NULL`,
            [passwordHash, resetData.account_id]
        );

        if (updateResult.affectedRows !== 1) throw new Error("Unable to update customer password");

        // CONSUME RESET TOKEN
        await connection.execute(`UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ? AND used_at IS NULL`, [resetData.id]);

        // INVALIDATE OTHER OUTSTANDING TOKENS
        await connection.execute(
            `UPDATE password_reset_tokens SET used_at = NOW()
             WHERE account_id = ? AND account_type = 'customer' AND used_at IS NULL`,
            [resetData.account_id]
        );

        await connection.commit();

        return { success: true, message: "Password updated successfully" };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};


// ==========================================
// GET ALL DELIVERY USERS
// ==========================================

const getDeliveryUsers = async () => {

    const [users] = await pool.execute(
        `SELECT
            id,
            user_code,
            full_name,
            email,
            mobile,
            user_role,
            status
        FROM users
        WHERE user_role = 'delivery'
        AND status = 'active'
        AND deleted_at IS NULL
        ORDER BY full_name ASC`
    );

    return users;
};


// ==========================================
// EXPORT
// ==========================================

module.exports = {
    signup,
    login,
    staffLogin,
    getCurrentUser,
    forgotPassword,
    resetPassword,
    changePassword,
    sendOTP,
    verifyOTP,
    sendForgotPasswordOTP,
    verifyForgotPasswordOTP,
    resetPasswordWithOTP,
    getDeliveryUsers
};