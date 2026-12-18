
const mysql = require("mysql2/promise");
const ExcelJS = require("exceljs");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const { pool } = require("../../config/database");

const BACKUP_DIR = path.join(
    __dirname,
    "../../db/dailybackup"
);

const MAX_EXCEL_ROWS = 1048576;
const MAX_DATA_ROWS_PER_SHEET = MAX_EXCEL_ROWS - 1;

// ================================================
// CREATE UNIQUE EXCEL SHEET NAME
// ================================================

const createSheetName = (name, usedNames, suffix = "") => {
    let cleanName = String(name)
        .replace(/[\\/*?:[\]]/g, "_")
        .replace(/^'+|'+$/g, "")
        .trim();

    if (!cleanName) {
        cleanName = "Table";
    }

    const finalSuffix = suffix ? `_${suffix}` : "";
    const maxLength = 31 - finalSuffix.length;

    cleanName = cleanName.substring(0, maxLength);
    let candidate = `${cleanName}${finalSuffix}`;
    let counter = 1;

    while (usedNames.has(candidate.toLowerCase())) {
        const extra = `_${counter++}`;
        candidate =
            `${cleanName.substring(0, 31 - finalSuffix.length - extra.length)}${finalSuffix}${extra}`;
    }

    usedNames.add(candidate.toLowerCase());

    return candidate;
};

// ================================================
// CONVERT MYSQL VALUES TO EXCEL-SAFE VALUES
// ================================================

const normalizeValue = (value) => {
    if (value === undefined || value === null) {
        return null;
    }

    if (Buffer.isBuffer(value)) {
        return value.toString("base64");
    }

    if (typeof value === "bigint") {
        return value.toString();
    }

    if (typeof value === "object" && !(value instanceof Date)) {
        return JSON.stringify(value);
    }

    if (
        typeof value === "string" &&
        value.length > 32767
    ) {
        return value.substring(0, 32767);
    }

    return value;
};

// ================================================
// QUOTE MYSQL TABLE IDENTIFIER
// ================================================

const quoteIdentifier = (name) => {
    return "`" + String(name).replace(/`/g, "``") + "`";
};

// ================================================
// CREATE TABLE WORKSHEET
// ================================================

const createTableWorksheet = (
    workbook,
    tableName,
    columns,
    usedNames,
    part = 1
) => {
    const suffix = part > 1 ? `Part${part}` : "";

    const sheetName = createSheetName(
        tableName,
        usedNames,
        suffix
    );

    const worksheet = workbook.addWorksheet(sheetName);

    worksheet.addRow(columns).commit();

    return worksheet;
};

// ================================================
// MAIN DATABASE BACKUP
// ================================================

const createDatabaseBackup = async () => {
    await fs.promises.mkdir(BACKUP_DIR, {
        recursive: true
    });

    const now = new Date();

    const datePart = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0")
    ].join("-");

    const timePart = [
        String(now.getHours()).padStart(2, "0"),
        String(now.getMinutes()).padStart(2, "0"),
        String(now.getSeconds()).padStart(2, "0")
    ].join("-");

    const uniquePart = crypto.randomUUID().slice(0, 8);

    const filename =
        `VAYVA_FDMS_Backup_${datePart}_${timePart}_${uniquePart}.xlsx`;

    const filePath = path.join(BACKUP_DIR, filename);

    let connection;
    let workbook;
    let transactionStarted = false;
    let completed = false;

    let totalTables = 0;
    let totalRecords = 0;

    try {
        connection = await pool.getConnection();

        // Use a consistent snapshot for transactional tables.
        await connection.query(
            "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"
        );

        await connection.query(
            "START TRANSACTION WITH CONSISTENT SNAPSHOT"
        );

        transactionStarted = true;

        workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
            filename: filePath,
            useStyles: false,
            useSharedStrings: false
        });

        const usedNames = new Set();

        // Summary worksheet is created first.
        const summarySheet = workbook.addWorksheet(
            "Backup_Summary"
        );

        summarySheet.addRow([
            "Table Name",
            "Total Records",
            "Backup Status"
        ]).commit();

        // ========================================
        // GET ALL BASE TABLES
        // ========================================

        const [tables] = await connection.query(
            `
            SELECT TABLE_NAME
            FROM INFORMATION_SCHEMA.TABLES
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_TYPE = 'BASE TABLE'
            ORDER BY TABLE_NAME
            `
        );

        // ========================================
        // BACKUP EACH TABLE
        // ========================================

        for (const table of tables) {
            const tableName = table.TABLE_NAME;

            const [columnRows] = await connection.query(
                `
                SELECT COLUMN_NAME
                FROM INFORMATION_SCHEMA.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE()
                  AND TABLE_NAME = ?
                ORDER BY ORDINAL_POSITION
                `,
                [tableName]
            );

            const columns = columnRows.map(
                column => column.COLUMN_NAME
            );

            let worksheet = createTableWorksheet(
                workbook,
                tableName,
                columns,
                usedNames,
                1
            );

            let currentPart = 1;
            let currentSheetRows = 0;
            let tableRecordCount = 0;

            const sql = `SELECT * FROM ${quoteIdentifier(tableName)}`;

            const rowStream = connection.connection
    .query(sql)
    .stream({
        highWaterMark: 100
    });

            for await (const record of rowStream) {
                // Create another worksheet if Excel's
                // maximum worksheet row count is reached.
                if (
                    currentSheetRows >= MAX_DATA_ROWS_PER_SHEET
                ) {
                    worksheet.commit();

                    currentPart++;

                    worksheet = createTableWorksheet(
                        workbook,
                        tableName,
                        columns,
                        usedNames,
                        currentPart
                    );

                    currentSheetRows = 0;
                }

                const values = columns.map(column =>
                    normalizeValue(record[column])
                );

                worksheet.addRow(values).commit();

                currentSheetRows++;
                tableRecordCount++;
                totalRecords++;
            }

            worksheet.commit();

            totalTables++;

            summarySheet.addRow([
                tableName,
                tableRecordCount,
                "SUCCESS"
            ]).commit();
        }

        // ========================================
        // FINAL SUMMARY
        // ========================================

        summarySheet.addRow([]).commit();

        summarySheet.addRow([
            "TOTAL TABLES",
            totalTables,
            "SUCCESS"
        ]).commit();

        summarySheet.addRow([
            "TOTAL RECORDS",
            totalRecords,
            "SUCCESS"
        ]).commit();

        summarySheet.commit();

        await workbook.commit();

        // End the database snapshot.
        await connection.commit();
        transactionStarted = false;

        
const stats = await fs.promises.stat(filePath);

// Verify the newly created file is not empty.
if (!stats.isFile() || stats.size === 0) {
    throw new Error("Backup Excel file is empty or invalid.");
}

// Only clean up old files after the new backup succeeds.
let deletedOldFiles = 0;
let cleanupWarning = null;

try {
    deletedOldFiles = await cleanupOldBackups(filename);
} catch (cleanupError) {
    cleanupWarning = cleanupError.message;

    console.error(
        "Old backup cleanup failed:",
        cleanupError.message
    );
}

completed = true;

return {
    filename,
    totalTables,
    totalRecords,
    totalSizeBytes: stats.size,
    totalSizeMB: Number(
        (stats.size / (1024 * 1024)).toFixed(2)
    ),
    deletedOldFiles,
    cleanupWarning,
    savedAt: new Date().toISOString()
};


    } catch (error) {
        if (transactionStarted && connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error(
                    "Backup rollback failed:",
                    rollbackError.message
                );
            }
        }

        // Remove incomplete Excel file.
        try {
            await fs.promises.unlink(filePath);
        } catch (fileError) {
            if (fileError.code !== "ENOENT") {
                console.error(
                    "Incomplete backup cleanup failed:",
                    fileError.message
                );
            }
        }

        throw error;

    } finally {
        if (connection) {
            connection.release();
        }
    }
};



const cleanupOldBackups = async (currentFilename) => {
    let deletedFiles = 0;

    const files = await fs.promises.readdir(BACKUP_DIR);

    for (const filename of files) {
        // Only remove our generated Excel backup files.
        if (
            !filename.startsWith("VAYVA_FDMS_Backup_") ||
            !filename.endsWith(".xlsx") ||
            filename === currentFilename
        ) {
            continue;
        }

        const oldFilePath = path.join(BACKUP_DIR, filename);

        const stats = await fs.promises.lstat(oldFilePath);

        // Never follow or delete directories/symbolic links.
        if (!stats.isFile()) {
            continue;
        }

        await fs.promises.unlink(oldFilePath);
        deletedFiles++;

        console.log(`Old database backup deleted: ${filename}`);
    }

    return deletedFiles;
};



module.exports = {
    createDatabaseBackup
};
