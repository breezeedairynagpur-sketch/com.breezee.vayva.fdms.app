const express = require("express");
const router = express.Router();

const authController = require("./auth.controller");
const authValidation = require("./auth.validation");

const authMiddleware = require("../../middleware/auth.middleware");

// ==========================================
// PUBLIC AUTHENTICATION ROUTES
// ==========================================

// Customer signup
router.post("/signup", authValidation.signupValidation, authController.signup);

// Customer / Employee login
router.post("/login", authValidation.loginValidation, authController.login);

// Staff login
router.post("/staff-login", authValidation.staffLoginValidation, authController.staffLogin);

// Forgot password
router.post("/forgot-password", authValidation.forgotPasswordValidation, authController.forgotPassword);

// Reset password
router.post("/reset-password", authValidation.resetPasswordValidation, authController.resetPassword);

// ==========================================
// PROTECTED AUTHENTICATION ROUTES
// ==========================================

// Logout
router.post("/logout", authMiddleware, authController.logout);

// Current logged-in user
router.get("/me", authMiddleware, authController.me);

// Send mobile OTP
router.post("/send-otp", authController.sendOTP);

// Verify mobile OTP
router.post("/verify-otp", authController.verifyOTP);

// Change password
router.post("/change-password", authMiddleware, authValidation.changePasswordValidation, authController.changePassword);

// Forgot password using mobile OTP
router.post("/forgot-password/send-otp", authController.sendForgotPasswordOTP);
router.post("/forgot-password/verify-otp", authController.verifyForgotPasswordOTP);
router.post("/forgot-password/reset", authController.resetPasswordWithOTP);


// retrieve
router.get(
    "/delivery-users",
    authController.getDeliveryUsers
);
module.exports = router;