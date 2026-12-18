
const service = require("./address.service");

const list = async (req, res) => {
    try {
        const result = await service.list({
            search: req.query.search || "",
            status: req.query.status || "",
            page: req.query.page || 1,
            limit: req.query.limit || 20
        });

        res.json({
            success: true,
            data: result.customers,
            pagination: {
                total: result.total,
                page: result.page,
                limit: result.limit
            }
        });
    } catch (error) {
        console.error("Admin customers list error:", error);
        res.status(500).json({ success: false, message: "Failed to load customers" });
    }
};

const getById = async (req, res) => {
    try {
        const customer = await service.getById(req.params.id);

        if (!customer) {
            return res.status(404).json({
                success: false,
                message: "Customer not found"
            });
        }

        res.json({ success: true, data: customer });
    } catch (error) {
        console.error("Admin customer view error:", error);
        res.status(500).json({ success: false, message: "Failed to load customer" });
    }
};

const getAddresses = async (req, res) => {
    try {
        const addresses = await service.getAddresses(req.params.id);
        res.json({ success: true, data: addresses });
    } catch (error) {
        console.error("Admin customer address error:", error);
        res.status(500).json({ success: false, message: "Failed to load addresses" });
    }
};

const createAddress = async (req, res) => {
    try {
        const id = await service.createAddress(req.params.id, req.body);
        res.status(201).json({
            success: true,
            message: "Address created",
            data: { id }
        });
    } catch (error) {
        console.error("Admin address create error:", error);
        res.status(400).json({ success: false, message: error.message });
    }
};

const updateAddress = async (req, res) => {
    try {
        await service.updateAddress(req.params.id, req.params.addressId, req.body);
        res.json({ success: true, message: "Address updated" });
    } catch (error) {
        console.error("Admin address update error:", error);
        res.status(400).json({ success: false, message: error.message });
    }
};

const setDefaultAddress = async (req, res) => {
    try {
        await service.setDefaultAddress(req.params.id, req.params.addressId);
        res.json({ success: true, message: "Default address updated" });
    } catch (error) {
        console.error("Admin set default address error:", error);
        res.status(400).json({ success: false, message: error.message });
    }
};

const deleteAddress = async (req, res) => {
    try {
        await service.deleteAddress(
            req.params.id,
            req.params.addressId
        );

        res.json({
            success: true,
            message: "Address deleted"
        });
    } catch (error) {
        console.error("Admin address delete error:", error);

        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const updateStatus = async (req, res) => {
    try {
        await service.updateStatus(req.params.id, req.body.status);

        res.json({
            success: true,
            message: "Status updated successfully"
        });
    } catch (error) {
        console.error("Customer status update error:", error);

        res.status(400).json({
            success: false,
            message: error.message
        });
    }
};

const getCustomerDefaultAddress = async (req, res) => {
    try {
        const address = await service.getCustomerDefaultAddress(req.params.id);

        if (!address) {
            return res.status(404).json({
                success: false,
                message: "Default address not found"
            });
        }

        res.json({
            success: true,
            message: "Default address fetched successfully",
            data: address
        });

    } catch (error) {
        console.error("Customer default address error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to load default address"
        });
    }
};

module.exports = {
    list,
    getById,
    getAddresses,
    createAddress,
    updateAddress,
    setDefaultAddress,
    deleteAddress,
    updateStatus,
    getCustomerDefaultAddress
};
