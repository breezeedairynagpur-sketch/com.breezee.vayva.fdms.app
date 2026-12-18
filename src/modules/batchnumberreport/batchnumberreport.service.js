
const { pool } = require("../../config/database");

const REPORT_COLUMNS = `
    id,
    batch_number,
    manufacturing_number,
    report_title,
    includes_manufacturing_details,
    batch_report_pdf_path,
    batch_report_pdf_original_name,
    batch_report_pdf_size,
    manufacturing_details_pdf_path,
    manufacturing_details_pdf_original_name,
    manufacturing_details_pdf_size,
    status,
    created_by,
    updated_by,
    created_at,
    updated_at
`;

const getReportById = async (id, connection = pool) => {
    const [rows] = await connection.query(
        `SELECT ${REPORT_COLUMNS}
         FROM batch_number_reports
         WHERE id = ?
         LIMIT 1`,
        [id]
    );

    return rows[0] || null;
};

const listReports = async ({
    search = "",
    status = "",
    limit = 50,
    offset = 0
}) => {
    const conditions = [];
    const values = [];

    if (search) {
        conditions.push(`(
            batch_number LIKE ?
            OR manufacturing_number LIKE ?
            OR report_title LIKE ?
            OR batch_report_pdf_original_name LIKE ?
        )`);

        const searchValue = `%${search}%`;

        values.push(
            searchValue,
            searchValue,
            searchValue,
            searchValue
        );
    }

    if (["active", "inactive"].includes(status)) {
        conditions.push("status = ?");
        values.push(status);
    }

    const whereClause = conditions.length
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

    const [reports] = await pool.query(
        `SELECT ${REPORT_COLUMNS}
         FROM batch_number_reports
         ${whereClause}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
        [...values, Number(limit), Number(offset)]
    );

    const [countResult] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM batch_number_reports
         ${whereClause}`,
        values
    );

    return {
        reports,
        total: Number(countResult[0].total)
    };
};

const createReport = async (data, files, userId) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const batchFile = files.batch_report_pdf;
        const manufacturingFile = files.manufacturing_details_pdf;

        if (!batchFile) {
            throw new Error("Batch report PDF is required");
        }

        if (data.includes_manufacturing_details && !manufacturingFile) {
            throw new Error("Manufacturing details PDF is required");
        }

        const [result] = await connection.query(
            `INSERT INTO batch_number_reports (
                batch_number,
                manufacturing_number,
                report_title,
                includes_manufacturing_details,
                batch_report_pdf_path,
                batch_report_pdf_original_name,
                batch_report_pdf_size,
                manufacturing_details_pdf_path,
                manufacturing_details_pdf_original_name,
                manufacturing_details_pdf_size,
                status,
                created_by,
                updated_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                data.batch_number,
                data.manufacturing_number,
                data.report_title,
                data.includes_manufacturing_details ? 1 : 0,

                `uploads/reports/batch-reports/${batchFile.filename}`,
                batchFile.originalname,
                batchFile.size,

                manufacturingFile
                    ? `uploads/reports/manufacturing-details/${manufacturingFile.filename}`
                    : null,

                manufacturingFile
                    ? manufacturingFile.originalname
                    : null,

                manufacturingFile ? manufacturingFile.size : null,

                data.status || "active",
                userId,
                userId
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

const updateReport = async (id, data, files, userId) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.query(
            `SELECT *
             FROM batch_number_reports
             WHERE id = ?
             FOR UPDATE`,
            [id]
        );

        if (!rows.length) {
            throw new Error("Batch report not found");
        }

        const existing = rows[0];

        const batchFile = files.batch_report_pdf;
        const manufacturingFile = files.manufacturing_details_pdf;

        const includesManufacturing =
            data.includes_manufacturing_details;

        const currentManufacturingPath =
            existing.manufacturing_details_pdf_path;

        if (
            includesManufacturing &&
            !manufacturingFile &&
            !currentManufacturingPath
        ) {
            throw new Error("Manufacturing details PDF is required");
        }

        const nextBatchPath = batchFile
            ? `uploads/reports/batch-reports/${batchFile.filename}`
            : existing.batch_report_pdf_path;

        const nextBatchName = batchFile
            ? batchFile.originalname
            : existing.batch_report_pdf_original_name;

        const nextBatchSize = batchFile
            ? batchFile.size
            : existing.batch_report_pdf_size;

        let nextManufacturingPath = currentManufacturingPath;
        let nextManufacturingName =
            existing.manufacturing_details_pdf_original_name;
        let nextManufacturingSize =
            existing.manufacturing_details_pdf_size;

        const cleanupPaths = [];

        if (!includesManufacturing) {
            if (currentManufacturingPath) {
                cleanupPaths.push(currentManufacturingPath);
            }

            nextManufacturingPath = null;
            nextManufacturingName = null;
            nextManufacturingSize = null;

        } else if (manufacturingFile) {
            if (currentManufacturingPath) {
                cleanupPaths.push(currentManufacturingPath);
            }

            nextManufacturingPath =
                `uploads/reports/manufacturing-details/${manufacturingFile.filename}`;

            nextManufacturingName = manufacturingFile.originalname;
            nextManufacturingSize = manufacturingFile.size;
        }

        if (batchFile && existing.batch_report_pdf_path) {
            cleanupPaths.push(existing.batch_report_pdf_path);
        }

        await connection.query(
            `UPDATE batch_number_reports SET
                batch_number = ?,
                manufacturing_number = ?,
                report_title = ?,
                includes_manufacturing_details = ?,
                batch_report_pdf_path = ?,
                batch_report_pdf_original_name = ?,
                batch_report_pdf_size = ?,
                manufacturing_details_pdf_path = ?,
                manufacturing_details_pdf_original_name = ?,
                manufacturing_details_pdf_size = ?,
                updated_by = ?
             WHERE id = ?`,
            [
                data.batch_number,
                data.manufacturing_number,
                data.report_title,
                includesManufacturing ? 1 : 0,
                nextBatchPath,
                nextBatchName,
                nextBatchSize,
                nextManufacturingPath,
                nextManufacturingName,
                nextManufacturingSize,
                userId,
                id
            ]
        );

        await connection.commit();

        return { cleanupPaths };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const updateReportStatus = async (id, status, userId) => {
    const [result] = await pool.query(
        `UPDATE batch_number_reports
         SET status = ?,
             updated_by = ?
         WHERE id = ?`,
        [status, userId, id]
    );

    return result.affectedRows > 0;
};

const deleteReport = async (id) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [rows] = await connection.query(
            `SELECT *
             FROM batch_number_reports
             WHERE id = ?
             FOR UPDATE`,
            [id]
        );

        if (!rows.length) {
            await connection.rollback();
            return null;
        }

        const report = rows[0];

        await connection.query(
            `DELETE FROM batch_number_reports WHERE id = ?`,
            [id]
        );

        await connection.commit();

        return {
            batch_report_pdf_path: report.batch_report_pdf_path,
            manufacturing_details_pdf_path:
                report.manufacturing_details_pdf_path
        };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

module.exports = {
    getReportById,
    listReports,
    createReport,
    updateReport,
    updateReportStatus,
    deleteReport
};
