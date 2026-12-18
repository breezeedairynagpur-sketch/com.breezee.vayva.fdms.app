const service = require("./checkout.service");

const getCheckoutItems = async (req, res) => {
    try {
        const result = await service.getCheckoutItems(req.body);

        return res.status(200).json({
            success: true,
            message: "Checkout summary fetched successfully",
            data: result
        });

    } catch (error) {
        console.error("Checkout summary error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to calculate checkout summary"
        });
    }
};

module.exports = {
    getCheckoutItems
};