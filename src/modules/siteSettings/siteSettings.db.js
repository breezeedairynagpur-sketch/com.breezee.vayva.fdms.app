const { pool } = require("../../config/database");

async function query(sql, params = []) {
    const [result] = await pool.execute(sql, params);
    return result;
}

async function withTransaction(callback) {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const result = await callback(connection);

        await connection.commit();

        return result;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

module.exports = {
    pool,
    query,
    withTransaction
};