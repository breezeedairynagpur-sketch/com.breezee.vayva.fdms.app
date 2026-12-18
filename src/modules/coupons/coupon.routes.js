const express = require("express");
const router = express.Router();

const controller = require("./coupon.controller");

// Apply your existing admin authentication/authorization
// middleware here, or use the router's existing middleware.

// LIST + KPI
router.get("/", controller.getAdminCoupons);

// SINGLE COUPON
router.get("/:id", controller.getAdminCouponById);

// CREATE
router.post("/", controller.createAdminCoupon);

// UPDATE
router.put("/:id", controller.updateAdminCoupon);

// ENABLE / DISABLE
router.patch("/:id/status", controller.toggleAdminCouponStatus);

// HISTORY
router.get("/:id/history", controller.getAdminCouponHistory);

// DELETE
router.delete("/:id", controller.deleteAdminCoupon);

// PUBLIC COUPON VALIDATION
router.post("/validate", controller.validateCoupon);

module.exports = router;