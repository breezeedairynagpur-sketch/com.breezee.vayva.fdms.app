
const authService = require("./auth.service");
const { logFromRequest } = require("../systemLogs/systemLogs.service");

// ==========================================
// AUTH CONTROLLER
// VAYVA FDMS
// ==========================================

// ==========================================
// CUSTOMER SIGNUP
// POST /api/auth/signup
// ==========================================

const signup = async (req, res) => {
    try {
        const user = await authService.signup({
    ...req.body,
    full_name: req.body.full_name || req.body.name
});

        await logFromRequest(req, {
            log_type: "activity",
            module: "auth",
            action: "signup",
            user_id: user.id,
            account_type: "customer",
            user_role: "customer",
            description: "Customer registered successfully",
            status: "success"
        });

        return res.status(201).json({
            success: true,
            message: "Customer registered successfully",
            data: user
        });
    } catch (error) {
        console.error("Signup Error:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "signup_failed",
            account_type: "system",
            description: "Customer registration failed",
            status: "failed",
            error_message: error.message
        });

        const statusCode =
            error.message.includes("already registered") ||
            error.message.includes("required") ||
            error.message.includes("at least") ||
            error.message.includes("verify") ? 400 : 500;

        return res.status(statusCode).json({
            success: false,
            message: error.message || "Registration failed"
        });
    }
};

// ==========================================
// LOGIN
// POST /api/auth/login
// ==========================================


const login = async (req, res) => {
    try {
        const { identifier, password } = req.body;
        const result = await authService.login(identifier, password);

        // Authentication cookie
        res.cookie("vayva_token", result.token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 24 * 60 * 60 * 1000,
            path: "/"
        });

        await logFromRequest(req, {
            log_type: "activity",
            module: "auth",
            action: "login",
            user_id: result.user.id,
            account_type: result.user.account_type,
            user_role: result.user.role,
            description: "User logged in successfully",
            status: "success"
        });

        return res.status(200).json({
            success: true,
            message: "Login successful",
            data: { user: result.user }
        });
    } catch (error) {
        console.error("Login Error:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "login_failed",
            account_type: "system",
            description: "Login attempt failed",
            status: "failed",
            error_message: error.message
        });

        const statusCode =
            error.message.includes("required") ||
            error.message.includes("Invalid") ||
            error.message.includes("inactive") ||
            error.message.includes("blocked") ? 401 : 500;

        return res.status(statusCode).json({
            success: false,
            message: error.message || "Login failed"
        });
    }
};
// ==========================================
// STAFF LOGIN
// POST /api/auth/staff-login
// ====================================



const staffLogin = async (req, res) => {
    try {
        const { identifier, password } = req.body;
        const result = await authService.staffLogin(identifier, password);

        // Authentication cookie
        res.cookie("vayva_token", result.token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 24 * 60 * 60 * 1000,
            path: "/"
        });

        await logFromRequest(req, {
            log_type: "activity",
            module: "auth",
            action: "staff_login",
            user_id: result.user.id,
            account_type: result.user.account_type,
            user_role: result.user.role,
            description: "Staff member logged in successfully",
            status: "success"
        });

        return res.status(200).json({
            success: true,
            message: "Staff login successful",
            data: { user: result.user }
        });
    } catch (error) {
        console.error("Staff Login Error:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "staff_login_failed",
            account_type: "system",
            description: "Login attempt failed",
            status: "failed",
            error_message: error.message
        });

        const statusCode =
            error.message.includes("required") ||
            error.message.includes("Invalid") ||
            error.message.includes("inactive") ||
            error.message.includes("blocked") ? 401 : 500;

        return res.status(statusCode).json({
            success: false,
            message: error.message || "Login failed"
        });
    }
};

// ==========================================
// LOGOUT
// POST /api/auth/logout
// ==========================================

const logout = async (req, res) => {
    try {
        res.clearCookie("vayva_token", {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/"
        });

        await logFromRequest(req, {
            log_type: "activity",
            module: "auth",
            action: "logout",
            description: "User logged out successfully",
            status: "success"
        });

        return res.status(200).json({
            success: true,
            message: "Logout successful"
        });
    } catch (error) {
        console.error("Logout Error:", error.message);

        await logFromRequest(req, {
            log_type: "error",
            module: "auth",
            action: "logout_failed",
            description: "Logout failed",
            status: "failed",
            error_message: error.message
        });

        return res.status(500).json({
            success: false,
            message: "Logout failed"
        });
    }
};

// ==========================================
// CURRENT USER
// GET /api/auth/me
// ==========================================

const me = async (req, res) => {
    try {
        const user = await authService.getCurrentUser(
            req.user.id,
            req.user.account_type
        );

        return res.status(200).json({
            success: true,
            message: "User information fetched successfully",
            data: user
        });
    } catch (error) {
        console.error("Current User Error:", error.message);

        await logFromRequest(req, {
            log_type: "warning",
            module: "auth",
            action: "get_current_user_failed",
            description: "Failed to fetch authenticated user",
            status: "failed",
            error_message: error.message
        });

        return res.status(401).json({
            success: false,
            message: "Unable to fetch authenticated user"
        });
    }
};

// ==========================================
// FORGOT PASSWORD
// POST /api/auth/forgot-password
// ==========================================

const forgotPassword = async (req, res) => {
    try {
        const { identifier } = req.body;
        const result = await authService.forgotPassword(identifier);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "forgot_password_requested",
            description: "Password recovery requested",
            status: "success"
        });

        return res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        console.error("Forgot Password Error:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "forgot_password_failed",
            description: "Password recovery request failed",
            status: "failed",
            error_message: error.message
        });

        return res.status(400).json({
            success: false,
            message: error.message || "Password recovery failed"
        });
    }
};

// ==========================================
// RESET PASSWORD
// POST /api/auth/reset-password
// ==========================================

const resetPassword = async (req, res) => {
    try {
        const { token, new_password } = req.body;
        const result = await authService.resetPassword(token, new_password);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "password_reset",
            description: "Password reset successfully using reset token",
            status: "success"
        });

        return res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        console.error("Reset Password Error:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "password_reset_failed",
            description: "Password reset using reset token failed",
            status: "failed",
            error_message: error.message
        });

        return res.status(400).json({
            success: false,
            message: error.message || "Password reset failed"
        });
    }
};

// ==========================================
// CHANGE PASSWORD
// POST /api/auth/change-password
// ==========================================

const changePassword = async (req, res) => {
    try {
        const { current_password, new_password } = req.body;

        const result = await authService.changePassword(
            req.user.id,
            req.user.account_type,
            current_password,
            new_password
        );

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "change_password",
            description: "Authenticated user changed password",
            status: "success"
        });

        return res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        console.error("Change Password Error:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "change_password_failed",
            description: "Password change failed",
            status: "failed",
            error_message: error.message
        });

        const statusCode = error.message.includes("incorrect") ? 401 : 400;

        return res.status(statusCode).json({
            success: false,
            message: error.message || "Password change failed"
        });
    }
};

// ==========================================
// OTP MANAGEMENT
// ==========================================


// ==========================================
// SEND OTP
// ==========================================

const sendOTP = async (req, res) => {
    try {
        const { mobile, purpose = "registration" } = req.body;
        const result = await authService.sendOTP({ mobile, purpose });

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "otp_sent",
            description: `OTP sent for purpose: ${purpose}`,
            status: "success",
            additional_data: {
                purpose
            }
        });

        return res.status(200).json(result);
    } catch (error) {
        console.error("Send OTP Error:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "otp_send_failed",
            description: "OTP sending failed",
            status: "failed",
            error_message: error.message
        });

        const clientErrors = [
            "Mobile number required",
            "Invalid mobile number",
            "Invalid OTP purpose",
            "Mobile number already registered",
            "User not found",
            "Mobile number already verified",
            "OTP resend limit reached. Try again later",
            "No customer account found",
            "Customer account is inactive"
        ];

        return res.status(clientErrors.includes(error.message) ? 400 : 500).json({
            success: false,
            message: error.message || "Unable to send OTP"
        });
    }
};

// ==========================================
// VERIFY OTP
// ==========================================

const verifyOTP = async (req, res) => {
    try {
        const { mobile, otp, purpose = "registration" } = req.body;
        const result = await authService.verifyOTP({ mobile, otp, purpose });

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "otp_verified",
            description: `OTP verification successful for purpose: ${purpose}`,
            status: "success",
            additional_data: {
                purpose
            }
        });

        return res.status(200).json(result);
    } catch (error) {
        console.error("Verify OTP Error:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "otp_verification_failed",
            description: "OTP verification failed",
            status: "failed",
            error_message: error.message
        });

        const clientErrors = [
            "Mobile number and OTP required",
            "Invalid OTP",
            "Invalid OTP purpose",
            "OTP expired",
            "Maximum OTP attempts reached",
            "Please request OTP again"
        ];

        return res.status(clientErrors.includes(error.message) ? 400 : 500).json({
            success: false,
            verified: false,
            message: error.message || "OTP verification failed"
        });
    }
};

// ==========================================
// FORGOT PASSWORD - SEND OTP
// ==========================================

const sendForgotPasswordOTP = async (req, res) => {
    try {
        const { mobile } = req.body;

        if (!mobile) {
            await logFromRequest(req, {
                log_type: "security",
                module: "auth",
                action: "forgot_password_otp_send_failed",
                description: "Forgot password OTP request failed due to missing mobile",
                status: "failed"
            });

            return res.status(400).json({
                success: false,
                message: "Mobile number is required"
            });
        }

        const result = await authService.sendForgotPasswordOTP(mobile);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "forgot_password_otp_sent",
            description: "Forgot password OTP sent successfully",
            status: "success"
        });

        return res.status(200).json({
    success: true,
    message: result.message,
    ...(process.env.NODE_ENV !== "production" &&
        result.development_otp
        ? { development_otp: result.development_otp }
        : {})
});
    } catch (error) {
        console.error("FORGOT SEND OTP:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "forgot_password_otp_send_failed",
            description: "Forgot password OTP sending failed",
            status: "failed",
            error_message: error.message
        });

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// ==========================================
// FORGOT PASSWORD - VERIFY OTP
// ==========================================

const verifyForgotPasswordOTP = async (req, res) => {
    try {
        const { mobile, otp } = req.body;

        if (!mobile || !otp) {
            await logFromRequest(req, {
                log_type: "security",
                module: "auth",
                action: "forgot_password_otp_verification_failed",
                description: "Forgot password OTP verification failed due to missing input",
                status: "failed"
            });

            return res.status(400).json({
                success: false,
                message: "Mobile number and OTP are required"
            });
        }

        const result = await authService.verifyForgotPasswordOTP(mobile, otp);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "forgot_password_otp_verified",
            description: "Forgot password OTP verified successfully",
            status: "success"
        });

        return res.status(200).json({
            success: true,
            verified: true,
            resetToken: result.resetToken,
            message: "Mobile verified successfully"
        });
    } catch (error) {
        console.error("FORGOT VERIFY OTP:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "forgot_password_otp_verification_failed",
            description: "Forgot password OTP verification failed",
            status: "failed",
            error_message: error.message
        });

        return res.status(400).json({
            success: false,
            verified: false,
            message: error.message
        });
    }
};

// ==========================================
// FORGOT PASSWORD - RESET PASSWORD
// ==========================================

const resetPasswordWithOTP = async (req, res) => {
    try {
        const { resetToken, new_password } = req.body;

        if (!resetToken || !new_password) {
            await logFromRequest(req, {
                log_type: "security",
                module: "auth",
                action: "password_reset_otp_failed",
                description: "Password reset via OTP failed due to missing input",
                status: "failed"
            });

            return res.status(400).json({
                success: false,
                message: "Reset token and new password are required"
            });
        }

        if (new_password.length < 8) {
            await logFromRequest(req, {
                log_type: "security",
                module: "auth",
                action: "password_reset_otp_failed",
                description: "Password reset via OTP failed due to password length",
                status: "failed"
            });

            return res.status(400).json({
                success: false,
                message: "Password must contain at least 8 characters"
            });
        }

        const result = await authService.resetPasswordWithOTP(resetToken, new_password);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "password_reset_otp",
            description: "Customer password reset successfully using OTP",
            status: "success"
        });

        return res.status(200).json({
            success: true,
            message: result.message
        });
    } catch (error) {
        console.error("RESET PASSWORD:", error.message);

        await logFromRequest(req, {
            log_type: "security",
            module: "auth",
            action: "password_reset_otp_failed",
            description: "Password reset using OTP failed",
            status: "failed",
            error_message: error.message
        });

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};



// ==========================================
// GET ALL DELIVERY USERS
// GET /api/auth/delivery-users
// ==========================================

const getDeliveryUsers = async (req, res) => {
    try {
        const users = await authService.getDeliveryUsers();

        return res.status(200).json({
            success: true,
            message: "Delivery users fetched successfully",
            data: users
        });

    } catch (error) {
        console.error("Get Delivery Users Error:", error.message);

        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch delivery users"
        });
    }
};


// ==========================================
// EXPORT CONTROLLERS
// ==========================================

module.exports = {
    signup,
    login,
    staffLogin,
    logout,
    me,
    forgotPassword,
    resetPassword,
    changePassword,
    sendOTP,
    verifyOTP,
    sendForgotPasswordOTP,
    verifyForgotPasswordOTP,
    resetPasswordWithOTP,
    getDeliveryUsers
};
