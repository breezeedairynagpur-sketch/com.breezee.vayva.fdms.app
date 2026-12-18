const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

// ==========================================
// VAYVA FDMS AUTH HELPERS
// ==========================================

// Password hashing
const hashPassword = async (password) => { return await bcrypt.hash(password, 12); };

// Password comparison
const comparePassword = async (password, hashedPassword) => { return await bcrypt.compare(password, hashedPassword); };

// Generate JWT token
const generateToken = (user) => {
    if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is missing in environment variables");

    const payload = { id: user.id, account_type: user.account_type, role: user.role };

    return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "1d" });
};

// Verify JWT token
const verifyToken = (token) => {
    if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is missing in environment variables");

    return jwt.verify(token, process.env.JWT_SECRET);
};

// Export helpers
module.exports = { hashPassword, comparePassword, generateToken, verifyToken };