// coupon.service.js

// Reuse the same imports/helpers as your existing modules:
// query, rows, requiredId
const { query } = require('./coupon.db');
const { requiredId } = require('./coupon.validation');

function rows(result) { return Array.isArray(result) ? result : []; }
function couponDateStatus(coupon) {
    const now = new Date();

    if (!coupon.status) return "inactive";

    if (coupon.start_date && new Date(coupon.start_date) > now) {
        return "scheduled";
    }

    if (coupon.expiry_date && new Date(coupon.expiry_date) < now) {
        return "expired";
    }

    return "active";
}

function normalizeCouponCode(code) {
    return String(code || "").trim().toUpperCase();
}


/* =========================================================
   COUPON LIST + KPI
========================================================= */

async function getAdminCoupons(filters = {}) {

    const search = String(filters.search || "").trim();
    const status = String(filters.status || "").trim();
    const discountType = String(filters.discountType || "").trim();

    const conditions = [];
    const params = [];

    if (search) {
        conditions.push(`(
            c.coupon_code LIKE ?
        )`);

        params.push(`%${search}%`);
    }

    if (discountType && ["percentage", "flat"].includes(discountType)) {
        conditions.push("c.discount_type = ?");
        params.push(discountType);
    }

    if (status === "active") {
        conditions.push("c.status = 1");
        conditions.push("(c.start_date IS NULL OR c.start_date <= NOW())");
        conditions.push("(c.expiry_date IS NULL OR c.expiry_date >= NOW())");
    } else if (status === "inactive") {
        conditions.push("c.status = 0");
    } else if (status === "expired") {
        conditions.push("c.status = 1");
        conditions.push("c.expiry_date < NOW()");
    } else if (status === "scheduled") {
        conditions.push("c.status = 1");
        conditions.push("c.start_date > NOW()");
    }

    const where = conditions.length
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

    const couponList = rows(await query(`
        SELECT
            c.id,
            c.coupon_code,
            c.discount_type,
            c.discount_value,
            c.min_order_amount,
            c.max_discount,
            c.start_date,
            c.expiry_date,
            c.status,
            c.created_at,

            COALESCE(u.total_usage, 0) AS total_usage,
            COALESCE(u.total_discount, 0) AS total_discount,
            COALESCE(u.total_orders, 0) AS total_orders

        FROM coupons c

        LEFT JOIN (
            SELECT
                coupon_id,
                COUNT(*) AS total_usage,
                SUM(coupon_discount) AS total_discount,
                COUNT(DISTINCT id) AS total_orders
            FROM orders
            WHERE coupon_id IS NOT NULL
              AND coupon_discount > 0
            GROUP BY coupon_id
        ) u
            ON u.coupon_id = c.id

        ${where}

        ORDER BY c.created_at DESC, c.id DESC
    `, params));

    const allCoupons = rows(await query(`
        SELECT
            COUNT(*) AS total_coupons,

            SUM(
                CASE
                    WHEN status = 1
                     AND (start_date IS NULL OR start_date <= NOW())
                     AND (expiry_date IS NULL OR expiry_date >= NOW())
                    THEN 1 ELSE 0
                END
            ) AS active_coupons,

            SUM(
                CASE
                    WHEN status = 0
                    THEN 1 ELSE 0
                END
            ) AS inactive_coupons,

            SUM(
                CASE
                    WHEN status = 1
                     AND expiry_date IS NOT NULL
                     AND expiry_date < NOW()
                    THEN 1 ELSE 0
                END
            ) AS expired_coupons

        FROM coupons
    `));

    const usageSummary = rows(await query(`
        SELECT
            COUNT(*) AS total_coupon_orders,
            COALESCE(SUM(coupon_discount), 0) AS total_discount_given

        FROM orders

        WHERE coupon_id IS NOT NULL
          AND coupon_discount > 0
    `));

    return {
        kpis: {
            totalCoupons: Number(allCoupons[0]?.total_coupons || 0),
            activeCoupons: Number(allCoupons[0]?.active_coupons || 0),
            inactiveCoupons: Number(allCoupons[0]?.inactive_coupons || 0),
            expiredCoupons: Number(allCoupons[0]?.expired_coupons || 0),
            totalUsage: Number(usageSummary[0]?.total_coupon_orders || 0),
            totalDiscount: Number(usageSummary[0]?.total_discount_given || 0)
        },

        coupons: couponList.map(c => ({
            ...c,
            status_label: couponDateStatus(c)
        }))
    };
}


/* =========================================================
   GET SINGLE COUPON
========================================================= */

async function getAdminCouponById(couponId) {

    const id = requiredId(couponId, "couponId");

    const result = rows(await query(`
        SELECT
            c.id,
            c.coupon_code,
            c.discount_type,
            c.discount_value,
            c.min_order_amount,
            c.max_discount,
            c.start_date,
            c.expiry_date,
            c.status,
            c.created_at,

            COALESCE(u.total_usage, 0) AS total_usage,
            COALESCE(u.total_discount, 0) AS total_discount

        FROM coupons c

        LEFT JOIN (
            SELECT
                coupon_id,
                COUNT(*) AS total_usage,
                SUM(coupon_discount) AS total_discount

            FROM orders
            WHERE coupon_id IS NOT NULL
              AND coupon_discount > 0
            GROUP BY coupon_id
        ) u
            ON u.coupon_id = c.id

        WHERE c.id = ?
        LIMIT 1
    `, [id]));

    if (!result.length) {
        throw new Error("Coupon not found");
    }

    return {
        ...result[0],
        status_label: couponDateStatus(result[0])
    };
}


/* =========================================================
   CREATE COUPON
========================================================= */

async function createAdminCoupon(data = {}) {

    const couponCode = normalizeCouponCode(data.coupon_code);

    if (!couponCode) {
        throw new Error("Coupon code is required");
    }

    if (!["percentage", "flat"].includes(data.discount_type)) {
        throw new Error("Invalid discount type");
    }

    const discountValue = Number(data.discount_value);
    const minOrderAmount = Number(data.min_order_amount || 0);
    const maxDiscount =
        data.max_discount === "" || data.max_discount == null
            ? null
            : Number(data.max_discount);

    if (!Number.isFinite(discountValue) || discountValue <= 0) {
        throw new Error("Discount value must be greater than zero");
    }

    if (data.discount_type === "percentage" && discountValue > 100) {
        throw new Error("Percentage discount cannot exceed 100");
    }

    if (!Number.isFinite(minOrderAmount) || minOrderAmount < 0) {
        throw new Error("Minimum order amount cannot be negative");
    }

    if (maxDiscount !== null && (!Number.isFinite(maxDiscount) || maxDiscount <= 0)) {
        throw new Error("Maximum discount must be greater than zero");
    }

    if (data.discount_type === "flat" && maxDiscount !== null) {
        throw new Error("Maximum discount is applicable only for percentage coupons");
    }

    const startDate = data.start_date || null;
    const expiryDate = data.expiry_date || null;

    if (startDate && expiryDate && new Date(startDate) > new Date(expiryDate)) {
        throw new Error("Expiry date must be after start date");
    }

    const duplicate = rows(await query(`
        SELECT id
        FROM coupons
        WHERE coupon_code = ?
        LIMIT 1
    `, [couponCode]));

    if (duplicate.length) {
        throw new Error("Coupon code already exists");
    }

    const result = await query(`
        INSERT INTO coupons (
            coupon_code,
            discount_type,
            discount_value,
            min_order_amount,
            max_discount,
            start_date,
            expiry_date,
            status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [
        couponCode,
        data.discount_type,
        discountValue,
        minOrderAmount,
        maxDiscount,
        startDate,
        expiryDate,
        data.status === false || Number(data.status) === 0 ? 0 : 1
    ]);

    return {
        id: result.insertId,
        coupon_code: couponCode,
        message: "Coupon created successfully"
    };
}


/* =========================================================
   UPDATE COUPON
========================================================= */

async function updateAdminCoupon(couponId, data = {}) {

    const id = requiredId(couponId, "couponId");

    const existing = rows(await query(`
        SELECT id
        FROM coupons
        WHERE id = ?
        LIMIT 1
    `, [id]));

    if (!existing.length) {
        throw new Error("Coupon not found");
    }

    const couponCode = normalizeCouponCode(data.coupon_code);

    if (!couponCode) {
        throw new Error("Coupon code is required");
    }

    if (!["percentage", "flat"].includes(data.discount_type)) {
        throw new Error("Invalid discount type");
    }

    const discountValue = Number(data.discount_value);
    const minOrderAmount = Number(data.min_order_amount || 0);

    const maxDiscount =
        data.max_discount === "" || data.max_discount == null
            ? null
            : Number(data.max_discount);

    if (!Number.isFinite(discountValue) || discountValue <= 0) {
        throw new Error("Discount value must be greater than zero");
    }

    if (data.discount_type === "percentage" && discountValue > 100) {
        throw new Error("Percentage discount cannot exceed 100");
    }

    if (!Number.isFinite(minOrderAmount) || minOrderAmount < 0) {
        throw new Error("Minimum order amount cannot be negative");
    }

    if (maxDiscount !== null && (!Number.isFinite(maxDiscount) || maxDiscount <= 0)) {
        throw new Error("Maximum discount must be greater than zero");
    }

    if (data.discount_type === "flat" && maxDiscount !== null) {
        throw new Error("Maximum discount is applicable only for percentage coupons");
    }

    const startDate = data.start_date || null;
    const expiryDate = data.expiry_date || null;

    if (startDate && expiryDate && new Date(startDate) > new Date(expiryDate)) {
        throw new Error("Expiry date must be after start date");
    }

    const duplicate = rows(await query(`
        SELECT id
        FROM coupons
        WHERE coupon_code = ?
          AND id <> ?
        LIMIT 1
    `, [couponCode, id]));

    if (duplicate.length) {
        throw new Error("Coupon code already exists");
    }

    await query(`
        UPDATE coupons
        SET
            coupon_code = ?,
            discount_type = ?,
            discount_value = ?,
            min_order_amount = ?,
            max_discount = ?,
            start_date = ?,
            expiry_date = ?,
            status = ?
        WHERE id = ?
    `, [
        couponCode,
        data.discount_type,
        discountValue,
        minOrderAmount,
        maxDiscount,
        startDate,
        expiryDate,
        data.status === false || Number(data.status) === 0 ? 0 : 1,
        id
    ]);

    return {
        id,
        message: "Coupon updated successfully"
    };
}


/* =========================================================
   ENABLE / DISABLE
========================================================= */

async function toggleAdminCouponStatus(couponId, status) {

    const id = requiredId(couponId, "couponId");

    const newStatus = Number(status);

    if (![0, 1].includes(newStatus)) {
        throw new Error("Status must be 0 or 1");
    }

    const existing = rows(await query(`
        SELECT id
        FROM coupons
        WHERE id = ?
        LIMIT 1
    `, [id]));

    if (!existing.length) {
        throw new Error("Coupon not found");
    }

    await query(`
        UPDATE coupons
        SET status = ?
        WHERE id = ?
    `, [newStatus, id]);

    return {
        id,
        status: newStatus,
        message: newStatus === 1
            ? "Coupon enabled successfully"
            : "Coupon disabled successfully"
    };
}


/* =========================================================
   DELETE COUPON
========================================================= */

async function deleteAdminCoupon(couponId) {

    const id = requiredId(couponId, "couponId");

    const existing = rows(await query(`
        SELECT id, coupon_code
        FROM coupons
        WHERE id = ?
        LIMIT 1
    `, [id]));

    if (!existing.length) {
        throw new Error("Coupon not found");
    }

    const usage = rows(await query(`
        SELECT COUNT(*) AS total_usage
        FROM orders
        WHERE coupon_id = ?
           OR coupon_code = ?
    `, [id, existing[0].coupon_code]));

    if (Number(usage[0]?.total_usage || 0) > 0) {
        throw new Error(
            "This coupon has order history and cannot be deleted. Disable it instead."
        );
    }

    await query(`
        UPDATE coupons
        SET status = 0
        WHERE id = ?
    `, [id]);

    return {
        id,
        message: "Coupon Deactivated successfully"
    };
}


/* =========================================================
   COUPON USAGE HISTORY + KPI + FILTERS
========================================================= */

async function getAdminCouponHistory(couponId, filters = {}) {

    const id = requiredId(couponId, "couponId");

    const coupon = rows(await query(`
        SELECT
            id,
            coupon_code,
            discount_type,
            discount_value
        FROM coupons
        WHERE id = ?
        LIMIT 1
    `, [id]));

    if (!coupon.length) {
        throw new Error("Coupon not found");
    }

    const search = String(filters.search || "").trim();
    const orderStatus = String(filters.orderStatus || "").trim();
    const paymentStatus = String(filters.paymentStatus || "").trim();
    const dateFrom = String(filters.dateFrom || "").trim();
    const dateTo = String(filters.dateTo || "").trim();

    const conditions = [
        "(o.coupon_id = ? OR o.coupon_code = ?)"
    ];

    const params = [id, coupon[0].coupon_code];

    if (search) {
        conditions.push(`(
            o.order_number LIKE ?
            OR o.first_name LIKE ?
            OR o.last_name LIKE ?
            OR o.contact_mobile LIKE ?
        )`);

        const term = `%${search}%`;

        params.push(term, term, term, term);
    }

    if (orderStatus) {
        conditions.push("o.order_status = ?");
        params.push(orderStatus);
    }

    if (paymentStatus) {
        conditions.push("o.payment_status = ?");
        params.push(paymentStatus);
    }

    if (dateFrom) {
        conditions.push("o.order_date >= ?");
        params.push(`${dateFrom} 00:00:00`);
    }

    if (dateTo) {
        conditions.push("o.order_date <= ?");
        params.push(`${dateTo} 23:59:59`);
    }

    const where = `WHERE ${conditions.join(" AND ")}`;

    const history = rows(await query(`
        SELECT
            o.id AS order_id,
            o.order_number,

            o.customer_id,
            o.first_name,
            o.last_name,
            o.contact_name,
            o.contact_mobile,

            o.order_status,
            o.payment_status,
            o.payment_method,

            o.subtotal,
            o.discount_amount,
            o.coupon_discount,
            o.grand_total,

            o.coupon_id,
            o.coupon_code,

            o.order_date,
            o.delivery_date,

            CONCAT(
                COALESCE(o.first_name, ''),
                ' ',
                COALESCE(o.last_name, '')
            ) AS customer_name

        FROM orders o

        ${where}

        ORDER BY o.order_date DESC, o.id DESC
    `, params));

    const summary = rows(await query(`
        SELECT
            COUNT(*) AS total_usage,
            COALESCE(SUM(o.coupon_discount), 0) AS total_discount,
            COALESCE(SUM(o.grand_total), 0) AS total_order_value,

            SUM(
                CASE
                    WHEN o.order_status = 'cancelled'
                    THEN 1 ELSE 0
                END
            ) AS cancelled_orders,

            SUM(
                CASE
                    WHEN o.order_status = 'delivered'
                    THEN 1 ELSE 0
                END
            ) AS delivered_orders

        FROM orders o

        WHERE (o.coupon_id = ? OR o.coupon_code = ?)
          AND o.coupon_discount > 0
    `, [id, coupon[0].coupon_code]));

    return {
        coupon: coupon[0],

        kpis: {
            totalUsage: Number(summary[0]?.total_usage || 0),
            totalDiscount: Number(summary[0]?.total_discount || 0),
            totalOrderValue: Number(summary[0]?.total_order_value || 0),
            cancelledOrders: Number(summary[0]?.cancelled_orders || 0),
            deliveredOrders: Number(summary[0]?.delivered_orders || 0)
        },

        history
    };
}



/* =========================================================
   PUBLIC COUPON VALIDATION
========================================================= */

async function validateCoupon(data = {}) {

    const couponCode = normalizeCouponCode(data.coupon_code);

    const orderAmount = Number(data.order_amount);

    if (!couponCode) {
        throw new Error("Please enter coupon code");
    }

    if (!Number.isFinite(orderAmount) || orderAmount <= 0) {
        throw new Error("Invalid order amount");
    }

    const result = rows(await query(`
        SELECT
            id,
            coupon_code,
            discount_type,
            discount_value,
            min_order_amount,
            max_discount,
            start_date,
            expiry_date,
            status

        FROM coupons

        WHERE coupon_code = ?

        LIMIT 1
    `, [couponCode]));

    if (!result.length) {
        throw new Error("Invalid coupon code");
    }

    const coupon = result[0];

    if (Number(coupon.status) !== 1) {
        throw new Error("This coupon is currently inactive");
    }

    const now = new Date();

    if (coupon.start_date && new Date(coupon.start_date) > now) {
        throw new Error("This coupon is not active yet");
    }

    if (coupon.expiry_date && new Date(coupon.expiry_date) < now) {
        throw new Error("This coupon has expired");
    }

    if (orderAmount < Number(coupon.min_order_amount || 0)) {
        throw new Error(
            `Minimum order amount is ₹${coupon.min_order_amount}`
        );
    }

    let discountAmount = 0;

    if (coupon.discount_type === "percentage") {

        discountAmount =
            orderAmount * Number(coupon.discount_value) / 100;

        if (coupon.max_discount !== null) {
            discountAmount = Math.min(
                discountAmount,
                Number(coupon.max_discount)
            );
        }

    } else if (coupon.discount_type === "flat") {

        discountAmount = Number(coupon.discount_value);

    }

    discountAmount = Math.min(
        discountAmount,
        orderAmount
    );

    discountAmount = Number(discountAmount.toFixed(2));

    return {
        valid: true,

        coupon_id: coupon.id,
        coupon_code: coupon.coupon_code,

        discount_type: coupon.discount_type,
        discount_value: Number(coupon.discount_value),

        order_amount: orderAmount,
        discount_amount: discountAmount,

        payable_amount: Number(
            (orderAmount - discountAmount).toFixed(2)
        ),

        message: "Coupon applied successfully"
    };
}

module.exports = {
    getAdminCoupons,
    getAdminCouponById,
    createAdminCoupon,
    updateAdminCoupon,
    toggleAdminCouponStatus,
    deleteAdminCoupon,
    getAdminCouponHistory,
    validateCoupon
};