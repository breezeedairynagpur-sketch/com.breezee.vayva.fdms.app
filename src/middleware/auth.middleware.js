
const jwt = require("jsonwebtoken");

// ==========================================
// VAYVA FDMS AUTHENTICATION MIDDLEWARE
// ==========================================

const authMiddleware = (req, res, next) => {
    try {
        // Get token from HTTP-only cookie
        const token = req.cookies?.vayva_token;

        if (!token) {
            return res.status(401).json({
                success: false,
                message: "Authentication required. Please login."
            });
        }

        // Verify JWT token
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        // Attach authenticated user information
        req.user = {
            id: decoded.id,
            account_type: decoded.account_type,
            role: decoded.role
        };

        next();

    } catch (error) {
        console.error("Authentication Error:", error.message);

        return res.status(401).json({
            success: false,
            message: "Invalid or expired authentication token"
        });
    }
};

module.exports = authMiddleware;
