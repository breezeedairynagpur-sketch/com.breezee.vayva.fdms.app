
const { pool } = require("../../config/database");

/**
 * Central system logging service
 *
 * Usage:
 * await logSystemEvent({...});
 */

const logSystemEvent = async ({
    log_type = "activity",
    module = null,
    action,
    user_id = null,
    account_type = "system",
    user_role = null,
    description = null,
    request_method = null,
    request_url = null,
    ip_address = null,
    user_agent = null,
    status = null,
    error_message = null,
    error_stack = null,
    additional_data = null
}) => {
    try {
        const sql = `
            INSERT INTO system_logs (
                log_type,
                module,
                action,
                user_id,
                account_type,
                user_role,
                description,
                request_method,
                request_url,
                ip_address,
                user_agent,
                status,
                error_message,
                error_stack,
                additional_data
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        const values = [
            log_type,
            module,
            action,
            user_id,
            account_type,
            user_role,
            description,
            request_method,
            request_url,
            ip_address,
            user_agent,
            status,
            error_message,
            error_stack,
            additional_data
                ? JSON.stringify(additional_data)
                : null
        ];

        await pool.query(sql, values);

    } catch (error) {
        // Logging errors should never break application flow
        console.error("System Log Error:", error.message);
    }
};

/**
 * Helper to automatically extract request information
 */
const logFromRequest = async (req, data = {}) => {
    const user = req.user || {};

    await logSystemEvent({
        ...data,
        user_id: data.user_id ?? user.id ?? null,
        account_type: data.account_type ?? user.account_type ?? "system",
        user_role: data.user_role ?? user.role ?? null,
        request_method: req.method,
        request_url: req.originalUrl,
        ip_address: req.ip,
        user_agent: req.headers["user-agent"] || null
    });
};

module.exports = {
    logSystemEvent,
    logFromRequest
};
