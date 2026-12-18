const service = require("./publicProducts.service");

exports.getAllPublicProducts = async (req, res) => {
    try {
        const data = await service.listPublicProducts({
            search: req.query.search || "",
            category: req.query.category || "",
            featured: req.query.featured ?? "",
            offer: req.query.offer ?? "",
            limit: req.query.limit || 50,
            offset: req.query.offset || 0
        });

        return res.status(200).json({
            success: true,
            message: "Public products fetched successfully",
            data
        });
    } catch (error) {
        console.error("Public products error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch public products"
        });
    }
};


exports.getPublicProductById = async (req, res) => {
    try {
        const product = await service.getPublicProductById(req.params.id);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        return res.status(200).json({
            success: true,
            message: "Public product fetched successfully",
            data: product
        });
    } catch (error) {
        console.error("Public product detail error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to fetch product"
        });
    }
};