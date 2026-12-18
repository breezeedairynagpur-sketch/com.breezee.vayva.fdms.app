
const express = require("express");
const router = express.Router();

const controller = require("./batchnumberreport.controller");
const upload = require("./batchnumberreport.upload");

// ==========================================
// PUBLIC ROUTES
// ==========================================

router.get("/", controller.list);

router.get("/:id", controller.getById);

// ==========================================
// CREATE REPORT
// ==========================================

router.post(
    "/",
    upload.fields([
        { name: "batch_report_pdf", maxCount: 1 },
        { name: "manufacturing_details_pdf", maxCount: 1 }
    ]),
    controller.create
);

// ==========================================
// UPDATE REPORT
// ==========================================

router.put(
    "/:id",
    upload.fields([
        { name: "batch_report_pdf", maxCount: 1 },
        { name: "manufacturing_details_pdf", maxCount: 1 }
    ]),
    controller.update
);

// ==========================================
// UPDATE STATUS
// ==========================================

router.patch("/:id/status", controller.updateStatus);

// ==========================================
// DELETE REPORT
// ==========================================

router.delete("/:id", controller.remove);

// ==========================================
// UPLOAD ERROR HANDLING
// ==========================================

router.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    const fs = require("fs");

    Object.values(req.files || {}).flat().forEach((file) => {
        try {
            if (file.path && fs.existsSync(file.path)) {
                fs.unlinkSync(file.path);
            }
        } catch (cleanupError) {
            console.error("Upload cleanup error:", cleanupError.message);
        }
    });

    if (error instanceof require("multer").MulterError) {
        return res.status(400).json({
            success: false,
            message:
                error.code === "LIMIT_FILE_SIZE"
                    ? "PDF size cannot exceed 25 MB"
                    : error.message
        });
    }

    if (
        error.message &&
        (
            error.message.includes("Only PDF") ||
            error.message.includes("Invalid PDF")
        )
    ) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    console.error("Batch reports route error:", error.message);

    return res.status(500).json({
        success: false,
        message: "Batch report request failed"
    });
});

module.exports = router;
