
const { pool } = require("../../config/database");

async function query(sql, params = []) {
    const [rows] = await pool.execute(sql, params);
    return rows;
}

function normalizeTime(value) {
    if (!value) return null;

    let time = String(value)
        .trim()
        .replace(/\u202F/g, " ") // Narrow non-breaking space
        .replace(/\u00A0/g, " ") // Non-breaking space
        .toUpperCase();

    // 9:00 AM, 9:00:00 AM, 09:30 PM
    const match = time.match(
        /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/
    );

    if (!match) {
        throw new Error(`Invalid time format: ${value}`);
    }

    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3] || 0);
    const meridiem = match[4];

    if (minutes > 59 || seconds > 59 || hours > 23) {
        throw new Error(`Invalid time value: ${value}`);
    }

    if (meridiem) {
        if (hours < 1 || hours > 12) {
            throw new Error(`Invalid 12-hour time: ${value}`);
        }

        if (meridiem === "AM" && hours === 12) {
            hours = 0;
        } else if (meridiem === "PM" && hours !== 12) {
            hours += 12;
        }
    }

    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

async function getSettings() {
    const rows = await query(
        "SELECT * FROM site_settings ORDER BY id ASC LIMIT 1"
    );

    if (!rows.length) {
        await query(`
            INSERT INTO site_settings (
                orders_enabled,
                standard_delivery_charge,
                free_delivery_enabled,
                free_delivery_minimum,
                cod_charge_enabled,
                cod_charge,
                minimum_order_amount,
                maximum_order_amount,
                allow_cod,
                allow_online_payment
            ) VALUES (1, 30, 1, 500, 0, 0, 100, 5000, 1, 1)
        `);

        const inserted = await query(
            "SELECT * FROM site_settings ORDER BY id ASC LIMIT 1"
        );

        return inserted[0];
    }

    return rows[0];
}

async function updateSettings(data, admin) {
    const settings = await getSettings();

    const fields = [
        "orders_enabled",
        "standard_delivery_charge",
        "free_delivery_enabled",
        "free_delivery_minimum",
        "cod_charge_enabled",
        "cod_charge",
        "minimum_order_amount",
        "maximum_order_amount",
        "allow_cod",
        "allow_online_payment"
    ];

    const values = fields.map(field => data[field]);

    await query(
        `UPDATE site_settings SET
            orders_enabled = ?,
            standard_delivery_charge = ?,
            free_delivery_enabled = ?,
            free_delivery_minimum = ?,
            cod_charge_enabled = ?,
            cod_charge = ?,
            minimum_order_amount = ?,
            maximum_order_amount = ?,
            allow_cod = ?,
            allow_online_payment = ?,
            updated_by = ?,
            updated_by_role = ?
        WHERE id = ?`,
        [
            ...values,
            admin.id,
            admin.role,
            settings.id
        ]
    );

    return getSettings();
}

/* PIN CODES */

async function getPincodes() {
    return query(
        "SELECT * FROM serviceable_pincodes ORDER BY id DESC"
    );
}

async function createPincode(data, admin) {
    const result = await query(
        `INSERT INTO serviceable_pincodes (
            pincode,
            area_name,
            city,
            state,
            country,
            delivery_available,
            estimated_delivery_days,
            delivery_note,
            created_by,
            created_by_role,
            updated_by,
            updated_by_role
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            data.pincode,
            data.area_name || null,
            data.city,
            data.state || "Tamil Nadu",
            data.country || "India",
            data.delivery_available,
            data.estimated_delivery_days,
            data.delivery_note || null,
            admin.id,
            admin.role,
            admin.id,
            admin.role
        ]
    );

    const rows = await query(
        "SELECT * FROM serviceable_pincodes WHERE id = ?",
        [result.insertId]
    );

    return rows[0];
}

async function updatePincode(id, data, admin) {
    await query(
        `UPDATE serviceable_pincodes SET
            pincode = ?,
            area_name = ?,
            city = ?,
            state = ?,
            country = ?,
            delivery_available = ?,
            estimated_delivery_days = ?,
            delivery_note = ?,
            updated_by = ?,
            updated_by_role = ?
        WHERE id = ?`,
        [
            data.pincode,
            data.area_name || null,
            data.city,
            data.state || "Tamil Nadu",
            data.country || "India",
            data.delivery_available,
            data.estimated_delivery_days,
            data.delivery_note || null,
            admin.id,
            admin.role,
            id
        ]
    );

    const rows = await query(
        "SELECT * FROM serviceable_pincodes WHERE id = ?",
        [id]
    );

    return rows[0] || null;
}

async function updatePincodeStatus(id, status, admin) {
    await query(
        `UPDATE serviceable_pincodes SET
            delivery_available = ?,
            updated_by = ?,
            updated_by_role = ?
        WHERE id = ?`,
        [
            status,
            admin.id,
            admin.role,
            id
        ]
    );

    const rows = await query(
        "SELECT * FROM serviceable_pincodes WHERE id = ?",
        [id]
    );

    return rows[0] || null;
}

async function deletePincode(id) {
    await query(
        "DELETE FROM serviceable_pincodes WHERE id = ?",
        [id]
    );
}

/* STORES */

async function getStores() {
    return query(
        "SELECT * FROM site_stores ORDER BY is_default DESC, id DESC"
    );
}

async function createStore(data, admin) {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        if (Number(data.is_default) === 1) {
            await connection.execute(
                "UPDATE site_stores SET is_default = 0"
            );
        }

        const [result] = await connection.execute(
            `INSERT INTO site_stores (
                store_name,
                store_code,
                contact_phone,
                contact_email,
                address_line1,
                address_line2,
                landmark,
                city,
                state,
                pincode,
                country,
                latitude,
                longitude,
                is_default,
                is_active,
                opening_time,
                closing_time,
                notes,
                created_by,
                created_by_role,
                updated_by,
                updated_by_role
            ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )`,
            [
                data.store_name,
                data.store_code,
                data.contact_phone || null,
                data.contact_email || null,
                data.address_line1,
                data.address_line2 || null,
                data.landmark || null,
                data.city,
                data.state,
                data.pincode,
                data.country || "India",
                data.latitude ?? null,
                data.longitude ?? null,
                data.is_default ? 1 : 0,
                data.is_active ? 1 : 0,
                normalizeTime(data.opening_time) || null,
                normalizeTime(data.closing_time) || null,
                data.notes || null,
                admin.id,
                admin.role,
                admin.id,
                admin.role
            ]
        );

        await connection.commit();

        const rows = await query(
            "SELECT * FROM site_stores WHERE id = ?",
            [result.insertId]
        );

        return rows[0];
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function updateStore(id, data, admin) {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        if (Number(data.is_default) === 1) {
            await connection.execute(
                "UPDATE site_stores SET is_default = 0"
            );
        }

        await connection.execute(
            `UPDATE site_stores SET
                store_name = ?,
                store_code = ?,
                contact_phone = ?,
                contact_email = ?,
                address_line1 = ?,
                address_line2 = ?,
                landmark = ?,
                city = ?,
                state = ?,
                pincode = ?,
                country = ?,
                latitude = ?,
                longitude = ?,
                is_default = ?,
                is_active = ?,
                opening_time = ?,
                closing_time = ?,
                notes = ?,
                updated_by = ?,
                updated_by_role = ?
            WHERE id = ?`,
            [
                data.store_name,
                data.store_code,
                data.contact_phone || null,
                data.contact_email || null,
                data.address_line1,
                data.address_line2 || null,
                data.landmark || null,
                data.city,
                data.state,
                data.pincode,
                data.country || "India",
                data.latitude ?? null,
                data.longitude ?? null,
                data.is_default ? 1 : 0,
                data.is_active ? 1 : 0,
                normalizeTime(data.opening_time) || null,
                normalizeTime(data.closing_time) || null,
                data.notes || null,
                admin.id,
                admin.role,
                id
            ]
        );

        await connection.commit();

        const rows = await query(
            "SELECT * FROM site_stores WHERE id = ?",
            [id]
        );

        return rows[0] || null;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function updateStoreStatus(id, status, admin) {
    await query(
        `UPDATE site_stores SET
            is_active = ?,
            updated_by = ?,
            updated_by_role = ?
        WHERE id = ?`,
        [
            status,
            admin.id,
            admin.role,
            id
        ]
    );

    const rows = await query(
        "SELECT * FROM site_stores WHERE id = ?",
        [id]
    );

    return rows[0] || null;
}

async function setDefaultStore(id, admin) {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            "SELECT id FROM site_stores WHERE id = ? FOR UPDATE",
            [id]
        );

        if (!rows.length) {
            throw new Error("Store not found");
        }

        await connection.execute(
            "UPDATE site_stores SET is_default = 0"
        );

        await connection.execute(
            `UPDATE site_stores SET
                is_default = 1,
                updated_by = ?,
                updated_by_role = ?
            WHERE id = ?`,
            [admin.id, admin.role, id]
        );

        await connection.commit();

        const result = await query(
            "SELECT * FROM site_stores WHERE id = ?",
            [id]
        );

        return result[0];
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function deleteStore(id) {
    await query(
        "DELETE FROM site_stores WHERE id = ?",
        [id]
    );
}

module.exports = {
    getSettings,
    updateSettings,

    getPincodes,
    createPincode,
    updatePincode,
    updatePincodeStatus,
    deletePincode,

    getStores,
    createStore,
    updateStore,
    updateStoreStatus,
    setDefaultStore,
    deleteStore
};
