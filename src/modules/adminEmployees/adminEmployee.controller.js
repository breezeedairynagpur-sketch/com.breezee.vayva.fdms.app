const service = require("./adminEmployee.service");

// =====================================================
// LIST
// =====================================================

exports.getAdminEmployees = async (req, res) => {
    try {
        const data = await service.getAdminEmployees(req.query);

        return res.status(200).json({
            success: true,
            message: "Employees fetched successfully",
            data
        });
    } catch (error) {
        console.error("Admin Employees:", error.message);

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// =====================================================
// DETAILS
// =====================================================

exports.getAdminEmployeeDetails = async (req, res) => {
    try {
        const data = await service.getAdminEmployeeDetails(
            req.params.id
        );

        return res.status(200).json({
            success: true,
            message: "Employee details fetched successfully",
            data
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// =====================================================
// CREATE
// =====================================================

exports.createAdminEmployee = async (req, res) => {
    try {
        const data = await service.createAdminEmployee(req.body);

        return res.status(201).json({
            success: true,
            message: data.message,
            data
        });
    } catch (error) {
        console.error("Create Employee:", error.message);

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// =====================================================
// UPDATE
// =====================================================

exports.updateAdminEmployee = async (req, res) => {
    try {
        const data = await service.updateAdminEmployee(
            req.params.id,
            req.body
        );

        return res.status(200).json({
            success: true,
            message: data.message,
            data
        });
    } catch (error) {
        console.error("Update Employee:", error.message);

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// =====================================================
// STATUS
// =====================================================

exports.updateAdminEmployeeStatus = async (req, res) => {
    try {
        const data = await service.updateAdminEmployeeStatus(
            req.params.id,
            req.body.status
        );

        return res.status(200).json({
            success: true,
            message: data.message,
            data
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// =====================================================
// RESET PASSWORD
// =====================================================

exports.resetAdminEmployeePassword = async (req, res) => {
    try {
        const data = await service.resetAdminEmployeePassword(
            req.params.id,
            req.body
        );

        return res.status(200).json({
            success: true,
            message: data.message,
            data
        });
    } catch (error) {
        console.error("Reset Employee Password:", error.message);

        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

// =====================================================
// DELETE
// =====================================================

exports.deleteAdminEmployee = async (req, res) => {
    try {
        const data = await service.deleteAdminEmployee(
            req.params.id
        );

        return res.status(200).json({
            success: true,
            message: data.message,
            data
        });
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: error.message
        });
    }
};