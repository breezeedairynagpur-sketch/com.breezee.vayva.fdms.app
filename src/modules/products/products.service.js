
const { pool } = require("../../config/database");

const parseSpecifications = (value) => {
    if (!value) return null;

    if (typeof value === "object") {
        return JSON.stringify(value);
    }

    // Validate JSON string
    JSON.parse(value);
    return value;
};

const getProductImages = async (productId, connection = pool) => {
    const [images] = await connection.query(
        `SELECT id, product_id, image_path, image_alt, is_primary, sort_order, created_at
         FROM product_images
         WHERE product_id = ?
         ORDER BY is_primary DESC, sort_order ASC, id ASC`,
        [productId]
    );

    return images;
};

const listProducts = async ({ search = "", status = "", limit = 50, offset = 0 }) => {
    const conditions = ["p.deleted_at IS NULL"];
    const values = [];

    if (search) {
        conditions.push(`(
            p.product_name LIKE ?
            OR p.product_code LIKE ?
            OR p.sku LIKE ?
            OR p.category_name LIKE ?
            OR p.brand LIKE ?
        )`);

        const searchValue = `%${search}%`;
        values.push(searchValue, searchValue, searchValue, searchValue, searchValue);
    }

    if (status && ["active", "inactive", "draft"].includes(status)) {
        conditions.push("p.status = ?");
        values.push(status);
    }

    const whereClause = conditions.join(" AND ");

    const [products] = await pool.query(
        `SELECT p.*,
            (
                SELECT pi.image_path
                FROM product_images pi
                WHERE pi.product_id = p.id
                ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC
                LIMIT 1
            ) AS primary_image
         FROM products p
         WHERE ${whereClause}
         ORDER BY p.created_at DESC
         LIMIT ? OFFSET ?`,
        [...values, Number(limit), Number(offset)]
    );

    const [countResult] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM products p
         WHERE ${whereClause}`,
        values
    );

    return {
        products,
        total: countResult[0].total
    };
};

const getProductById = async (productId) => {
    const [products] = await pool.query(
        `SELECT *
         FROM products
         WHERE id = ? AND deleted_at IS NULL
         LIMIT 1`,
        [productId]
    );

    if (!products.length) return null;

    const product = products[0];
    product.images = await getProductImages(productId);

    return product;
};

const createProduct = async (data, files = []) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const specifications = parseSpecifications(data.specifications);

        const [result] = await connection.query(
            `INSERT INTO products (
                category_name, category_slug, category_code,
                description, product_code, product_name, slug,
                short_description, manufacturer, brand, model_number,
                hsn_code, sku, unit, mrp, selling_price,
                discount_type, discount_value, tax_percentage,
                tax_inclusive, weight, weight_unit, specifications,
                lab_code, meta_title, meta_description,
                is_featured, is_offer, status
            ) VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )`,
            [
                data.category_name,
                data.category_slug,
                data.category_code,
                data.description || null,
                data.product_code,
                data.product_name,
                data.slug,
                data.short_description || null,
                data.manufacturer || null,
                data.brand || null,
                data.model_number || null,
                data.hsn_code || null,
                data.sku || null,
                data.unit || "piece",
                data.mrp ?? 0,
                data.selling_price ?? 0,
                data.discount_type || "none",
                data.discount_value ?? 0,
                data.tax_percentage ?? 0,
                data.tax_inclusive ?? 1,
                data.weight || null,
                data.weight_unit || null,
                specifications,
                data.lab_code || null,
                data.meta_title || null,
                data.meta_description || null,
                data.is_featured ?? 0,
                data.is_offer ?? 0,
                data.status || "active"
            ]
        );

        const productId = result.insertId;

        if (files.length) {
            const imageValues = files.map((file, index) => [
                productId,
                `uploads/products/${file.filename}`,
                null,
                index === 0 ? 1 : 0,
                index
            ]);

            await connection.query(
                `INSERT INTO product_images (
                    product_id, image_path, image_alt, is_primary, sort_order
                ) VALUES ?`,
                [imageValues]
            );
        }

        await connection.commit();

        return productId;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const updateProduct = async (productId, data, files = []) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [existing] = await connection.query(
            `SELECT id
             FROM products
             WHERE id = ? AND deleted_at IS NULL
             FOR UPDATE`,
            [productId]
        );

        if (!existing.length) {
            throw new Error("Product not found");
        }

        const specifications = parseSpecifications(data.specifications);

        await connection.query(
            `UPDATE products SET
                category_name = ?,
                category_slug = ?,
                category_code = ?,
                description = ?,
                product_code = ?,
                product_name = ?,
                slug = ?,
                short_description = ?,
                manufacturer = ?,
                brand = ?,
                model_number = ?,
                hsn_code = ?,
                sku = ?,
                unit = ?,
                mrp = ?,
                selling_price = ?,
                discount_type = ?,
                discount_value = ?,
                tax_percentage = ?,
                tax_inclusive = ?,
                weight = ?,
                weight_unit = ?,
                specifications = ?,
                lab_code = ?,
                meta_title = ?,
                meta_description = ?,
                is_featured = ?,
                is_offer = ?,
                status = ?
             WHERE id = ?`,
            [
                data.category_name,
                data.category_slug,
                data.category_code,
                data.description || null,
                data.product_code,
                data.product_name,
                data.slug,
                data.short_description || null,
                data.manufacturer || null,
                data.brand || null,
                data.model_number || null,
                data.hsn_code || null,
                data.sku || null,
                data.unit || "piece",
                data.mrp ?? 0,
                data.selling_price ?? 0,
                data.discount_type || "none",
                data.discount_value ?? 0,
                data.tax_percentage ?? 0,
                data.tax_inclusive ?? 1,
                data.weight || null,
                data.weight_unit || null,
                specifications,
                data.lab_code || null,
                data.meta_title || null,
                data.meta_description || null,
                data.is_featured ?? 0,
                data.is_offer ?? 0,
                data.status || "active",
                productId
            ]
        );

        if (files.length) {
            const [existingImages] = await connection.query(
                `SELECT COUNT(*) AS total
                 FROM product_images
                 WHERE product_id = ?`,
                [productId]
            );

            const currentCount = existingImages[0].total;

            const imageValues = files.map((file, index) => [
                productId,
                `uploads/products/${file.filename}`,
                null,
                currentCount === 0 && index === 0 ? 1 : 0,
                currentCount + index
            ]);

            await connection.query(
                `INSERT INTO product_images (
                    product_id, image_path, image_alt, is_primary, sort_order
                ) VALUES ?`,
                [imageValues]
            );
        }

        await connection.commit();

        return true;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

const deleteProduct = async (productId) => {
    const [result] = await pool.query(
        `UPDATE products
         SET deleted_at = CURRENT_TIMESTAMP,
             status = 'inactive'
         WHERE id = ? AND deleted_at IS NULL`,
        [productId]
    );

    return result.affectedRows > 0;
};

const deleteProductImage = async (productId, imageId) => {
    const [result] = await pool.query(
        `DELETE FROM product_images
         WHERE id = ? AND product_id = ?`,
        [imageId, productId]
    );

    return result.affectedRows > 0;
};

const setPrimaryImage = async (productId, imageId) => {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [image] = await connection.query(
            `SELECT id
             FROM product_images
             WHERE id = ? AND product_id = ?
             FOR UPDATE`,
            [imageId, productId]
        );

        if (!image.length) {
            throw new Error("Product image not found");
        }

        await connection.query(
            `UPDATE product_images
             SET is_primary = 0
             WHERE product_id = ?`,
            [productId]
        );

        await connection.query(
            `UPDATE product_images
             SET is_primary = 1
             WHERE id = ? AND product_id = ?`,
            [imageId, productId]
        );

        await connection.commit();

        return true;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};


const updateProductStatus = async (productId, status) => {
    if (!["active", "inactive"].includes(status)) {
        throw new Error("Invalid product status");
    }

    const [result] = await pool.query(
        `UPDATE products
         SET status = ?
         WHERE id = ?
         AND deleted_at IS NULL`,
        [status, productId]
    );

    return result.affectedRows > 0;
};


module.exports = {
    listProducts,
    getProductById,
    createProduct,
    updateProduct,
    deleteProduct,
    deleteProductImage,
    setPrimaryImage,
    updateProductStatus
};
