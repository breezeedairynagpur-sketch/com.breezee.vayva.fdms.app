
const service = require("./batchnumberreport.service");
const fs = require("fs");
const path = require("path");

const removeUploadedFiles = (files = {}) => {
    Object.values(files).flat().forEach((file) => {
        try {
            if (file?.path && fs.existsSync(file.path)) {
                fs.unlinkSync(file.path);
            }
        } catch (error) {
            console.error("PDF cleanup error:", error.message);
        }
    });
};


const removeStoredFiles = (paths = []) => {
    paths.filter(Boolean).forEach((relativePath) => {
        try {
            const absolutePath = path.resolve(process.cwd(), relativePath);
            const uploadRoot = path.resolve(process.cwd(), "uploads", "reports");

            if (
                absolutePath.startsWith(uploadRoot + path.sep) &&
                fs.existsSync(absolutePath)
            ) {
                fs.unlinkSync(absolutePath);
            }
        } catch (error) {
            console.error("Stored PDF cleanup error:", error.message);
        }
    });
};

const parseBody = (body) => {
    const data = { ...body };

    if (data.includes_manufacturing_details !== undefined) {
        const value = String(
            data.includes_manufacturing_details
        ).toLowerCase();

        if (!["true", "false", "1", "0"].includes(value)) {
            throw new Error(
                "Invalid manufacturing details flag"
            );
        }

        data.includes_manufacturing_details =
            value === "true" || value === "1";
    }

    if (data.batch_number !== undefined) {
        data.batch_number = String(data.batch_number).trim();
    }

    if (data.manufacturing_number !== undefined) {
        data.manufacturing_number =
            String(data.manufacturing_number).trim() || null;
    }

    if (data.report_title !== undefined) {
        data.report_title =
            String(data.report_title).trim() || null;
    }

    if (data.status !== undefined) {
        data.status = String(data.status).toLowerCase();
    }

    return data;
};

const validateReport = (data, isUpdate = false) => {
    if (!isUpdate || data.batch_number !== undefined) {
        if (!data.batch_number) {
            throw new Error("Batch number is required");
        }

        if (data.batch_number.length > 100) {
            throw new Error("Batch number cannot exceed 100 characters");
        }
    }

    if (
        data.manufacturing_number &&
        data.manufacturing_number.length > 100
    ) {
        throw new Error(
            "Manufacturing number cannot exceed 100 characters"
        );
    }

    if (
        data.report_title &&
        data.report_title.length > 255
    ) {
        throw new Error("Report title cannot exceed 255 characters");
    }

    if (
        data.status !== undefined &&
        !["active", "inactive"].includes(data.status)
    ) {
        throw new Error("Invalid report status");
    }
};

const getUserId = (req) => {
    const id = Number(
        req.user?.id ??
        req.user?.user_id ??
        req.body?.user_id
    );

    return Number.isSafeInteger(id) && id > 0
        ? id
        : null;
};
const isDuplicateError = (error) => error.code === "ER_DUP_ENTRY";

const list = async (req, res) => {
    try {
        const search = String(req.query.search || "").trim();
        const status = String(req.query.status || "").toLowerCase();

        const limit = Math.min(
            Math.max(parseInt(req.query.limit, 10) || 50, 1),
            100
        );

        const page = Math.max(
            parseInt(req.query.page, 10) || 1,
            1
        );

        const result = await service.listReports({
            search,
            status,
            limit,
            offset: (page - 1) * limit
        });

        return res.json({
            success: true,
            data: result.reports,
            pagination: {
                page,
                limit,
                total: result.total,
                totalPages: Math.ceil(result.total / limit)
            }
        });

    } catch (error) {
        console.error("Batch reports list error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch batch reports"
        });
    }
};

const getById = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid report ID"
            });
        }

        const report = await service.getReportById(id);

        if (!report) {
            return res.status(404).json({
                success: false,
                message: "Batch report not found"
            });
        }

        return res.json({
            success: true,
            data: report
        });

    } catch (error) {
        console.error("Batch report detail error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch batch report"
        });
    }
};

const create = async (req, res) => {
    try {
        const data = parseBody(req.body);

        validateReport(data);

        const files = {
            batch_report_pdf: req.files?.batch_report_pdf?.[0],
            manufacturing_details_pdf:
                req.files?.manufacturing_details_pdf?.[0]
        };

        if (!files.batch_report_pdf) {
            throw new Error("Batch report PDF is required");
        }

        if (
            data.includes_manufacturing_details &&
            !files.manufacturing_details_pdf
        ) {
            throw new Error("Manufacturing details PDF is required");
        }

        const userId = data.user_id;//getUserId(req);

        const reportId = await service.createReport(
            data,
            files,
            userId
        );

        return res.status(201).json({
            success: true,
            message: "Batch report created successfully",
            report_id: reportId
        });

    } catch (error) {
        removeUploadedFiles(req.files);

        console.error("Batch report create error:", error.message);

        if (isDuplicateError(error)) {
            const field = error.message.includes("manufacturing")
                ? "Manufacturing number"
                : "Batch number";

            return res.status(409).json({
                success: false,
                message: `${field} already exists`
            });
        }

        const validationErrors = [
            "Batch number is required",
            "Batch number cannot exceed",
            "Manufacturing number cannot exceed",
            "Report title cannot exceed",
            "Batch report PDF is required",
            "Manufacturing details PDF is required",
            "Invalid manufacturing details flag",
            "Invalid report status"
        ];

        const isValidationError = validationErrors.some(
            (message) => error.message.includes(message)
        );

        if (isValidationError) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        if (error.message === "Authenticated user ID is missing") {
            return res.status(401).json({
                success: false,
                message: error.message
            });
        }

        return res.status(500).json({
            success: false,
            message: "Failed to create batch report"
        });
    }
};

const update = async (req, res) => {
    try {
        const data = parseBody(req.body);

        validateReport(data, true);

        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new Error("Invalid report ID");
        }

        const existing = await service.getReportById(id);

        if (!existing) {
            return res.status(404).json({
                success: false,
                message: "Batch report not found"
            });
        }

        // Retain existing values when fields are omitted.
        data.batch_number =
            data.batch_number ?? existing.batch_number;

        data.manufacturing_number =
            data.manufacturing_number !== undefined
                ? data.manufacturing_number
                : existing.manufacturing_number;

        data.report_title =
            data.report_title !== undefined
                ? data.report_title
                : existing.report_title;

        data.includes_manufacturing_details =
            data.includes_manufacturing_details !== undefined
                ? data.includes_manufacturing_details
                : Boolean(existing.includes_manufacturing_details);

        validateReport(data, true);

        const files = {
            batch_report_pdf: req.files?.batch_report_pdf?.[0],
            manufacturing_details_pdf:
                req.files?.manufacturing_details_pdf?.[0]
        };

        const userId = getUserId(req);

        const result = await service.updateReport(
            id,
            data,
            files,
            userId
        );

        // Delete old files only after the DB transaction commits.
        removeStoredFiles(result.cleanupPaths);

        return res.json({
            success: true,
            message: "Batch report updated successfully"
        });

    } catch (error) {
        removeUploadedFiles(req.files);

        console.error("Batch report update error:", error.message);

        if (isDuplicateError(error)) {
            const field = error.message.includes("manufacturing")
                ? "Manufacturing number"
                : "Batch number";

            return res.status(409).json({
                success: false,
                message: `${field} already exists`
            });
        }

        if (
            error.message === "Batch report not found"
        ) {
            return res.status(404).json({
                success: false,
                message: error.message
            });
        }

        if (error.message === "Invalid report ID") {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        if (error.message === "Authenticated user ID is missing") {
            return res.status(401).json({
                success: false,
                message: error.message
            });
        }

        const isValidationError = [
            "Batch number",
            "Manufacturing number",
            "Report title",
            "Manufacturing details PDF",
            "Invalid manufacturing"
        ].some((message) => error.message.includes(message));

        return res.status(isValidationError ? 400 : 500).json({
            success: false,
            message: isValidationError
                ? error.message
                : "Failed to update batch report"
        });
    }
};

const updateStatus = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const status = String(req.body.status || "").toLowerCase();

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid report ID"
            });
        }

        if (!["active", "inactive"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Status must be active or inactive"
            });
        }

        const userId = getUserId(req);

        const updated = await service.updateReportStatus(
            id,
            status,
            userId
        );

        if (!updated) {
            return res.status(404).json({
                success: false,
                message: "Batch report not found"
            });
        }

        return res.json({
            success: true,
            message: `Batch report ${status} successfully`,
            data: { id, status }
        });

    } catch (error) {
        console.error("Batch report status error:", error.message);

        return res.status(
            error.message === "Authenticated user ID is missing"
                ? 401
                : 500
        ).json({
            success: false,
            message: "Failed to update batch report status"
        });
    }
};

const remove = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid report ID"
            });
        }

        const deleted = await service.deleteReport(id);

        if (!deleted) {
            return res.status(404).json({
                success: false,
                message: "Batch report not found"
            });
        }

        removeStoredFiles([
            deleted.batch_report_pdf_path,
            deleted.manufacturing_details_pdf_path
        ]);

        return res.json({
            success: true,
            message: "Batch report deleted successfully"
        });

    } catch (error) {
        console.error("Batch report delete error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Failed to delete batch report"
        });
    }
};

module.exports = {
    list,
    getById,
    create,
    update,
    updateStatus,
    remove
};
