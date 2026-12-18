'use strict';
// Adjust this import to the DB module already used in your project, if its path differs.
const { pool } = require("../../config/database");

async function query(sql, params = [], connection = null) {
  const target = connection || pool;
  if (!target || typeof target.query !== 'function') throw new Error('Database module must expose query(sql, params)');
  const result = await target.query(sql, params);
  // mysql2/promise returns [rows, fields]; mysql-style drivers may return rows directly.
  return Array.isArray(result) && result.length === 2 ? result[0] : result;
}

async function withTransaction(fn) {
  if (!pool || typeof pool.getConnection !== 'function') return fn(null);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (err) {
    try { await connection.rollback(); } catch (_) {}
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = { pool, query, withTransaction };
