
const {
    createDatabaseBackup
} = require("./dailyBackup.service");

const {
    logFromRequest
} = require("../systemLogs/systemLogs.service");

let backupInProgress = false;

// ================================================
// CREATE DATABASE BACKUP
// ================================================

const createBackup = async (req, res) => {

    if (backupInProgress) {
        return res.status(409).json({
            success: false,
            message: "A database backup is already running. Please try again later."
        });
    }

    backupInProgress = true;

    const startedAt = new Date();

    try {
        console.log("VAYVA database backup started.");

        const backup = await createDatabaseBackup();

        const durationMs = Date.now() - startedAt.getTime();

        // ========================================
        // SUCCESS SYSTEM LOG
        // ========================================

        await logFromRequest(req, {
            log_type: "activity",
            module: "database_backup",
            action: "DATABASE_BACKUP_SUCCESS",
            account_type: "system",
            status: "success",
            description: "Database Excel backup created successfully.",
            additional_data: {
                filename: backup.filename,
                total_tables: backup.totalTables,
                total_records: backup.totalRecords,
                total_size_bytes: backup.totalSizeBytes,
                total_size_mb: backup.totalSizeMB,
                deleted_old_files: backup.deletedOldFiles,
                cleanup_warning: backup.cleanupWarning,
                storage_path: "src/db/dailybackup",
                duration_ms: durationMs
            }
        });

        console.log("VAYVA database backup completed.");

        return res.status(200).json({
            success: true,
            message: "Database backup created successfully.",
            backup: {
                filename: backup.filename,
                total_tables: backup.totalTables,
                total_records: backup.totalRecords,
                total_size: `${backup.totalSizeMB} MB`,
                total_size_bytes: backup.totalSizeBytes,
                deleted_old_files: backup.deletedOldFiles,
                cleanup_warning: backup.cleanupWarning,
                saved_at: backup.savedAt,
                storage: "src/db/dailybackup",
                duration_ms: durationMs
            }
        });

    } catch (error) {

        console.error(
            "VAYVA database backup failed:",
            error
        );

        // ========================================
        // FAILURE SYSTEM LOG
        // ========================================

        await logFromRequest(req, {
            log_type: "error",
            module: "database_backup",
            action: "DATABASE_BACKUP_FAILED",
            account_type: "system",
            status: "failed",
            description: "Database Excel backup failed.",
            error_message: error.message,
            error_stack: error.stack,
            additional_data: {
                storage_path: "src/db/dailybackup",
                duration_ms: Date.now() - startedAt.getTime()
            }
        });

        return res.status(500).json({
            success: false,
            message: "Database backup failed.",
            error: error.message
        });

    } finally {
        backupInProgress = false;
    }
};

module.exports = {
    createBackup
};
