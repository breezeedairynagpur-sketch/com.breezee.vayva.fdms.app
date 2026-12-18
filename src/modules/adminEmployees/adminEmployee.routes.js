const express = require("express");
const router = express.Router();

const controller = require("./adminEmployee.controller");
const authMiddleware = require("../../middleware/auth.middleware");

// =====================================================
// ADMIN ACCESS GUARD
// =====================================================

const adminOnly = (req, res, next) => {

    // console.log("AUTH USER:", req.user);
    
    const role = req.user?.role || req.user?.user_role;

    if (
        !req.user ||
        role !== "admin"
    ) {
        return res.status(403).json({
            success: false,
            message: "Admin access required"
        });
    }

    next();
};

// =====================================================
// PROTECTED ROUTES
// =====================================================

router.use(authMiddleware);
router.use(adminOnly);

// LIST
router.get("/", controller.getAdminEmployees);

// DETAILS
router.get("/:id", controller.getAdminEmployeeDetails);

// CREATE
router.post("/", controller.createAdminEmployee);

// UPDATE
router.put("/:id", controller.updateAdminEmployee);

// STATUS
router.patch("/:id/status", controller.updateAdminEmployeeStatus);

// ADMIN PASSWORD RESET
router.patch("/:id/reset-password", controller.resetAdminEmployeePassword);

// SOFT DELETE
router.delete("/:id", controller.deleteAdminEmployee);

module.exports = router;