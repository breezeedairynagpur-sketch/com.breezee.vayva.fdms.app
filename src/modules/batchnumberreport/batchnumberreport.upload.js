
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const uploadDirs = {
    batch_report_pdf: path.join(
        process.cwd(),
        "uploads",
        "reports",
        "batch-reports"
    ),

    manufacturing_details_pdf: path.join(
        process.cwd(),
        "uploads",
        "reports",
        "manufacturing-details"
    )
};

Object.values(uploadDirs).forEach((dir) => {
    fs.mkdirSync(dir, { recursive: true });
});

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const destination = uploadDirs[file.fieldname];

        if (!destination) {
            return cb(new Error("Invalid PDF upload field"));
        }

        cb(null, destination);
    },

    filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${crypto.randomUUID()}.pdf`;
        cb(null, uniqueName);
    }
});

const fileFilter = (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();

    if (ext !== ".pdf" || file.mimetype !== "application/pdf") {
        return cb(new Error("Only PDF files are allowed."));
    }

    cb(null, true);
};

const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 25 * 1024 * 1024,
        files: 2
    }
});

module.exports = upload;
