const { pool } = require("../../config/database");

const listPublicProducts = async ({
    search = "",
    category = "",
    featured = "",
    offer = "",
    limit = 50,
    offset = 0
} = {}) => {
    limit = Math.min(Math.max(Number(limit) || 50, 1), 100);
    offset = Math.max(Number(offset) || 0, 0);

    const conditions = [
        "p.deleted_at IS NULL",
        "p.status = 'active'"
    ];

    const values = [];

    // Search
    if (search) {
        conditions.push(`(
            p.product_name LIKE ?
            OR p.product_code LIKE ?
            OR p.sku LIKE ?
            OR p.category_name LIKE ?
            OR p.brand LIKE ?
        )`);

        const searchValue = `%${search}%`;

        values.push(
            searchValue,
            searchValue,
            searchValue,
            searchValue,
            searchValue
        );
    }

    // Category filter
    if (category) {
        conditions.push("(p.category_slug = ? OR p.category_name = ?)");
        values.push(category, category);
    }

    // Featured filter
    if (featured !== "") {
        conditions.push("p.is_featured = ?");
        values.push(Number(featured) ? 1 : 0);
    }

    // Offer filter
    if (offer !== "") {
        conditions.push("p.is_offer = ?");
        values.push(Number(offer) ? 1 : 0);
    }

    const whereClause = conditions.join(" AND ");

    // Get products
    const [products] = await pool.query(
        `SELECT p.*
         FROM products p
         WHERE ${whereClause}
         ORDER BY p.is_featured DESC, p.created_at DESC
         LIMIT ? OFFSET ?`,
        [...values, limit, offset]
    );

    // Get total count
    const [countResult] = await pool.query(
        `SELECT COUNT(*) AS total
         FROM products p
         WHERE ${whereClause}`,
        values
    );

    // Get images for all products
    if (products.length) {
        const productIds = products.map(product => product.id);

        const [images] = await pool.query(
            `SELECT
                id,
                product_id,
                image_path,
                image_alt,
                is_primary,
                sort_order,
                created_at
             FROM product_images
             WHERE product_id IN (?)
             ORDER BY is_primary DESC, sort_order ASC, id ASC`,
            [productIds]
        );

        // Group images by product
        const imageMap = {};

        for (const image of images) {
            if (!imageMap[image.product_id]) {
                imageMap[image.product_id] = [];
            }

            imageMap[image.product_id].push(image);
        }

        // Attach image arrays
        products.forEach(product => {
            product.images = imageMap[product.id] || [];

            product.primary_image =
                product.images.find(image => Number(image.is_primary) === 1)
                    ?.image_path ||
                product.images[0]?.image_path ||
                null;
        });
    }

    return {
        products,
        total: countResult[0].total,
        limit,
        offset
    };
};


// Get single public product
const getPublicProductById = async (productId) => {
    const [products] = await pool.query(
        `SELECT *
         FROM products
         WHERE id = ?
           AND status = 'active'
           AND deleted_at IS NULL
         LIMIT 1`,
        [productId]
    );

    if (!products.length) {
        return null;
    }

    const product = products[0];

    const [images] = await pool.query(
        `SELECT
            id,
            product_id,
            image_path,
            image_alt,
            is_primary,
            sort_order,
            created_at
         FROM product_images
         WHERE product_id = ?
         ORDER BY is_primary DESC, sort_order ASC, id ASC`,
        [productId]
    );

    product.images = images;

    product.primary_image =
        images.find(image => Number(image.is_primary) === 1)?.image_path ||
        images[0]?.image_path ||
        null;

    return product;
};


module.exports = {
    listPublicProducts,
    getPublicProductById
};