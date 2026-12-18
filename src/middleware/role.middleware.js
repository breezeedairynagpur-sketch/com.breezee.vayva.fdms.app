
// ==========================================
// VAYVA FDMS - ROLE BASED ACCESS CONTROL
// ==========================================

// Allowed roles middleware
const allowRoles = (...allowedRoles) => {
    return (req, res, next) => {
        try {
            // Authentication middleware must run first
            if (!req.user) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required"
                });
            }

            const userRole = req.user.role;

            if (!userRole || !allowedRoles.includes(userRole)) {
                return res.status(403).json({
                    success: false,
                    message: "You do not have permission to access this resource"
                });
            }

            next();

        } catch (error) {
            console.error("Role Middleware Error:", error.message);

            return res.status(500).json({
                success: false,
                message: "Role verification failed"
            });
        }
    };
};

// ==========================================
// ROLE SHORTCUTS
// ==========================================

const isAdmin = allowRoles("admin");

const isManager = allowRoles("manager");

const isDelivery = allowRoles("delivery");

const isCustomer = allowRoles("customer");

const isAdminOrManager = allowRoles("admin", "manager");

const isStaff = allowRoles(
    "admin",
    "manager",
    "production",
    "delivery",
    "staff"
);

module.exports = {
    allowRoles,
    isAdmin,
    isManager,
    isDelivery,
    isCustomer,
    isAdminOrManager,
    isStaff
};
