
const { pool } = require("../../config/database");

const execute = async (sql, params = []) => {
    const [rows] = await pool.execute(sql, params);
    return rows;
};

const list = async ({ search = "", status = "", page = 1, limit = 20 }) => {
    page = Math.max(1, Number(page) || 1);
    limit = Math.min(100, Math.max(1, Number(limit) || 20));
    const offset = (page - 1) * limit;

    let where = " WHERE u.user_role = 'customer' ";
    const params = [];

    if (search) {
        where += ` AND (
            u.full_name LIKE ?
            OR u.mobile LIKE ?
            OR u.email LIKE ?
            OR u.user_code LIKE ?
        )`;
        const term = `%${search}%`;
        params.push(term, term, term, term);
    }

    if (status) {
        where += " AND u.status = ?";
        params.push(status);
    }

    const countRows = await execute(
        `SELECT COUNT(*) AS total FROM users u ${where}`,
        params
    );

    const customers = await execute(
        `SELECT
            u.id,
            u.user_code,
            u.full_name,
            u.email,
            u.mobile,
            u.status,
            u.email_verified,
            u.mobile_verified,
            u.last_login_at,
            u.created_at
         FROM users u
         ${where}
         ORDER BY u.created_at DESC
         LIMIT ? OFFSET ?`,
        [...params, limit, offset]
    );

    return {
        customers,
        total: countRows[0].total,
        page,
        limit
    };
};

const getById = async (id) => {
    const customers = await execute(
        `SELECT
            u.id,
            u.user_code,
            u.full_name,
            u.email,
            u.mobile,
            u.status,
            u.email_verified,
            u.mobile_verified,
            u.last_login_at,
            u.created_at,
            u.updated_at
         FROM users u
         WHERE u.id = ? AND u.user_role = 'customer'`,
        [id]
    );

    if (!customers.length) return null;

    const addresses = await execute(
        `SELECT *
         FROM customer_addresses
         WHERE customer_id = ?
         ORDER BY is_default DESC, created_at DESC`,
        [id]
    );

    return {
        ...customers[0],
        addresses
    };
};

const getAddresses = async (customerId) => {
    const addresses = await execute(
        `SELECT *
         FROM customer_addresses
         WHERE customer_id = ?
         ORDER BY is_default DESC, created_at DESC`,
        [customerId]
    );

    return addresses.map(address => ({
        ...address,
        is_default: Boolean(address.is_default),
        is_verified: Boolean(address.is_verified),
        status: Boolean(address.status)
    }));
};

const createAddress = async (customerId, data) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [customer] = await connection.execute(
            "SELECT id FROM users WHERE id = ? AND user_role = 'customer'",
            [customerId]
        );

        if (!customer.length) {
            throw new Error("Customer not found");
        }

        // Check existing addresses
        const [addressCount] = await connection.execute(
            "SELECT COUNT(*) AS total FROM customer_addresses WHERE customer_id = ?",
            [customerId]
        );

        const isFirstAddress = addressCount[0].total === 0;

        // First address must always be default.
        const makeDefault = isFirstAddress || Boolean(data.is_default);

        // If this address is default, unset all others.
        if (makeDefault) {
            await connection.execute(
                "UPDATE customer_addresses SET is_default = 0 WHERE customer_id = ?",
                [customerId]
            );
        }

        const [result] = await connection.execute(
            `INSERT INTO customer_addresses (
                customer_id,
                address_type,
                first_name,
                last_name,
                contact_name,
                contact_mobile,
                alternative_mobile,
                address_line1,
                address_line2,
                landmark,
                city,
                state,
                country,
                pincode,
                latitude,
                longitude,
                map_location_url,
                location_accuracy_meters,
                location_captured_at,
                location_source,
                delivery_instructions,
                is_default,
                is_verified,
                status
            ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )`,
            [
                customerId,
                data.address_type || "home",
                data.first_name,
                data.last_name || null,
                data.contact_name,
                data.contact_mobile,
                data.alternative_mobile || null,
                data.address_line1,
                data.address_line2 || null,
                data.landmark || null,
                data.city,
                data.state,
                data.country || "India",
                data.pincode,
                data.latitude || null,
                data.longitude || null,
                data.map_location_url || null,
                data.location_accuracy_meters || null,
                formatMySQLDateTime(data.location_captured_at),
                data.location_source || "manual",
                data.delivery_instructions || null,
                makeDefault ? 1 : 0,
                data.is_verified ? 1 : 0,
                data.status === undefined ? 1 : data.status
            ]
        );

        await connection.commit();

        return result.insertId;

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const updateAddress = async (customerId, addressId, data) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [existing] = await connection.execute(
            `SELECT id, is_default
             FROM customer_addresses
             WHERE id = ? AND customer_id = ?`,
            [addressId, customerId]
        );

        if (!existing.length) {
            throw new Error("Address not found");
        }

        // Prevent removing the only default address.
        const makeDefault =
            Boolean(data.is_default) ||
            Boolean(existing[0].is_default);

        // If this address is being made default,
        // remove default from all other addresses.
        if (makeDefault) {
            await connection.execute(
                `UPDATE customer_addresses
                 SET is_default = 0
                 WHERE customer_id = ? AND id != ?`,
                [customerId, addressId]
            );
        }

        await connection.execute(
            `UPDATE customer_addresses SET
                address_type = ?,
                first_name = ?,
                last_name = ?,
                contact_name = ?,
                contact_mobile = ?,
                alternative_mobile = ?,
                address_line1 = ?,
                address_line2 = ?,
                landmark = ?,
                city = ?,
                state = ?,
                country = ?,
                pincode = ?,
                latitude = ?,
                longitude = ?,
                map_location_url = ?,
                location_accuracy_meters = ?,
                location_captured_at = ?,
                location_source = ?,
                delivery_instructions = ?,
                is_default = ?,
                is_verified = ?,
                status = ?
             WHERE id = ? AND customer_id = ?`,
            [
                data.address_type || "home",
                data.first_name,
                data.last_name || null,
                data.contact_name,
                data.contact_mobile,
                data.alternative_mobile || null,
                data.address_line1,
                data.address_line2 || null,
                data.landmark || null,
                data.city,
                data.state,
                data.country || "India",
                data.pincode,
                data.latitude || null,
                data.longitude || null,
                data.map_location_url || null,
                data.location_accuracy_meters || null,
                formatMySQLDateTime(data.location_captured_at),
                data.location_source || "manual",
                data.delivery_instructions || null,
                makeDefault ? 1 : 0,
                data.is_verified ? 1 : 0,
                data.status === undefined ? 1 : data.status,
                addressId,
                customerId
            ]
        );

        await connection.commit();

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const formatMySQLDateTime = (value) => {
    if (!value) return null;

    const date = new Date(value);

    if (isNaN(date.getTime())) {
        return null;
    }

    return date.toISOString().slice(0, 19).replace("T", " ");
};

const setDefaultAddress = async (customerId, addressId) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [address] = await connection.execute(
            `SELECT id
             FROM customer_addresses
             WHERE id = ? AND customer_id = ? AND status = 1
             FOR UPDATE`,
            [addressId, customerId]
        );

        if (!address.length) {
            throw new Error("Active address not found");
        }

        // Remove default from all other addresses
        await connection.execute(
            `UPDATE customer_addresses
             SET is_default = 0
             WHERE customer_id = ?`,
            [customerId]
        );

        // Make selected address default
        await connection.execute(
            `UPDATE customer_addresses
             SET is_default = 1
             WHERE id = ? AND customer_id = ?`,
            [addressId, customerId]
        );

        await connection.commit();

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const deleteAddress = async (customerId, addressId) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // Lock the address being deleted
        const [address] = await connection.execute(
            `SELECT id, is_default
             FROM customer_addresses
             WHERE id = ? AND customer_id = ?
             FOR UPDATE`,
            [addressId, customerId]
        );

        if (!address.length) {
            throw new Error("Address not found");
        }

        const wasDefault = Boolean(address[0].is_default);

        // Delete address
        await connection.execute(
            `DELETE FROM customer_addresses
             WHERE id = ? AND customer_id = ?`,
            [addressId, customerId]
        );

        // If deleted address was default,
        // assign another active address as default.
        if (wasDefault) {

            // Ensure remaining addresses have no default
            await connection.execute(
                `UPDATE customer_addresses
                 SET is_default = 0
                 WHERE customer_id = ?`,
                [customerId]
            );

            const [remainingAddresses] = await connection.execute(
                `SELECT id
                 FROM customer_addresses
                 WHERE customer_id = ? AND status = 1
                 ORDER BY created_at DESC, id DESC
                 LIMIT 1`,
                [customerId]
            );

            // Set the next active address as default
            if (remainingAddresses.length) {
                await connection.execute(
                    `UPDATE customer_addresses
                     SET is_default = 1
                     WHERE id = ? AND customer_id = ?`,
                    [remainingAddresses[0].id, customerId]
                );
            }
        }

        await connection.commit();

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const updateStatus = async (id, status) => {
    const allowedStatuses = ["active", "inactive", "blocked"];

    if (!allowedStatuses.includes(status)) {
        throw new Error("Invalid status");
    }

    const [result] = await pool.execute(
        `UPDATE users
         SET status = ?
         WHERE id = ?`,
        [status, id]
    );

    if (result.affectedRows === 0) {
        throw new Error("Customer not found");
    }

    return true;
};

const getCustomerDefaultAddress = async (customerId) => {
    const addresses = await execute(
        `SELECT
            id,
            customer_id,
            address_type,
            first_name,
            last_name,
            contact_name,
            contact_mobile,
            alternative_mobile,
            address_line1,
            address_line2,
            landmark,
            city,
            state,
            country,
            pincode,
            latitude,
            longitude,
            map_location_url,
            location_accuracy_meters,
            location_captured_at,
            location_source,
            delivery_instructions,
            is_default,
            is_verified,
            status,
            created_at,
            updated_at
         FROM customer_addresses
         WHERE customer_id = ?
           AND is_default = 1
         LIMIT 1`,
        [customerId]
    );

    if (!addresses.length) {
        return null;
    }

    const address = addresses[0];

    return {
        ...address,
        is_default: Boolean(address.is_default),
        is_verified: Boolean(address.is_verified),
        status: Boolean(address.status)
    };
};

module.exports = {
    list,
    getById,
    getAddresses,
    createAddress,
    updateAddress,
    setDefaultAddress,
    deleteAddress,
    updateStatus,
    getCustomerDefaultAddress
};
