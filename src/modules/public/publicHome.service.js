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

async function getPublicHomeData() {
    try {
        const [
            [settingsRows],
            [storeRows],
            [pincodeRows]
        ] = await Promise.all([
            pool.query(`
                SELECT
                    orders_enabled,
                    standard_delivery_charge,
                    free_delivery_enabled,
                    free_delivery_minimum,
                    cod_charge_enabled,
                    cod_charge,
                    minimum_order_amount,
                    maximum_order_amount,
                    allow_cod,
                    allow_online_payment
                FROM site_settings
                ORDER BY id ASC
                LIMIT 1
            `),

            pool.query(`
                SELECT
                    id,
                    store_name,
                    store_code,
                    contact_phone,
                    contact_email,
                    address_line1,
                    address_line2,
                    landmark,
                    city,
                    state,
                    pincode,
                    country,
                    latitude,
                    longitude,
                    is_default,
                    opening_time,
                    closing_time,
                    notes
                FROM site_stores
                WHERE is_active = 1
                ORDER BY is_default DESC, store_name ASC
            `),

            pool.query(`
                SELECT
                    id,
                    pincode,
                    area_name,
                    city,
                    state,
                    country,
                    delivery_available,
                    estimated_delivery_days,
                    delivery_note
                FROM serviceable_pincodes
                WHERE delivery_available = 1
                ORDER BY city ASC, pincode ASC
            `)
        ]);
        const oProducts = await listPublicProducts({ limit: 10, offset: 0 });

        const response = {
            settings: settingsRows[0] || null,
            stores: storeRows || [],
            pincodes: pincodeRows || [],
            products: oProducts?.products || []
        };

        // console.log(
        //     "PUBLIC HOME DATA:",
        //     JSON.stringify(response, null, 2)
        // );

        return response;

    } catch (error) {
        console.error("getPublicHomeData Error:", error);
        throw error;
    }
}

module.exports = {
    getPublicHomeData
};