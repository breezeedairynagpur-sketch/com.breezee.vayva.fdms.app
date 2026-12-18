const deliveryPersonsService = require("./deliveryPersons.service");

async function getDeliveryPersons(req, res) {
    try {
        const { id, role, period = "today" } = req.query;

        const data = await deliveryPersonsService.getDeliveryPersons({
            managerId: id,
            role,
            period
        });

        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        console.error("Delivery persons dashboard error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.message || "Failed to load delivery persons"
        });
    }
}

async function getDeliveryPersonDetails(req, res) {
    try {
        const { id, role, period = "today" } = req.query;
        const deliveryPersonId = req.params.deliveryPersonId;

        const data = await deliveryPersonsService.getDeliveryPersonDetails({
            managerId: id,
            role,
            deliveryPersonId,
            period
        });

        return res.status(200).json({
            success: true,
            data
        });
    } catch (error) {
        console.error("Delivery person details error:", error);

        return res.status(error.status || 500).json({
            success: false,
            message: error.message || "Failed to load delivery person details"
        });
    }
}

module.exports = {
    getDeliveryPersons,
    getDeliveryPersonDetails
};