
const express = require("express");
const path = require("path");

const settingsRoutes = require("./modules/settings/settings.routes");
const authRoutes = require("./modules/auth/auth.routes");
 
const app = express();





// Middleware 
const cookieParser = require("cookie-parser");


const cors = require("cors");
const allowedOrigins = [
    "https://breezee_vayva_fdms.onrender.com",
    "https://breezee_vayva_fdms.onrender.com/",
    "http://localhost:3000",
    "http://localhost:3000/"
];
app.use(cors({
    origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"]
}));

app.use(express.json());
app.use(cookieParser());

// Middleware
app.use(express.json());
app.use(cookieParser());

// API Routes
app.use("/api/settings", settingsRoutes);
//Auth Routes
app.use("/api/auth", authRoutes);

// auth on all request
const authMiddleware = require("./middleware/auth.middleware");
//customer
 
const productsRoutes = require("./modules/products/products.routes");
 
// Serve local product images
app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));

// Product module
app.use("/api/products", productsRoutes);

// addrress
const adminCustomersRoutes = require("./modules/address/address.routes");
app.use("/api/admin-customers",authMiddleware, adminCustomersRoutes);

const addressRoutes = require("./modules/address/customerAddress.routes");
app.use("/api/customers", addressRoutes);
const checkoutRoutes = require("./modules/checkout/checkout.routes");

app.use("/api/customers/checkout", checkoutRoutes);

const ordersRoutes = require("./modules/orders/orders.routes");

app.use("/api/orders", ordersRoutes);

const manageOrderandCashRoutes = require('./modules/manageOrderandCash/manageOrderandCash.routes');
app.use('/api/manage-order-cash', manageOrderandCashRoutes);



const couponRoutes = require("./modules/coupons/coupon.routes");

app.use("/api/admin/coupons", couponRoutes)
app.use("/api/public/coupons", couponRoutes)

const adminEmployeeRoutes = require("./modules/adminEmployees/adminEmployee.routes");
app.use("/api/admin/employees", adminEmployeeRoutes);

// ================================================
// DATABASE EXCEL BACKUP
// ================================================

const dailyBackupRoutes = require(
    "./modules/dailyBackup/dailyBackup.routes"
);

app.use(
    "/api/admin/database-backup",
    dailyBackupRoutes
);

const siteSettingsRoutes = require('./modules/siteSettings/siteSettings.routes');
app.use("/api/site-settings/admin", siteSettingsRoutes);


const publicHomeRoutes = require("./modules/public/publicHome.routes");
app.use("/api/public/home", publicHomeRoutes);


const publicProductsRoutes = require("./modules/public/publicProducts.routes");
app.use("/api/public/products", publicProductsRoutes);

const batchNumberReportsRoutes = require(
    "./modules/batchnumberreport/batchnumberreport.routes"
);

app.use(
    "/api/batch-number-reports",
    batchNumberReportsRoutes
);
app.use(
    "/uploads",
    express.static(
        path.join(process.cwd(), "uploads")
    )
);
// React production build
// Customer UI Path
const frontendPath = path.join(__dirname, "../vayva.fdms.customerUI");
app.use(express.static(frontendPath));


// employes frontend
const staffPath = path.join(__dirname, "../vayva.fdms.staffUI");
app.use("/staff", express.static(staffPath));

// Vayva frontend
const vayvaPath = path.join(__dirname, "../vayvaFDMSUI");
app.use("/vayva", express.static(vayvaPath));


// React UI fallback (Express 5 compatible)
app.use((req, res, next) => {
    if (req.path.startsWith("/api/")) {
        return next();
    }

    res.sendFile(
        path.join(frontendPath, "index.html"),
        (err) => {
            if (err) next(err);
        }
    );
});

// 404 Handler
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
});

module.exports = app;
