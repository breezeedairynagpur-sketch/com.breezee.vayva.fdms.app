
const { body, validationResult } = require("express-validator");

// ==========================================
// VALIDATION ERROR HANDLER
// ==========================================

const validateRequest = (req, res, next) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: "Validation failed",
            errors: errors.array().map(error => ({
                field: error.path,
                message: error.msg
            }))
        });
    }

    next();
};

// ==========================================
// CUSTOMER SIGNUP VALIDATION
// ==========================================

const signupValidation = [
    body("full_name")
        .trim()
        .notEmpty()
        .withMessage("Full name is required")
        .isLength({ max: 150 })
        .withMessage("Full name cannot exceed 150 characters"),

    body("email")
        .optional({ values: "falsy" })
        .trim()
        .isEmail()
        .withMessage("Enter a valid email address")
        .isLength({ max: 150 })
        .withMessage("Email cannot exceed 150 characters"),

    body("mobile")
        .trim()
        .notEmpty()
        .withMessage("Mobile number is required")
        .matches(/^[0-9]{10,15}$/)
        .withMessage("Enter a valid mobile number"),

    body("password")
        .isString()
        .isLength({ min: 8, max: 128 })
        .withMessage("Password must contain 8 to 128 characters"),

    validateRequest
];

// ==========================================
// LOGIN VALIDATION
// ==========================================

const loginValidation = [
    body("identifier")
        .trim()
        .notEmpty()
        .withMessage("Email or mobile number is required"),

    body("password")
        .notEmpty()
        .withMessage("Password is required"),

    validateRequest
];
// ==========================================
// STAFF LOGIN VALIDATION
// ==========================================

const staffLoginValidation = [
    body("identifier")
        .trim()
        .notEmpty()
        .withMessage("Employee ID is required"),

    body("password")
        .notEmpty()
        .withMessage("Password is required"),

    validateRequest
];

// ==========================================
// FORGOT PASSWORD VALIDATION
// ==========================================

const forgotPasswordValidation = [
    body("identifier")
        .trim()
        .notEmpty()
        .withMessage("Email or mobile number is required"),

    validateRequest
];

// ==========================================
// RESET PASSWORD VALIDATION
// ==========================================

const resetPasswordValidation = [
    body("token")
        .trim()
        .notEmpty()
        .withMessage("Reset token is required"),

    body("new_password")
        .isString()
        .isLength({ min: 8, max: 128 })
        .withMessage("New password must contain 8 to 128 characters"),

    validateRequest
];

// ==========================================
// CHANGE PASSWORD VALIDATION
// ==========================================

const changePasswordValidation = [
    body("current_password")
        .notEmpty()
        .withMessage("Current password is required"),

    body("new_password")
        .isString()
        .isLength({ min: 8, max: 128 })
        .withMessage("New password must contain 8 to 128 characters"),

    validateRequest
];

// ==========================================
// EXPORT
// ==========================================

module.exports = {
    signupValidation,
    loginValidation,staffLoginValidation,
    forgotPasswordValidation,
    resetPasswordValidation,
    changePasswordValidation
};
