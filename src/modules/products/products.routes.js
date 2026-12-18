
const express = require("express");
const router = express.Router();

const controller = require("./products.controller");
const upload = require("./products.upload");

// Your existing authentication middleware exports directly as a function
const authMiddleware = require("../../middleware/auth.middleware");

// ==========================================
// ADMIN ROLE CHECK
// ==========================================
const isAdmin = (req, res, next) => {
    const role = String(req.user?.role || "").toLowerCase();

    if (role !== "admin") {
        return res.status(403).json({
            success: false,
            message: "Access denied. Admin only."
        });
    }

    next();
};

// Authentication + Admin authorization
const adminOnly = [authMiddleware, isAdmin];

// ==========================================
// PRODUCT ROUTES
// ==========================================

// List products - Public route
router.get("/",  controller.list);

// View product - Public route
router.get("/:id",  controller.getById);

// Create product
router.post(
    "/",
    ...adminOnly,
    upload.array("images", 10),
    controller.create
);

// Update product
router.put(
    "/:id",
    ...adminOnly,
    upload.array("images", 10),
    controller.update
);

// Delete product (soft delete)
router.delete("/:id", ...adminOnly, controller.remove);

// Delete product image
router.delete(
    "/:id/images/:imageId",
    ...adminOnly,
    controller.removeImage
);

// Set primary product image
router.patch(
    "/:id/images/:imageId/primary",
    ...adminOnly,
    controller.setPrimaryImage
);

// ==========================================
// UPLOAD ERROR HANDLING
// ==========================================
router.use((error, req, res, next) => {
    if (res.headersSent) {
        return next(error);
    }

    if (error instanceof require("multer").MulterError) {
        return res.status(400).json({
            success: false,
            message:
                error.code === "LIMIT_FILE_SIZE"
                    ? "Image size cannot exceed 5 MB"
                    : error.message
        });
    }

    if (error.message && error.message.includes("Only JPG")) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }

    console.error("Products route error:", error.message);

    return res.status(500).json({
        success: false,
        message: "Product request failed"
    });
});


 
 
// Manager can only change product status
router.patch(
    "/:id/status",
    controller.updateStatus
);


module.exports = router;
