
const service = require("./publicHome.service");

exports.getPublicHomeData = async (req, res) => {
    try {
        const data = await service.getPublicHomeData();

        return res.status(200).json({
            success: true,
            message: "Public homepage data fetched successfully",
            data
        });
    } catch (error) {
        console.error("Public homepage API error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch homepage data"
        });
    }
};
