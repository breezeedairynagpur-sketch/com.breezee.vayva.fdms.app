
const service = require("./products.service");
const fs = require("fs");
const path = require("path");

const removeUploadedFiles = (files = []) => {
    files.forEach((file) => {
        try {
            if (fs.existsSync(file.path)) {
                fs.unlinkSync(file.path);
            }
        } catch (error) {
            console.error("Uploaded file cleanup failed:", error.message);
        }
    });
};

const parseBody = (body) => {
    const parsed = { ...body };

    // Multer multipart fields arrive as strings
    const booleanFields = ["is_featured", "is_offer", "tax_inclusive"];
    booleanFields.forEach((field) => {
        if (parsed[field] !== undefined) {
            parsed[field] = parsed[field] === "true" || parsed[field] === "1";
        }
    });

    ["mrp", "selling_price", "discount_value", "tax_percentage", "weight"].forEach((field) => {
        if (parsed[field] !== undefined && parsed[field] !== "") {
            parsed[field] = Number(parsed[field]);
        }
    });

    if (parsed.specifications === "") {
        parsed.specifications = null;
    }

    return parsed;
};

const validateProduct = (data) => {
    const required = [
        "category_name",
        "category_slug",
        "category_code",
        "product_code",
        "product_name",
        "slug"
    ];

    const missing = required.filter(
        (field) => !data[field] || String(data[field]).trim() === ""
    );

    if (missing.length) {
        throw new Error(`Required fields missing: ${missing.join(", ")}`);
    }

    if (data.mrp !== undefined && data.mrp < 0) {
        throw new Error("MRP cannot be negative");
    }

    if (data.selling_price !== undefined && data.selling_price < 0) {
        throw new Error("Selling price cannot be negative");
    }

    if (data.discount_value !== undefined && data.discount_value < 0) {
        throw new Error("Discount value cannot be negative");
    }

    if (data.tax_percentage !== undefined &&
        (data.tax_percentage < 0 || data.tax_percentage > 100)) {
        throw new Error("Tax percentage must be between 0 and 100");
    }

    if (data.discount_type &&
        !["none", "percentage", "fixed"].includes(data.discount_type)) {
        throw new Error("Invalid discount type");
    }

    if (data.status &&
        !["active", "inactive", "draft"].includes(data.status)) {
        throw new Error("Invalid product status");
    }
};

const list = async (req, res) => {
    try {
        const search = String(req.query.search || "").trim();
        const status = req.query.status || "";

        const limit = Math.min(
            Math.max(parseInt(req.query.limit, 10) || 50, 1),
            100
        );

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const offset = (page - 1) * limit;

        const result = await service.listProducts({
            search,
            status,
            limit,
            offset
        });

        res.json({
            success: true,
            data: result.products,
            pagination: {
                page,
                limit,
                total: result.total,
                totalPages: Math.ceil(result.total / limit)
            }
        });
    } catch (error) {
        console.error("Products list error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to fetch products"
        });
    }
};

const getById = async (req, res) => {
    try {
        const product = await service.getProductById(req.params.id);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        res.json({
            success: true,
            data: product
        });
    } catch (error) {
        console.error("Product detail error:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch product"
        });
    }
};

const create = async (req, res) => {
    try {
        const data = parseBody(req.body);
        validateProduct(data);

        const productId = await service.createProduct(data, req.files || []);

        res.status(201).json({
            success: true,
            message: "Product created successfully",
            product_id: productId
        });
    } catch (error) {
        removeUploadedFiles(req.files);

        console.error("Product create error:", error.message);

        const isValidationError =
            error.message.startsWith("Required fields") ||
            error.message.includes("cannot be negative") ||
            error.message.includes("must be between") ||
            error.message.includes("Invalid product") ||
            error.message.includes("Invalid discount") ||
            error instanceof SyntaxError;

        res.status(isValidationError ? 400 : 500).json({
            success: false,
            message: isValidationError ? error.message : "Failed to create product"
        });
    }
};

const update = async (req, res) => {
    try {
        const data = parseBody(req.body);
        validateProduct(data);

        await service.updateProduct(req.params.id, data, req.files || []);

        res.json({
            success: true,
            message: "Product updated successfully"
        });
    } catch (error) {
        removeUploadedFiles(req.files);

        console.error("Product update error:", error.message);

        const isValidationError =
            error.message.startsWith("Required fields") ||
            error.message.includes("cannot be negative") ||
            error.message.includes("must be between") ||
            error.message.includes("Invalid product") ||
            error.message.includes("Invalid discount") ||
            error instanceof SyntaxError;

        const statusCode =
            error.message === "Product not found" ? 404 :
            isValidationError ? 400 : 500;

        res.status(statusCode).json({
            success: false,
            message: statusCode === 500 ? "Failed to update product" : error.message
        });
    }
};

const remove = async (req, res) => {
    try {
        const deleted = await service.deleteProduct(req.params.id);

        if (!deleted) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        res.json({
            success: true,
            message: "Product deleted successfully"
        });
    } catch (error) {
        console.error("Product delete error:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to delete product"
        });
    }
};

const removeImage = async (req, res) => {
    try {
        const product = await service.getProductById(req.params.id);

        if (!product) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        const image = product.images.find(
            (item) => Number(item.id) === Number(req.params.imageId)
        );

        if (!image) {
            return res.status(404).json({
                success: false,
                message: "Image not found"
            });
        }

        const deleted = await service.deleteProductImage(
            req.params.id,
            req.params.imageId
        );

        if (deleted) {
            const imagePath = path.join(process.cwd(), image.image_path);

            try {
                if (fs.existsSync(imagePath)) {
                    fs.unlinkSync(imagePath);
                }
            } catch (error) {
                console.error("Image disk cleanup error:", error.message);
            }
        }

        res.json({
            success: true,
            message: "Product image removed successfully"
        });
    } catch (error) {
        console.error("Product image delete error:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to delete product image"
        });
    }
};

const setPrimaryImage = async (req, res) => {
    try {
        await service.setPrimaryImage(
            req.params.id,
            req.params.imageId
        );

        res.json({
            success: true,
            message: "Primary image updated successfully"
        });
    } catch (error) {
        const statusCode = error.message === "Product image not found" ? 404 : 500;

        res.status(statusCode).json({
            success: false,
            message: statusCode === 500
                ? "Failed to update primary image"
                : error.message
        });
    }
};

const updateStatus = async (req, res) => {
    try {
        const productId = req.params.id;
        const status = String(req.body.status || "").toLowerCase();

        if (!["active", "inactive"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Status must be active or inactive"
            });
        }

        const updated = await service.updateProductStatus(
            productId,
            status
        );

        if (!updated) {
            return res.status(404).json({
                success: false,
                message: "Product not found"
            });
        }

        res.json({
            success: true,
            message: `Product ${status} successfully`,
            data: {
                id: productId,
                status
            }
        });

    } catch (error) {
        console.error("Product status update error:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to update product status"
        });
    }
};

module.exports = {
    list,
    getById,
    create,
    update,
    remove,
    removeImage,
    setPrimaryImage,
    updateStatus
};
