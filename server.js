
require("dotenv").config();

const app = require("./src/app");

const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";

const server = app.listen(PORT, () => {
    console.log("");
    console.log("========================================");
    console.log("       APPLICATION SERVER STARTED");
    console.log("========================================");
    console.log(` Environment : ${NODE_ENV}`);
    console.log(` Port        : ${PORT}`);
    console.log(` Backend     : http://localhost:${PORT}`);
    console.log(` Frontend    : ${process.env.FRONTEND_URL || "Not configured"}`);
    console.log(" Status      : Running");
    console.log("========================================");
    console.log("");
});

// Graceful shutdown
const shutdown = (signal) => {
    console.log(`\n${signal} received. Shutting down server...`);

    server.close(() => {
        console.log("Server closed successfully.");
        process.exit(0);
    });

    setTimeout(() => {
        console.error("Forced shutdown due to timeout.");
        process.exit(1);
    }, 10000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
