const { pool } = require("../../config/database");
const crypto = require("crypto");

const DELIVERY_CHARGE = 0;
let FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3000";
// COMMON ERROR
const throwError = (message, statusCode = 400) => {
    throw { message, statusCode };
};

// GENERATE ORDER NUMBER
const generateOrderNumber = () => {
    // return `ORD${Date.now()}${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    return `ORD${Date.now().toString().slice(-5)}${crypto.randomBytes(1).toString("hex").toUpperCase()}`;
};




// Payment Start 
const Razorpay = require("razorpay");

const getRazorpay = () => {
    if (
        !process.env.RAZORPAY_KEY_ID ||
        !process.env.RAZORPAY_KEY_SECRET
    ) {
        throwError("Razorpay API credentials are not configured", 500);
    }

    return new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET
    });
};

const verifyRazorpayPayment = async (payload,customerId) => {

    const {
        order_id,
        transaction_id,
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature
    } = payload;

    if (
        !order_id ||
        !transaction_id ||
        !razorpay_order_id ||
        !razorpay_payment_id ||
        !razorpay_signature
    ) {
        throwError("All Razorpay payment details are required");
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;

    if (!secret) {
        throwError("Razorpay secret is not configured", 500);
    }

    // STEP 1: VERIFY RAZORPAY SIGNATURE
    if (!customerId) {
    throwError("Customer ID is required", 401);
}


    const expectedSignature = crypto
        .createHmac("sha256", secret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");

    const providedBuffer = Buffer.from(razorpay_signature, "hex");
    const expectedBuffer = Buffer.from(expectedSignature, "hex");

    if (
        providedBuffer.length !== expectedBuffer.length ||
        !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
    ) {
        throwError("Invalid Razorpay payment signature", 401);
    }

    // STEP 2: FETCH PAYMENT FROM RAZORPAY

    const razorpay = getRazorpay();

    const gatewayPayment = await razorpay.payments.fetch(
        razorpay_payment_id
    );

    if (
        gatewayPayment.order_id !== razorpay_order_id
    ) {
        throwError("Razorpay payment order mismatch", 400);
    }

    const connection = await pool.getConnection();

    try {

        await connection.beginTransaction();

        // STEP 3: LOCK PAYMENT TRANSACTION

        const [transactions] = await connection.execute(
    `SELECT *
     FROM payment_transactions
     WHERE id = ?
       AND order_id = ?
     FOR UPDATE`,
    [transaction_id, order_id]
);

if (!transactions.length) {
    throwError("Payment transaction not found", 404);
}

const transaction = transactions[0];

        if (transaction.gateway_order_id !== razorpay_order_id) {
            throwError("Razorpay order ID does not match", 400);
        }

        // IDEMPOTENCY CHECK

        if (transaction.transaction_status === "success") {

            if (
                transaction.gateway_payment_id === razorpay_payment_id
            ) {
                await connection.commit();

                return {
                    order_id,
                    transaction_id,
                    payment_status: "paid",
                    message: "Payment already verified"
                };
            }

            throwError("This transaction has already been completed");
        }

        if (transaction.transaction_status !== "initiated") {
            throwError("This payment transaction cannot be completed");
        }

        // STEP 4: VERIFY PAYMENT AMOUNT AND STATUS

        const expectedAmount = Math.round(
            Number(transaction.amount) * 100
        );

        if (
            Number(gatewayPayment.amount) !== expectedAmount ||
            gatewayPayment.currency !== "INR"
        ) {
            throwError("Razorpay payment amount mismatch");
        }

        if (gatewayPayment.status !== "captured") {
            throwError(
                "Payment is not captured yet. Please try again later."
            );
        }

        // STEP 5: LOCK ORDER

        const [orders] = await connection.execute(
    `SELECT *
     FROM orders
     WHERE id = ?
       AND customer_id = ?
     FOR UPDATE`,
    [order_id, customerId]
);

if (!orders.length) {
    throwError("Order not found or access denied", 404);
}
 
        const order = orders[0];

        if (order.payment_status === "paid") {
            throwError("Order is already paid");
        }

        if (order.order_status !== "payment_pending") {
            throwError("Order is not awaiting online payment");
        }

        // STEP 6: UPDATE PAYMENT TRANSACTION

        await connection.execute(
            `UPDATE payment_transactions
             SET gateway_payment_id = ?,
                 gateway_signature = ?,
                 gateway_response = ?,
                 transaction_status = 'success',
                 completed_at = NOW()
             WHERE id = ?`,
            [
                razorpay_payment_id,
                razorpay_signature,
                JSON.stringify(gatewayPayment),
                transaction_id
            ]
        );

        // STEP 7: UPDATE ORDER

        await connection.execute(
            `UPDATE orders
             SET order_status = 'order_placed',
                 payment_status = 'paid',
                 paid_amount = grand_total,
                 payment_received_amount = grand_total,
                 payment_due_amount = 0,
                 cod_amount = 0,
                 payment_completed_at = NOW(),
                 payment_reference = ?,
                 payment_collection_status = 'not_applicable'
             WHERE id = ?`,
            [razorpay_payment_id, order_id]
        );

        // STEP 8: INSERT ORDER HISTORY

        await connection.execute(
            `INSERT INTO order_status_history (
                order_id,
                old_status,
                new_status,
                changed_by_role,
                reason
             ) VALUES (?, ?, 'order_placed', 'system', ?)`,
            [
                order_id,
                order.order_status,
                "Razorpay payment successfully verified"
            ]
        );

        await connection.commit();

        return {
            order_id,
            transaction_id,
            razorpay_payment_id,
            order_status: "order_placed",
            payment_status: "paid",
            paid_amount: Number(transaction.amount)
        };

    } catch (error) {

        await connection.rollback();
        throw error;

    } finally {

        connection.release();
    }
};

// Payment End
























// VALIDATE ADDRESS
const validateAddress = (address) => {
    if (!address.contact_mobile || !address.address_line1) {
        throwError("Contact mobile and address line 1 are required");
    }

    const nullable = value =>
        value === undefined || value === "" ? null : value;

    return {
        address_type: nullable(address.address_type),
        first_name: nullable(address.first_name),
        last_name: nullable(address.last_name),
        contact_name: nullable(address.contact_name),
        contact_mobile: address.contact_mobile,
        alternative_mobile: nullable(address.alternative_mobile),
        address_line1: address.address_line1,
        address_line2: nullable(address.address_line2),
        landmark: nullable(address.landmark),
        city: nullable(address.city),
        state: nullable(address.state),
        country: nullable(address.country),
        pincode: nullable(address.pincode),
        latitude: nullable(address.latitude),
        longitude: nullable(address.longitude),
        map_location_url: nullable(address.map_location_url),
        location_accuracy_meters: nullable(address.location_accuracy_meters),
        location_captured_at: address.location_captured_at
            ? new Date(address.location_captured_at)
            : null,
        location_source: nullable(address.location_source),
        delivery_instructions: nullable(address.delivery_instructions)
    };
};

// =====================================================
// PLACE ORDER
// =====================================================
// =====================================================
// PLACE ORDER - SITE SETTINGS INTEGRATED
// =====================================================

const placeOrder = async (payload) => {

    const {
        user_id,
        items,
        address,
        payment_type,
        coupon_code
    } = payload;

    // =========================================
    // 1. BASIC VALIDATION
    // =========================================

    if (!Number.isSafeInteger(Number(user_id)) || Number(user_id) <= 0) {
        throwError("Valid user ID is required");
    }

    if (!Array.isArray(items) || !items.length) {
        throwError("Cart items are required");
    }

    if (!["cod", "online"].includes(payment_type)) {
        throwError("Payment type must be cod or online");
    }

    if (!address || typeof address !== "object") {
        throwError("Delivery address is required");
    }

    const customerId = Number(user_id);
    const deliveryAddress = validateAddress(address);

    // =========================================
    // 2. VALIDATE AND COMBINE CART ITEMS
    // =========================================

    const productMap = new Map();

    for (const item of items) {

        const productId = Number(item.product_id);
        const qty = Number(item.qty);

        if (
            !Number.isSafeInteger(productId) ||
            productId <= 0 ||
            !Number.isSafeInteger(qty) ||
            qty <= 0
        ) {
            throwError("Invalid product ID or quantity");
        }

        productMap.set(
            productId,
            (productMap.get(productId) || 0) + qty
        );

        if (productMap.get(productId) > 10000) {
            throwError("Maximum product quantity exceeded");
        }
    }

    const productIds = [...productMap.keys()];

    const connection = await pool.getConnection();

    try {

        await connection.beginTransaction();

        // =========================================
        // 2.1 User Details
        // =========================================

        const [OrderedUserDetailRows] = await connection.execute(
            `SELECT *
            FROM users
            WHERE id = ?
            AND status = 'active'`,
            [customerId]
        );

        if (!OrderedUserDetailRows.length) {
            throwError("User Details not found.", 404);
        }

        const OrderedUserDetail = OrderedUserDetailRows[0];
        // =========================================
        // 3. FETCH SITE SETTINGS
        // =========================================

        const [settingsRows] = await connection.execute(
            `SELECT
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
             ORDER BY id DESC
             LIMIT 1
             FOR UPDATE`
        );

        if (!settingsRows.length) {
            throwError("Site settings are not configured", 500);
        }

        const settings = settingsRows[0];

        // =========================================
        // 4. VALIDATE ORDER SETTINGS
        // =========================================

        if (!Number(settings.orders_enabled)) {
            throwError("Online ordering is currently disabled");
        }

        if (
            payment_type === "cod" &&
            !Number(settings.allow_cod)
        ) {
            throwError("Cash on Delivery is currently unavailable");
        }

        if (
            payment_type === "online" &&
            !Number(settings.allow_online_payment)
        ) {
            throwError("Online payment is currently unavailable");
        }

        // =========================================
// 4A. VALIDATE DELIVERY PINCODE
// =========================================

const deliveryPincode = String(
    deliveryAddress.pincode || ""
).trim();

if (!/^[0-9]{6}$/.test(deliveryPincode)) {
    throwError("Valid 6-digit delivery pincode is required");
}

const [pincodeRows] = await connection.execute(
    `SELECT
        pincode,
        area_name,
        city,
        state,
        country,
        delivery_available,
        estimated_delivery_days,
        delivery_note
     FROM serviceable_pincodes
     WHERE pincode = ?
     LIMIT 1
     FOR UPDATE`,
    [deliveryPincode]
);

if (!pincodeRows.length) {
    throwError(
        "Sorry! We currently do not deliver to this pincode."
    );
}

const pincodeDetails = pincodeRows[0];

if (Number(pincodeDetails.delivery_available) !== 1) {
    throwError(
        pincodeDetails.delivery_note ||
        "Delivery is currently unavailable at this location."
    );
}

// =========================================
// CALCULATE EXPECTED DELIVERY DATE
// =========================================

const estimatedDeliveryDays = Number(
    pincodeDetails.estimated_delivery_days
);

if (
    !Number.isSafeInteger(estimatedDeliveryDays) ||
    estimatedDeliveryDays < 0
) {
    throwError("Invalid delivery estimation configuration", 500);
}

const expectedDeliveryDate = new Date();

expectedDeliveryDate.setHours(0, 0, 0, 0);

expectedDeliveryDate.setDate(
    expectedDeliveryDate.getDate() + estimatedDeliveryDays
);

const expectedDeliveryDateSQL =String(expectedDeliveryDate.getDate()).padStart(2, "0") 
    + "-" +
    String(expectedDeliveryDate.getMonth() + 1).padStart(2, "0") + "-" +
    expectedDeliveryDate.getFullYear() +
    " 00:00:00";



        // =========================================
        // 5. FETCH AND LOCK PRODUCTS
        // =========================================

        const placeholders = productIds.map(() => "?").join(",");

        const [products] = await connection.execute(
            `SELECT
                id,
                product_name,
                selling_price
             FROM products
             WHERE id IN (${placeholders})
               AND status = 1
             FOR UPDATE`,
            productIds
        );

        if (products.length !== productIds.length) {
            throwError("One or more products are unavailable");
        }

        // =========================================
        // 6. CALCULATE SUBTOTAL
        // =========================================

        let subtotal = 0;

        const orderItems = products.map(product => {

            const qty = productMap.get(Number(product.id));
            const price = Number(product.selling_price);

            if (!Number.isFinite(price) || price < 0) {
                throwError("Invalid product price");
            }

            const lineTotal = Number(
                (price * qty).toFixed(2)
            );

            subtotal += lineTotal;

            return {
                product_id: product.id,
                product_code: null,
                product_name: product.product_name,
                product_image: null,
                unit_price: price,
                quantity: qty,
                discount_amount: 0,
                tax_percentage: 0,
                tax_amount: 0,
                line_total: lineTotal
            };
        });

        subtotal = Number(subtotal.toFixed(2));

        // =========================================
        // 7. MINIMUM / MAXIMUM ORDER VALIDATION
        // =========================================

        const minimumOrderAmount = Number(
            settings.minimum_order_amount || 0
        );

        const maximumOrderAmount = Number(
            settings.maximum_order_amount || 0
        );

        // Minimum is checked against product subtotal
        // before coupon discounts.

        if (
            minimumOrderAmount > 0 &&
            subtotal < minimumOrderAmount
        ) {
            throwError(
                `Minimum order amount is ₹${minimumOrderAmount.toFixed(2)}`
            );
        }

        // Maximum is checked against product subtotal
        // before coupon discounts.

        if (
            maximumOrderAmount > 0 &&
            subtotal > maximumOrderAmount
        ) {
            throwError(
                `Maximum order amount is ₹${maximumOrderAmount.toFixed(2)}`
            );
        }

        // =========================================
        // 8. DELIVERY CHARGE CALCULATION
        // =========================================

        const standardDeliveryCharge = Number(
            settings.standard_delivery_charge || 0
        );

        const freeDeliveryEnabled = Number(
            settings.free_delivery_enabled
        ) === 1;

        const freeDeliveryMinimum = Number(
            settings.free_delivery_minimum || 0
        );

        let deliveryCharge = standardDeliveryCharge;

        let freeDeliveryApplied = false;

        if (
            freeDeliveryEnabled &&
            subtotal >= freeDeliveryMinimum
        ) {
            deliveryCharge = 0;
            freeDeliveryApplied = true;
        }

        deliveryCharge = Number(
            deliveryCharge.toFixed(2)
        );

        // =========================================
        // 9. COD CHARGE CALCULATION
        // =========================================

        let codCharge = 0;

        if (
            payment_type === "cod" &&
            Number(settings.cod_charge_enabled) === 1
        ) {
            codCharge = Number(
                settings.cod_charge || 0
            );
        }

        codCharge = Number(
            codCharge.toFixed(2)
        );

        // =========================================
        // 10. COUPON VALIDATION
        // =========================================

        let discount = 0;
        let couponId = null;
        let appliedCoupon = null;

        const couponCode = String(
            coupon_code || ""
        ).trim().toUpperCase();

        if (couponCode) {

            const [coupons] = await connection.execute(
                `SELECT
                    id,
                    coupon_code,
                    discount_type,
                    discount_value,
                    min_order_amount,
                    max_discount,
                    start_date,
                    expiry_date
                 FROM coupons
                 WHERE UPPER(coupon_code) = ?
                   AND status = 1
                 LIMIT 1
                 FOR UPDATE`,
                [couponCode]
            );

            if (!coupons.length) {
                throwError("Invalid or inactive coupon code");
            }

            const coupon = coupons[0];
            const now = new Date();

            if (
                coupon.start_date &&
                now < new Date(coupon.start_date)
            ) {
                throwError("Coupon is not active yet");
            }

            if (
                coupon.expiry_date &&
                now > new Date(coupon.expiry_date)
            ) {
                throwError("Coupon has expired");
            }

            if (
                subtotal <
                Number(coupon.min_order_amount || 0)
            ) {
                throwError("Minimum order amount for coupon not reached");
            }

            const value = Number(coupon.discount_value);

            if (coupon.discount_type === "percentage") {

                discount = subtotal * value / 100;

            } else if (coupon.discount_type === "flat") {

                discount = value;

            } else {

                throwError("Invalid coupon configuration");
            }

            if (coupon.max_discount !== null) {
                discount = Math.min(
                    discount,
                    Number(coupon.max_discount)
                );
            }

            // Coupon discount applies only to product subtotal.

            discount = Math.min(discount, subtotal);

            discount = Number(
                discount.toFixed(2)
            );

            couponId = coupon.id;
            appliedCoupon = coupon.coupon_code;
        }

        // =========================================
        // 11. CALCULATE FINAL AMOUNT
        // =========================================

        const grandTotal = Number(
            Math.max(
                0,
                subtotal +
                deliveryCharge +
                codCharge -
                discount
            ).toFixed(2)
        );

        // =========================================
        // 12. ORDER / PAYMENT STATUS
        // =========================================

        const initialOrderStatus =
            payment_type === "cod"
                ? "order_placed"
                : "payment_pending";

        const initialPaymentStatus =
            payment_type === "cod"
                ? "pending"
                : "initiated";

        const collectionStatus =
            payment_type === "cod"
                ? "pending_collection"
                : "not_applicable";

        const orderNumber = generateOrderNumber();

        // =========================================
        // 13. INSERT ORDER
        // =========================================

        const [orderResult] = await connection.execute(
            `INSERT INTO orders (
                order_number,
                customer_id,
                address_snapshot,
                expected_delivery_date,
                address_type,
                first_name,
                last_name,
                contact_name,
                contact_mobile,
                alternative_mobile,
                address_line1,
                address_line2,
                landmark,
                city,
                state,
                country,
                pincode,
                latitude,
                longitude,
                map_location_url,
                location_accuracy_meters,
                location_captured_at,
                location_source,
                delivery_instructions,
                order_status,
                payment_method,
                payment_status,
                subtotal,
                discount_amount,
                coupon_discount,
                tax_amount,
                delivery_charge,
                cod_charge,
                grand_total,
                cod_amount,
                paid_amount,
                payment_due_amount,
                payment_received_amount,
                payment_collection_status,
                coupon_id,
                coupon_code
            ) VALUES (
                ?, ?, ?,?, ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )`,
            [
                orderNumber,
                customerId,
                JSON.stringify(deliveryAddress),
                expectedDeliveryDate,
                deliveryAddress.address_type || "home",
                OrderedUserDetail.full_name,
                "",
                OrderedUserDetail.full_name+"-"+OrderedUserDetail.mobile,
                deliveryAddress.contact_mobile,
                deliveryAddress.alternative_mobile,
                deliveryAddress.address_line1,
                deliveryAddress.address_line2,
                deliveryAddress.landmark,
                deliveryAddress.city,
                deliveryAddress.state,
                deliveryAddress.country,
                deliveryAddress.pincode,
                deliveryAddress.latitude,
                deliveryAddress.longitude,
                deliveryAddress.map_location_url,
                deliveryAddress.location_accuracy_meters,
                deliveryAddress.location_captured_at,
                deliveryAddress.location_source,
                deliveryAddress.delivery_instructions,
                initialOrderStatus,
                payment_type,
                initialPaymentStatus,
                subtotal,
                discount,
                discount,
                0,
                deliveryCharge,
                codCharge,
                grandTotal,
                payment_type === "cod" ? grandTotal : 0,
                0,
                grandTotal,
                0,
                collectionStatus,
                couponId,
                appliedCoupon
            ]
        );

        const orderId = orderResult.insertId;

        // =========================================
        // 14. INSERT ORDER ITEMS
        // =========================================

        for (const item of orderItems) {

            await connection.execute(
                `INSERT INTO order_items (
                    order_id,
                    product_id,
                    product_code,
                    product_name,
                    product_image,
                    unit_price,
                    quantity,
                    discount_amount,
                    tax_percentage,
                    tax_amount,
                    line_total
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    orderId,
                    item.product_id,
                    item.product_code,
                    item.product_name,
                    item.product_image,
                    item.unit_price,
                    item.quantity,
                    item.discount_amount,
                    item.tax_percentage,
                    item.tax_amount,
                    item.line_total
                ]
            );
        }

        // =========================================
        // 15. INSERT STATUS HISTORY
        // =========================================

        await connection.execute(
            `INSERT INTO order_status_history (
                order_id,
                old_status,
                new_status,
                changed_by,
                changed_by_role,
                reason
            ) VALUES (?, NULL, ?, ?, 'customer', 'Order placed')`,
            [
                orderId,
                initialOrderStatus,
                customerId
            ]
        );

        // =========================================
        // 16. INSERT PAYMENT TRANSACTION
        // =========================================

       const [transactionResult] = await connection.execute(
    `INSERT INTO payment_transactions (
        order_id,
        attempt_number,
        gateway_name,
        amount,
        currency,
        payment_method,
        collection_type,
        transaction_status,
        settlement_status,
        initiated_at
    ) VALUES (?, 1, ?, ?, 'INR', ?, ?, ?, ?, NOW())`,
    [
        orderId,
        payment_type === "online" ? "razorpay" : null,
        grandTotal,
        payment_type,
        payment_type === "online" ? "online_gateway" : null,
        payment_type === "cod" ? "pending" : "initiated",
        payment_type === "cod" ? "pending" : "not_applicable"
    ]
);

const transactionId = transactionResult.insertId;

let razorpayOrder = null;

// =========================================
// CREATE RAZORPAY ORDER
// =========================================

if (payment_type === "online") {

    const amountInPaise = Math.round(grandTotal * 100);

    if (!Number.isSafeInteger(amountInPaise) || amountInPaise <= 0) {
        throwError("Invalid Razorpay payment amount");
    }

    razorpayOrder = await getRazorpay().orders.create({
        amount: amountInPaise,
        currency: "INR",
        receipt: String(orderNumber).slice(0, 40),

        notes: {
            order_id: String(orderId),
            transaction_id: String(transactionId),
            order_number: String(orderNumber)
        }
    });

    await connection.execute(
        `UPDATE payment_transactions
         SET gateway_order_id = ?,
             gateway_response = ?
         WHERE id = ? AND order_id = ?`,
        [
            razorpayOrder.id,
            JSON.stringify(razorpayOrder),
            transactionId,
            orderId
        ]
    );
}
 

        // =========================================
        // 17. COMMIT
        // =========================================

        await connection.commit();

        // =========================================
        // 18. PAYMENT URL
        // =========================================

        const paymentUrl = payment_type === "online"
            ? `${FRONTEND_URL}/vayava/pkpamentu?order_id=${orderId}&transaction_id=${transactionId}`
            : null;

        // =========================================
        // 19. RETURN FINAL ORDER
        // =========================================

        return {

            message: payment_type === "cod"
                ? "COD order placed successfully"
                : "Order created. Proceed to online payment",

            data: {

                order_id: orderId,
                order_number: orderNumber,
                expected_delivery_date: expectedDeliveryDateSQL,

estimated_delivery_days: estimatedDeliveryDays,

delivery_serviceable: true,
delivery_location: {
    pincode: pincodeDetails.pincode,
    area_name: pincodeDetails.area_name,
    city: pincodeDetails.city,
    state: pincodeDetails.state,
    country: pincodeDetails.country
},

                payment_type,

                order_status: initialOrderStatus,
                payment_status: initialPaymentStatus,

                subtotal,
                discount,

                delivery_charge: deliveryCharge,
                cod_charge: codCharge,
                free_delivery_applied: freeDeliveryApplied,

                grand_total: grandTotal,

                cod_amount: payment_type === "cod"
                    ? grandTotal
                    : 0,

                paid_amount: 0,
                payment_due_amount: grandTotal,

                payment_transaction_id: transactionId,
                payment_url2: paymentUrl,
                payment_transaction_id: transactionId,

payment_url: null,

razorpay: razorpayOrder
    ? {
        key: process.env.RAZORPAY_KEY_ID,
        razorpay_order_id: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency
    }
    : null,

                items: orderItems,
                address: deliveryAddress

            }
        };

    } catch (error) {

        await connection.rollback();
        throw error;

    } finally {

        connection.release();
    }
};
const placeOrderBK = async (payload) => {
    const { user_id, items, address, payment_type, coupon_code } = payload;

    if (!Number.isSafeInteger(Number(user_id)) || Number(user_id) <= 0) {
        throwError("Valid user ID is required");
    }

    if (!Array.isArray(items) || !items.length) {
        throwError("Cart items are required");
    }

    if (!["cod", "online"].includes(payment_type)) {
        throwError("Payment type must be cod or online");
    }

    if (!address || typeof address !== "object") {
        throwError("Delivery address is required");
    }

    const customerId = Number(user_id);
    const deliveryAddress = validateAddress(address);

    // VALIDATE PRODUCTS
    const productMap = new Map();

    for (const item of items) {
        const productId = Number(item.product_id);
        const qty = Number(item.qty);

        if (
            !Number.isSafeInteger(productId) ||
            productId <= 0 ||
            !Number.isSafeInteger(qty) ||
            qty <= 0
        ) {
            throwError("Invalid product ID or quantity");
        }

        productMap.set(
            productId,
            (productMap.get(productId) || 0) + qty
        );

        if (productMap.get(productId) > 10000) {
            throwError("Maximum product quantity exceeded");
        }
    }

    const productIds = [...productMap.keys()];
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // FETCH PRODUCTS
        const placeholders = productIds.map(() => "?").join(",");

        const [products] = await connection.execute(
            `SELECT id, product_name, selling_price
FROM products
WHERE id IN (${placeholders})
AND status = 1
FOR UPDATE`,
            productIds
        );

        if (products.length !== productIds.length) {
            throwError("One or more products are unavailable");
        }

        // CALCULATE ITEMS
        let subtotal = 0;

        const orderItems = products.map(product => {
            const qty = productMap.get(Number(product.id));
            const price = Number(product.selling_price);
            const lineTotal = Number((price * qty).toFixed(2));

            subtotal += lineTotal;

            return {
                product_id: product.id,
                product_code: null,
                product_name: product.product_name,
                product_image: null,
                unit_price: price,
                quantity: qty,
                discount_amount: 0,
                tax_percentage: 0,
                tax_amount: 0,
                line_total: lineTotal
            };
        });

        subtotal = Number(subtotal.toFixed(2));

        // DELIVERY CHARGE
        const deliveryCharge = DELIVERY_CHARGE;

        // COUPON VALIDATION
        let discount = 0;
        let couponId = null;
        let appliedCoupon = null;

        const couponCode = String(coupon_code || "").trim().toUpperCase();

        if (couponCode) {
            const [coupons] = await connection.execute(
                `SELECT
id, coupon_code, discount_type, discount_value,
min_order_amount, max_discount, start_date, expiry_date
FROM coupons
WHERE UPPER(coupon_code) = ?
AND status = 1
LIMIT 1`,
                [couponCode]
            );

            if (!coupons.length) {
                throwError("Invalid or inactive coupon code");
            }

            const coupon = coupons[0];
            const now = new Date();

            if (coupon.start_date && now < new Date(coupon.start_date)) {
                throwError("Coupon is not active yet");
            }

            if (coupon.expiry_date && now > new Date(coupon.expiry_date)) {
                throwError("Coupon has expired");
            }

            if (subtotal < Number(coupon.min_order_amount || 0)) {
                throwError("Minimum order amount not reached");
            }

            const value = Number(coupon.discount_value);

            if (coupon.discount_type === "percentage") {
                discount = subtotal * value / 100;
            } else if (coupon.discount_type === "flat") {
                discount = value;
            } else {
                throwError("Invalid coupon configuration");
            }

            if (coupon.max_discount !== null) {
                discount = Math.min(discount, Number(coupon.max_discount));
            }

            discount = Math.min(discount, subtotal);
            discount = Number(discount.toFixed(2));

            couponId = coupon.id;
            appliedCoupon = coupon.coupon_code;
        }

        // FINAL TOTAL
        const grandTotal = Number(
            Math.max(0, subtotal + deliveryCharge - discount).toFixed(2)
        );

        // ORDER STATUS
        const initialOrderStatus =
            payment_type === "cod" ? "order_placed" : "payment_pending";

        const initialPaymentStatus =
            payment_type === "cod" ? "pending" : "initiated";

        const collectionStatus =
            payment_type === "cod" ? "pending_collection" : "not_applicable";

        const orderNumber = generateOrderNumber();

        // INSERT ORDER
        const [orderResult] = await connection.execute(
            `INSERT INTO orders (
    order_number,
    customer_id,
    address_snapshot,
    address_type,
    first_name,
    last_name,
    contact_name,
    contact_mobile,
    alternative_mobile,
    address_line1,
    address_line2,
    landmark,
    city,
    state,
    country,
    pincode,
    latitude,
    longitude,
    map_location_url,
    location_accuracy_meters,
    location_captured_at,
    location_source,
    delivery_instructions,
    order_status,
    payment_method,
    payment_status,
    subtotal,
    discount_amount,
    coupon_discount,
    tax_amount,
    delivery_charge,
    grand_total,
    cod_amount,
    paid_amount,
    payment_due_amount,
    payment_received_amount,
    payment_collection_status,
    coupon_id,
    coupon_code
) VALUES (
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?, ?, ?, ?, ?, ?
)`,
            [
                orderNumber,
                customerId,
                JSON.stringify(deliveryAddress),
                deliveryAddress.address_type || "home",
                deliveryAddress.first_name,
                deliveryAddress.last_name,
                deliveryAddress.contact_name,
                deliveryAddress.contact_mobile,
                deliveryAddress.alternative_mobile,
                deliveryAddress.address_line1,
                deliveryAddress.address_line2,
                deliveryAddress.landmark,
                deliveryAddress.city,
                deliveryAddress.state,
                deliveryAddress.country,
                deliveryAddress.pincode,
                deliveryAddress.latitude,
                deliveryAddress.longitude,
                deliveryAddress.map_location_url,
                deliveryAddress.location_accuracy_meters,
                deliveryAddress.location_captured_at,
                deliveryAddress.location_source,
                deliveryAddress.delivery_instructions,
                initialOrderStatus,
                payment_type,
                initialPaymentStatus,
                subtotal,
                discount,
                discount,
                0,
                deliveryCharge,
                grandTotal,
                payment_type === "cod" ? grandTotal : 0,
                0,
                grandTotal,
                0,
                collectionStatus,
                couponId,
                appliedCoupon
            ]
        );

        const orderId = orderResult.insertId;

        // INSERT ORDER ITEMS
        for (const item of orderItems) {
            await connection.execute(
                `INSERT INTO order_items (
order_id, product_id, product_code, product_name,
product_image, unit_price, quantity,
discount_amount, tax_percentage, tax_amount, line_total
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    orderId,
                    item.product_id,
                    item.product_code,
                    item.product_name,
                    item.product_image,
                    item.unit_price,
                    item.quantity,
                    item.discount_amount,
                    item.tax_percentage,
                    item.tax_amount,
                    item.line_total
                ]
            );
        }

        // INSERT STATUS HISTORY
        await connection.execute(
            `INSERT INTO order_status_history (
order_id, old_status, new_status,
changed_by, changed_by_role, reason
) VALUES (?, NULL, ?, ?, 'customer', 'Order placed')`,
            [orderId, initialOrderStatus, customerId]
        );

        // INSERT PAYMENT TRANSACTION

        const [transactionResult] = await connection.execute(
            `INSERT INTO payment_transactions (
        order_id,
        attempt_number,
        amount,
        currency,
        payment_method,
        collection_type,
        transaction_status,
        settlement_status,
        initiated_at
    ) VALUES (?, 1, ?, 'INR', ?, NULL, ?, ?, NOW())`,
            [
                orderId,
                grandTotal,
                payment_type,
                payment_type === "cod" ? "pending" : "initiated",
                payment_type === "cod" ? "pending" : "not_applicable"
            ]
        );


        const transactionId = transactionResult.insertId;

        await connection.commit();

        const paymentUrl = payment_type === "online"
            ? `${FRONTEND_URL}/vayava/pkpamentu?order_id=${orderId}&transaction_id=${transactionId}`
            : null;

        return {
            message: payment_type === "cod"
                ? "COD order placed successfully"
                : "Order created. Proceed to online payment",
            data: {
                order_id: orderId,
                order_number: orderNumber,
                payment_type,
                order_status: initialOrderStatus,
                payment_status: initialPaymentStatus,
                subtotal,
                discount,
                delivery_charge: deliveryCharge,
                grand_total: grandTotal,
                payment_transaction_id: transactionId,
                payment_url: paymentUrl,
                items: orderItems,
                address: deliveryAddress
            }
        };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// =====================================================
// VERIFY CALLBACK SECRET
// =====================================================

const verifyCallbackSecret = (providedSecret) => {
    const expectedSecret = process.env.PAYMENT_CALLBACK_SECRET;

    if (!expectedSecret || !providedSecret) {
        throwError("Payment callback authentication failed", 401);
    }

    const provided = Buffer.from(String(providedSecret));
    const expected = Buffer.from(String(expectedSecret));

    if (
        provided.length !== expected.length ||
        !crypto.timingSafeEqual(provided, expected)
    ) {
        throwError("Invalid payment callback authentication", 401);
    }
};

// =====================================================
// PAYMENT SUCCESS
// =====================================================

const paymentSuccess = async (payload, callbackSecret) => {
    verifyCallbackSecret(callbackSecret);

    const {
        order_id,
        transaction_id,
        gateway_payment_id,
        gateway_signature
    } = payload;

    if (!order_id || !transaction_id || !gateway_payment_id) {
        throwError("Order ID, transaction ID and gateway payment ID are required");
    }

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [transactions] = await connection.execute(
            `SELECT *
FROM payment_transactions
WHERE id = ? AND order_id = ?
FOR UPDATE`,
            [transaction_id, order_id]
        );

        if (!transactions.length) {
            throwError("Payment transaction not found", 404);
        }

        const transaction = transactions[0];

        if (transaction.transaction_status === "success") {
            await connection.commit();

            return {
                order_id,
                transaction_id,
                payment_status: "paid",
                message: "Payment was already completed"
            };
        }

        if (!["initiated", "pending"].includes(transaction.transaction_status)) {
            throwError("This payment transaction cannot be completed");
        }

        // IMPORTANT:
        // Verify the actual payment gateway signature here.
        // A callback secret alone does not prove payment success.

        const [orders] = await connection.execute(
            `SELECT *
FROM orders
WHERE id = ?
FOR UPDATE`,
            [order_id]
        );

        if (!orders.length) {
            throwError("Order not found", 404);
        }

        const order = orders[0];

        if (order.payment_status === "paid") {
            throwError("Order is already paid");
        }

        if (Number(transaction.amount) !== Number(order.grand_total)) {
            throwError("Payment amount does not match order amount");
        }

        await connection.execute(
            `UPDATE payment_transactions
SET gateway_payment_id = ?,
gateway_signature = ?,
transaction_status = 'success',
completed_at = NOW()
WHERE id = ?`,
            [gateway_payment_id, gateway_signature || null, transaction_id]
        );

        await connection.execute(
            `UPDATE orders
SET order_status = 'order_placed',
payment_status = 'paid',
paid_amount = grand_total,
payment_received_amount = grand_total,
payment_due_amount = 0,
cod_amount = 0,
payment_completed_at = NOW(),
payment_reference = ?,
payment_collection_status = 'not_applicable'
WHERE id = ?`,
            [gateway_payment_id, order_id]
        );

        await connection.execute(
            `INSERT INTO order_status_history (
order_id, old_status, new_status,
changed_by_role, reason
) VALUES (?, ?, 'order_placed', 'system', 'Online payment successful')`,
            [order_id, order.order_status]
        );

        await connection.commit();

        return {
            order_id,
            transaction_id,
            order_status: "order_placed",
            payment_status: "paid",
            paid_amount: Number(transaction.amount)
        };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// =====================================================
// PAYMENT FAILED
// =====================================================

const paymentFailed = async (payload, callbackSecret) => {
    verifyCallbackSecret(callbackSecret);

    const { order_id, transaction_id, failure_reason } = payload;

    if (!order_id || !transaction_id) {
        throwError("Order ID and transaction ID are required");
    }

    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [transactions] = await connection.execute(
            `SELECT *
FROM payment_transactions
WHERE id = ? AND order_id = ?
FOR UPDATE`,
            [transaction_id, order_id]
        );

        if (!transactions.length) {
            throwError("Payment transaction not found", 404);
        }

        const transaction = transactions[0];

        if (transaction.transaction_status === "failed") {
            await connection.commit();

            return {
                order_id,
                transaction_id,
                payment_status: "failed"
            };
        }

        if (!["initiated", "pending"].includes(transaction.transaction_status)) {
            throwError("This transaction cannot be marked as failed");
        }

        const [orders] = await connection.execute(
            `SELECT *
FROM orders
WHERE id = ?
FOR UPDATE`,
            [order_id]
        );

        if (!orders.length) {
            throwError("Order not found", 404);
        }

        const order = orders[0];

        if (order.payment_status === "paid") {
            await connection.commit();

            return {
                order_id,
                transaction_id,
                payment_status: "paid",
                message: "Order is already paid. Failure callback ignored."
            };
        }

        await connection.execute(
            `UPDATE payment_transactions
SET transaction_status = 'failed',
failure_reason = ?,
completed_at = NOW()
WHERE id = ?`,
            [failure_reason || "Payment failed", transaction_id]
        );

        await connection.execute(
            `UPDATE orders
SET order_status = 'payment_failed',
payment_status = 'failed',
payment_due_amount = grand_total,
paid_amount = 0,
payment_received_amount = 0
WHERE id = ?`,
            [order_id]
        );

        await connection.execute(
            `INSERT INTO order_status_history (
order_id, old_status, new_status,
changed_by_role, reason
) VALUES (?, ?, 'payment_failed', 'system', ?)`,
            [
                order_id,
                order.order_status,
                failure_reason || "Online payment failed"
            ]
        );

        await connection.commit();

        return {
            order_id,
            transaction_id,
            order_status: "payment_failed",
            payment_status: "failed"
        };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// =====================================================
// GET ORDER DETAILS
// =====================================================

const getOrderDetails = async (payload) => {
    const { user_id, order_id } = payload;

    if (!Number.isSafeInteger(Number(user_id)) || Number(user_id) <= 0) {
        throwError("Valid user ID is required");
    }

    if (!Number.isSafeInteger(Number(order_id)) || Number(order_id) <= 0) {
        throwError("Valid order ID is required");
    }

    // FETCH ORDER
    const [orders] = await pool.execute(
        `SELECT *
FROM orders
WHERE id = ? AND customer_id = ?
LIMIT 1`,
        [order_id, user_id]
    );

    if (!orders.length) {
        throwError("Order not found", 404);
    }

    const order = orders[0];

    // FETCH ITEMS
    const [items] = await pool.execute(
        `SELECT *
FROM order_items
WHERE order_id = ?
ORDER BY id ASC`,
        [order_id]
    );

    // FETCH STATUS HISTORY
    const [statusHistory] = await pool.execute(
        `SELECT *
FROM order_status_history
WHERE order_id = ?
ORDER BY id DESC`,
        [order_id]
    );

    // FETCH PAYMENTS
    const [payments] = await pool.execute(
        `SELECT
id, attempt_number, gateway_name,
gateway_order_id, gateway_payment_id,
amount, currency, payment_method,
collection_type, transaction_status,
settlement_status, failure_reason,
initiated_at, completed_at, created_at
FROM payment_transactions
WHERE order_id = ?
ORDER BY id DESC`,
        [order_id]
    );

    // FETCH COD COLLECTIONS
    const [codCollections] = await pool.execute(
        `SELECT *
FROM cod_collection_records
WHERE order_id = ?
ORDER BY id DESC`,
        [order_id]
    );

    // FETCH COD SETTLEMENTS
    const [settlementItems] = await pool.execute(
        `SELECT
csi.id,
csi.settlement_id,
cs.settlement_number,
cs.settlement_status,
csi.payment_transaction_id,
csi.collected_amount,
csi.submitted_amount,
csi.verified_amount,
csi.discrepancy_amount,
csi.verification_status,
csi.remarks
FROM cod_settlement_items csi
INNER JOIN cod_settlements cs
ON cs.id = csi.settlement_id
WHERE csi.order_id = ?
ORDER BY csi.id DESC`,
        [order_id]
    );

    // RETURN COMPLETE ORDER
    return {
        order,

        address: {
            address_type: order.address_type,
            first_name: order.first_name,
            last_name: order.last_name,
            contact_name: order.contact_name,
            contact_mobile: order.contact_mobile,
            alternative_mobile: order.alternative_mobile,
            address_line1: order.address_line1,
            address_line2: order.address_line2,
            landmark: order.landmark,
            city: order.city,
            state: order.state,
            country: order.country,
            pincode: order.pincode,
            latitude: order.latitude,
            longitude: order.longitude,
            map_location_url: order.map_location_url,
            location_accuracy_meters: order.location_accuracy_meters,
            location_captured_at: order.location_captured_at,
            location_source: order.location_source,
            delivery_instructions: order.delivery_instructions
        },

        items,
        payments,
        cod_collections: codCollections,
        cod_settlements: settlementItems,
        status_history: statusHistory
    };
};

// =====================================================
// GET ALL CUSTOMER ORDERS
// =====================================================

const getCustomerOrders = async (payload) => {
    const { customer_id } = payload;

    if (
        !Number.isSafeInteger(Number(customer_id)) ||
        Number(customer_id) <= 0
    ) {
        throwError("Valid customer ID is required");
    }

    const customerId = Number(customer_id);

    // FETCH ALL CUSTOMER ORDERS
    const [orders] = await pool.execute(
        `SELECT *
         FROM orders
         WHERE customer_id = ?
         ORDER BY created_at DESC`,
        [customerId]
    );

    if (!orders.length) {
        return {
            total_orders: 0,
            orders: []
        };
    }

    const orderIds = orders.map(order => order.id);
    const placeholders = orderIds.map(() => "?").join(",");

    // FETCH ALL ORDER ITEMS
    const [items] = await pool.execute(
        `SELECT *
         FROM order_items
         WHERE order_id IN (${placeholders})
         ORDER BY id ASC`,
        orderIds
    );

    // FETCH ALL PAYMENT TRANSACTIONS
    const [payments] = await pool.execute(
        `SELECT
            id,
            order_id,
            attempt_number,
            gateway_name,
            gateway_order_id,
            gateway_payment_id,
            amount,
            currency,
            payment_method,
            collection_type,
            transaction_status,
            settlement_status,
            failure_reason,
            initiated_at,
            completed_at,
            created_at
         FROM payment_transactions
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH STATUS HISTORY
    const [statusHistory] = await pool.execute(
        `SELECT *
         FROM order_status_history
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH COD COLLECTIONS
    const [codCollections] = await pool.execute(
        `SELECT *
         FROM cod_collection_records
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH COD SETTLEMENTS
    const [settlements] = await pool.execute(
        `SELECT
            csi.id,
            csi.order_id,
            csi.settlement_id,
            cs.settlement_number,
            cs.settlement_status,
            csi.payment_transaction_id,
            csi.collected_amount,
            csi.submitted_amount,
            csi.verified_amount,
            csi.discrepancy_amount,
            csi.verification_status,
            csi.remarks
         FROM cod_settlement_items csi
         INNER JOIN cod_settlements cs
            ON cs.id = csi.settlement_id
         WHERE csi.order_id IN (${placeholders})
         ORDER BY csi.id DESC`,
        orderIds
    );

    // GROUP DATA BY ORDER
    const result = orders.map(order => ({
        ...order,

        items: items.filter(
            item => Number(item.order_id) === Number(order.id)
        ),

        payments: payments.filter(
            payment => Number(payment.order_id) === Number(order.id)
        ),

        status_history: statusHistory.filter(
            history => Number(history.order_id) === Number(order.id)
        ),

        cod_collections: codCollections.filter(
            collection => Number(collection.order_id) === Number(order.id)
        ),

        cod_settlements: settlements.filter(
            settlement => Number(settlement.order_id) === Number(order.id)
        )
    }));

    return {
        total_orders: result.length,
        orders: result
    };
};

// =====================================================
// MANAGER - GET ALL ORDERS
// =====================================================

// =====================================================
// MANAGER - GET ALL ORDERS WITH STATUS COUNTS
// =====================================================

const getAllOrders = async () => {

    // FETCH ALL ORDERS
    const [orders] = await pool.execute(
        `SELECT *
         FROM orders
         ORDER BY created_at DESC`
    );

    const totalOrders = orders.length;

    const pending = orders.filter(
        order => order.order_status === "order_placed"
    ).length;

    const awaitingConfirmation = orders.filter(
        order => order.order_status === "payment_pending"
    ).length;

    const confirmed = orders.filter(
        order => order.order_status === "confirmed"
    ).length;

    const processing = orders.filter(
        order => order.order_status === "processing"
    ).length;

    const readyForDispatch = orders.filter(
        order => order.order_status === "ready_for_dispatch"
    ).length;

    if (!orders.length) {
        return {
            summary: {
                total_orders: 0,
                pending: 0,
                awaiting_confirmation: 0,
                confirmed: 0,
                processing: 0,
                ready_for_dispatch: 0
            },
            orders: []
        };
    }

    const orderIds = orders.map(order => order.id);
    const placeholders = orderIds.map(() => "?").join(",");

    // FETCH ORDER ITEMS
    const [items] = await pool.execute(
        `SELECT *
         FROM order_items
         WHERE order_id IN (${placeholders})
         ORDER BY id ASC`,
        orderIds
    );

    // FETCH PAYMENTS
    const [payments] = await pool.execute(
        `SELECT *
         FROM payment_transactions
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH STATUS HISTORY
    const [statusHistory] = await pool.execute(
        `SELECT *
         FROM order_status_history
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH COD COLLECTIONS
    const [codCollections] = await pool.execute(
        `SELECT *
         FROM cod_collection_records
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH COD SETTLEMENTS
    const [settlements] = await pool.execute(
        `SELECT
            csi.id,
            csi.order_id,
            csi.settlement_id,
            cs.settlement_number,
            cs.settlement_status,
            csi.payment_transaction_id,
            csi.collected_amount,
            csi.submitted_amount,
            csi.verified_amount,
            csi.discrepancy_amount,
            csi.verification_status,
            csi.remarks
         FROM cod_settlement_items csi
         INNER JOIN cod_settlements cs
            ON cs.id = csi.settlement_id
         WHERE csi.order_id IN (${placeholders})
         ORDER BY csi.id DESC`,
        orderIds
    );

    // =========================================
    // FETCH DELIVERY ASSIGNMENTS
    // =========================================

    // =========================================
// FETCH DELIVERY ASSIGNMENTS
// =========================================

const [deliveryAssignments] = await pool.execute(
    `SELECT
        da.*,

        u.full_name AS delivery_person_name,
        u.mobile AS delivery_person_mobile,
        u.email AS delivery_person_email,
        u.user_code AS delivery_person_code

     FROM delivery_assignments da

     LEFT JOIN users u
        ON u.id = da.delivery_person_id

     WHERE da.order_id IN (${placeholders})

     ORDER BY
        da.order_id ASC,
        da.assignment_number DESC`,
    orderIds
);

    // GROUP DATA BY ORDER
    const result = orders.map(order => {

    const orderAssignments = deliveryAssignments.filter(
        assignment =>
            Number(assignment.order_id) === Number(order.id)
    );

    const currentAssignment = orderAssignments.find(
        assignment =>
            ["pending", "accepted", "picked_up"].includes(
                assignment.assignment_status
            )
    ) || null;

    return {
        ...order,

        items: items.filter(
            item => Number(item.order_id) === Number(order.id)
        ),

        payments: payments.filter(
            payment => Number(payment.order_id) === Number(order.id)
        ),

        status_history: statusHistory.filter(
            history => Number(history.order_id) === Number(order.id)
        ),

        cod_collections: codCollections.filter(
            collection => Number(collection.order_id) === Number(order.id)
        ),

        cod_settlements: settlements.filter(
            settlement => Number(settlement.order_id) === Number(order.id)
        ),

        // CURRENT DELIVERY PERSON
        assignedDeliveryAgent: currentAssignment,

        // ALL ASSIGNMENT HISTORY
        delivery_assignments: orderAssignments

    };
});

    return {
        summary: {
            total_orders: totalOrders,
            pending,
            awaiting_confirmation: awaitingConfirmation,
            confirmed,
            processing,
            ready_for_dispatch: readyForDispatch
        },
        orders: result
    };
};

const getAllOrdersBK = async () => {

    // FETCH ALL ORDERS
    const [orders] = await pool.execute(
        `SELECT *
         FROM orders
         ORDER BY created_at DESC`
    );

    // STATUS COUNTS
    const totalOrders = orders.length;

    const pending = orders.filter(
        order => order.order_status === "pending"
    ).length;

    const awaitingConfirmation = orders.filter(
        order => order.order_status === "awaiting_confirmation"
    ).length;

    const confirmed = orders.filter(
        order => order.order_status === "confirmed"
    ).length;

    const processing = orders.filter(
        order => order.order_status === "processing"
    ).length;

    const readyForDispatch = orders.filter(
        order => order.order_status === "ready_for_dispatch"
    ).length;

    if (!orders.length) {
        return {
            summary: {
                total_orders: 0,
                pending: 0,
                awaiting_confirmation: 0,
                confirmed: 0,
                processing: 0,
                ready_for_dispatch: 0
            },
            orders: []
        };
    }

    const orderIds = orders.map(order => order.id);
    const placeholders = orderIds.map(() => "?").join(",");

    // FETCH ORDER ITEMS
    const [items] = await pool.execute(
        `SELECT *
         FROM order_items
         WHERE order_id IN (${placeholders})
         ORDER BY id ASC`,
        orderIds
    );

    // FETCH PAYMENTS
    const [payments] = await pool.execute(
        `SELECT *
         FROM payment_transactions
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH STATUS HISTORY
    const [statusHistory] = await pool.execute(
        `SELECT *
         FROM order_status_history
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH COD COLLECTIONS
    const [codCollections] = await pool.execute(
        `SELECT *
         FROM cod_collection_records
         WHERE order_id IN (${placeholders})
         ORDER BY id DESC`,
        orderIds
    );

    // FETCH COD SETTLEMENTS
    const [settlements] = await pool.execute(
        `SELECT
            csi.id,
            csi.order_id,
            csi.settlement_id,
            cs.settlement_number,
            cs.settlement_status,
            csi.payment_transaction_id,
            csi.collected_amount,
            csi.submitted_amount,
            csi.verified_amount,
            csi.discrepancy_amount,
            csi.verification_status,
            csi.remarks
         FROM cod_settlement_items csi
         INNER JOIN cod_settlements cs
            ON cs.id = csi.settlement_id
         WHERE csi.order_id IN (${placeholders})
         ORDER BY csi.id DESC`,
        orderIds
    );

    // GROUP DATA BY ORDER
    const result = orders.map(order => ({
        ...order,

        items: items.filter(
            item => Number(item.order_id) === Number(order.id)
        ),

        payments: payments.filter(
            payment => Number(payment.order_id) === Number(order.id)
        ),

        status_history: statusHistory.filter(
            history => Number(history.order_id) === Number(order.id)
        ),

        cod_collections: codCollections.filter(
            collection => Number(collection.order_id) === Number(order.id)
        ),

        cod_settlements: settlements.filter(
            settlement => Number(settlement.order_id) === Number(order.id)
        )
    }));

    return {
        summary: {
            total_orders: totalOrders,
            pending,
            awaiting_confirmation: awaitingConfirmation,
            confirmed,
            processing,
            ready_for_dispatch: readyForDispatch
        },
        orders: result
    };
};
// =====================================================
// MANAGER - UPDATE ORDER STATUS
// =====================================================

const updateOrderStatus = async (payload, manager) => {

    const {
        order_id,
        order_status,
        reason
    } = payload;

    const allowedStatuses = [
        "confirmed",
        "rejected",
        "processing",
        "ready_for_dispatch",
        "cancelled"
    ];

    const orderId = Number(order_id);

    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throwError("Valid order ID is required");
    }

    if (!allowedStatuses.includes(order_status)) {
        throwError("Invalid order status");
    }

    const statusReason = String(reason || "").trim();

    if (
        ["cancelled", "rejected"].includes(order_status) &&
        !statusReason
    ) {
        throwError("Reason is required for cancellation or rejection");
    }

    const connection = await pool.getConnection();

    try {

        await connection.beginTransaction();

        // FETCH ORDER AND LOCK
        const [orders] = await connection.execute(
            `SELECT id, order_status, payment_status
             FROM orders
             WHERE id = ?
             FOR UPDATE`,
            [orderId]
        );

        if (!orders.length) {
            throwError("Order not found", 404);
        }

        const order = orders[0];

        const oldStatus = order.order_status;

        if (oldStatus === order_status) {
            throwError("Order already has this status");
        }

        // PREVENT CHANGES TO TERMINAL ORDERS
        const terminalStatuses = [
            "delivered",
            "cancelled",
            "rejected",
            "returned",
            "refunded"
        ];

        if (terminalStatuses.includes(oldStatus)) {
            throwError(
                "This order cannot be updated from its current status"
            );
        }

        // PREVENT CANCELLATION AFTER DELIVERY PROCESS HAS STARTED
        if (
            order_status === "cancelled" &&
            ["picked_up", "out_for_delivery", "delivered"].includes(oldStatus)
        ) {
            throwError(
                "This order cannot be cancelled after dispatch"
            );
        }

        // UPDATE ORDER
        await connection.execute(
            `UPDATE orders
             SET
                order_status = ?,

                cancellation_reason = CASE
                    WHEN ? = 'cancelled' THEN ?
                    ELSE cancellation_reason
                END,

                rejection_reason = CASE
                    WHEN ? = 'rejected' THEN ?
                    ELSE rejection_reason
                END,

                cancelled_by = CASE
                    WHEN ? = 'cancelled' THEN ?
                    ELSE cancelled_by
                END,

                cancelled_at = CASE
                    WHEN ? = 'cancelled' THEN NOW()
                    ELSE cancelled_at
                END

             WHERE id = ?`,
            [
                order_status,

                order_status,
                statusReason,

                order_status,
                statusReason,

                order_status,
                manager?.id || null,

                order_status,

                orderId
            ]
        );

        // INSERT STATUS HISTORY
        await connection.execute(
            `INSERT INTO order_status_history (
                order_id,
                old_status,
                new_status,
                changed_by,
                changed_by_role,
                reason
            )
            VALUES (?, ?, ?, ?, ?, ?)`,
            [
                orderId,
                oldStatus,
                order_status,
                manager?.id || null,
                manager?.role || "manager",
                statusReason || null
            ]
        );

        await connection.commit();

        return {
            message: "Order status updated successfully",

            data: {
                order_id: orderId,
                old_status: oldStatus,
                order_status: order_status,
                reason: statusReason || null
            }
        };

    } catch (error) {

        await connection.rollback();
        throw error;

    } finally {

        connection.release();
    }
};

// =====================================================
// MANAGER - ASSIGN DELIVERY PERSON
// =====================================================

// =====================================================
// MANAGER - ASSIGN / REASSIGN DELIVERY PERSON
// =====================================================

const assignDeliveryPersonBK = async (payload, manager) => {
 
    const {
        order_id,
        delivery_agent_id,
        reassignment_reason,
        remarks
    } = payload;

    const orderId = Number(order_id);
    const agentId = Number(delivery_agent_id);

    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throwError("Valid order ID is required");
    }

    if (!Number.isSafeInteger(agentId) || agentId <= 0) {
        throwError("Valid delivery person ID is required");
    }

    // ASSIGNING MANAGER MUST BE AUTHENTICATED
    const managerId = Number(manager?.id);

    if (!Number.isSafeInteger(managerId) || managerId <= 0) {
        throwError("Manager authentication required", 401);
    }

    const connection = await pool.getConnection();

    try {

        await connection.beginTransaction();

        // =========================================
        // 1. FETCH ORDER
        // =========================================

        const [orders] = await connection.execute(
            `SELECT
                id,
                order_status,
                delivery_agent_id
             FROM orders
             WHERE id = ?
             FOR UPDATE`,
            [orderId]
        );

        if (!orders.length) {
            throwError("Order not found", 404);
        }

        const order = orders[0];

        const oldStatus = order.order_status;

        // =========================================
        // 2. VALIDATE ORDER STATUS
        // =========================================

        const blockedStatuses = [
            "cancelled",
            "rejected",
            "delivered",
            "returned",
            "refunded",
            "return_initiated"
        ];

        if (blockedStatuses.includes(oldStatus)) {
            throwError(
                "Cannot assign delivery person to this order"
            );
        }

        // =========================================
        // 3. CHECK EXISTING ASSIGNMENT
        // =========================================

        const [existingAssignments] = await connection.execute(
            `SELECT *
             FROM delivery_assignments
             WHERE order_id = ?
             AND assignment_status IN (
                'pending',
                'accepted',
                'picked_up'
             )
             ORDER BY assignment_number DESC
             LIMIT 1
             FOR UPDATE`,
            [orderId]
        );

        const existingAssignment = existingAssignments[0] || null;

        if (
            existingAssignment &&
            Number(existingAssignment.delivery_person_id) === agentId
        ) {
            throwError(
                "This delivery person is already assigned to this order"
            );
        }

        // Do not reassign after pickup.
        if (
            existingAssignment &&
            existingAssignment.assignment_status === "picked_up"
        ) {
            throwError(
                "Cannot reassign an order after pickup"
            );
        }

        // =========================================
        // 4. GENERATE ASSIGNMENT NUMBER
        // =========================================

        const [assignmentRows] = await connection.execute(
            `SELECT COALESCE(MAX(assignment_number), 0) + 1 AS next_number
             FROM delivery_assignments
             WHERE order_id = ?`,
            [orderId]
        );

        const assignmentNumber = assignmentRows[0].next_number;

        // =========================================
        // 5. CANCEL PREVIOUS ACTIVE ASSIGNMENT
        // =========================================

        if (existingAssignment) {

            await connection.execute(
                `UPDATE delivery_assignments
                 SET
                    assignment_status = 'cancelled',
                    reassignment_reason = ?,
                    remarks = ?
                 WHERE id = ?`,
                [
                    reassignment_reason ||
                    "Reassigned by manager",

                    remarks || null,

                    existingAssignment.id
                ]
            );
        }

        // =========================================
        // 6. INSERT NEW DELIVERY ASSIGNMENT
        // =========================================

        const [assignmentResult] = await connection.execute(
            `INSERT INTO delivery_assignments (
                order_id,
                delivery_person_id,
                assigned_by,
                assignment_number,
                assignment_status,
                assigned_at,
                reassignment_reason,
                remarks
            )
            VALUES (?, ?, ?, ?, 'pending', NOW(), ?, ?)`,
            [
                orderId,
                agentId,
                managerId,
                assignmentNumber,

                existingAssignment
                    ? (reassignment_reason || "Reassigned by manager")
                    : null,

                remarks || null
            ]
        );

        const assignmentId = assignmentResult.insertId;

        // =========================================
        // 7. UPDATE ORDERS TABLE
        // =========================================

        await connection.execute(
            `UPDATE orders
             SET
                delivery_agent_id = ?,
                order_status = 'assigned'
             WHERE id = ?`,
            [
                agentId,
                orderId
            ]
        );

        // =========================================
        // 8. INSERT STATUS HISTORY
        // =========================================

        await connection.execute(
            `INSERT INTO order_status_history (
                order_id,
                old_status,
                new_status,
                changed_by,
                changed_by_role,
                reason,
                remarks
            )
            VALUES (?, ?, 'assigned', ?, 'manager', ?, ?)`,
            [
                orderId,
                oldStatus,
                managerId,

                existingAssignment
                    ? "Delivery person reassigned"
                    : "Delivery person assigned",

                "Delivery Person ID: " + agentId +
                ", Assignment ID: " + assignmentId
            ]
        );

        // =========================================
        // 9. COMMIT
        // =========================================

        await connection.commit();

        return {

            message: existingAssignment
                ? "Delivery person reassigned successfully"
                : "Delivery person assigned successfully",

            data: {
                order_id: orderId,
                assignment_id: assignmentId,
                assignment_number: assignmentNumber,
                delivery_person_id: agentId,
                delivery_agent_id: agentId,
                assignment_status: "pending",
                order_status: "assigned"
            }
        };

    } catch (error) {

        await connection.rollback();

        throw error;

    } finally {

        connection.release();
    }
};


const assignDeliveryPerson = async (payload, manager) => {

    const {
        order_id,
        delivery_agent_id,
        reassignment_reason,
        remarks
    } = payload;

    const orderId = Number(order_id);
    const agentId = Number(delivery_agent_id);

    // =========================================
    // 1. VALIDATION
    // =========================================

    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        throwError("Valid order ID is required");
    }

    if (!Number.isSafeInteger(agentId) || agentId <= 0) {
        throwError("Valid delivery person ID is required");
    }

    const managerId = Number(manager?.id);

    if (!Number.isSafeInteger(managerId) || managerId <= 0) {
        throwError("Manager authentication required", 401);
    }

    const reason = String(reassignment_reason || "").trim();
    const assignmentRemarks = String(remarks || "").trim();

    const connection = await pool.getConnection();

    try {

        await connection.beginTransaction();

        // =========================================
        // 2. FETCH ORDER AND LOCK
        // =========================================

        const [orders] = await connection.execute(
            `SELECT
                id,
                order_status,
                delivery_agent_id
             FROM orders
             WHERE id = ?
             FOR UPDATE`,
            [orderId]
        );

        if (!orders.length) {
            throwError("Order not found", 404);
        }

        const order = orders[0];

        const oldStatus = order.order_status;

        // =========================================
        // 3. VALIDATE ORDER STATUS
        // =========================================

        const allowedStatuses = [
            "ready_for_dispatch",
            "assigned"
        ];

        if (!allowedStatuses.includes(oldStatus)) {
            throwError(
                "Delivery assignment is allowed only for ready_for_dispatch or assigned orders"
            );
        }

        // =========================================
        // 4. FETCH CURRENT ACTIVE ASSIGNMENT
        // =========================================

        const [existingAssignments] = await connection.execute(
            `SELECT
                id,
                delivery_person_id,
                assignment_status,
                assignment_number
             FROM delivery_assignments
             WHERE order_id = ?
             AND assignment_status IN (
                'pending',
                'accepted',
                'picked_up'
             )
             ORDER BY assignment_number DESC
             LIMIT 1
             FOR UPDATE`,
            [orderId]
        );

        const existingAssignment =
            existingAssignments.length
                ? existingAssignments[0]
                : null;

        // =========================================
        // 5. PREVENT REASSIGNMENT AFTER PICKUP
        // =========================================

        if (
            existingAssignment &&
            existingAssignment.assignment_status === "picked_up"
        ) {
            throwError(
                "Cannot reassign delivery person after order pickup"
            );
        }

        // =========================================
        // 6. CHECK SAME DELIVERY PERSON
        // =========================================

        if (
            existingAssignment &&
            Number(existingAssignment.delivery_person_id) === agentId
        ) {
            throwError(
                "This delivery person is already assigned to this order"
            );
        }

        // =========================================
        // 7. REASSIGNMENT REASON REQUIRED
        // =========================================

        if (existingAssignment && !reason) {
            throwError(
                "Reassignment reason is required"
            );
        }

        // =========================================
        // 8. GENERATE ASSIGNMENT NUMBER
        // =========================================

        const [assignmentRows] = await connection.execute(
            `SELECT
                COALESCE(MAX(assignment_number), 0) + 1 AS next_number
             FROM delivery_assignments
             WHERE order_id = ?`,
            [orderId]
        );

        const assignmentNumber = Number(
            assignmentRows[0].next_number
        );

        // =========================================
        // 9. CANCEL PREVIOUS ASSIGNMENT
        // =========================================

        if (existingAssignment) {

            await connection.execute(
                `UPDATE delivery_assignments
                 SET
                    assignment_status = 'cancelled',
                    reassignment_reason = ?,
                    remarks = ?,
                    updated_at = NOW()
                 WHERE id = ?`,
                [
                    reason,
                    assignmentRemarks || null,
                    existingAssignment.id
                ]
            );
        }

        // =========================================
        // 10. INSERT NEW ASSIGNMENT
        // =========================================

        const [assignmentResult] = await connection.execute(
            `INSERT INTO delivery_assignments (
                order_id,
                delivery_person_id,
                assigned_by,
                assignment_number,
                assignment_status,
                assigned_at,
                reassignment_reason,
                remarks
            )
            VALUES (?, ?, ?, ?, 'pending', NOW(), ?, ?)`,
            [
                orderId,
                agentId,
                managerId,
                assignmentNumber,
                existingAssignment ? reason : null,
                assignmentRemarks || null
            ]
        );

        const assignmentId = assignmentResult.insertId;

        // =========================================
        // 11. UPDATE ORDERS TABLE
        // =========================================

        await connection.execute(
            `UPDATE orders
             SET
                delivery_agent_id = ?,
                order_status = 'assigned'
             WHERE id = ?`,
            [
                agentId,
                orderId
            ]
        );

        // =========================================
        // 12. INSERT ORDER STATUS HISTORY
        // =========================================

        const historyReason = existingAssignment
            ? "Delivery person reassigned"
            : "Delivery person assigned";

        const historyRemarks =
            "Delivery Person ID: " + agentId +
            ", Assignment ID: " + assignmentId +
            (reason ? ", Reason: " + reason : "");

        await connection.execute(
            `INSERT INTO order_status_history (
                order_id,
                old_status,
                new_status,
                changed_by,
                changed_by_role,
                reason,
                remarks
            )
            VALUES (?, ?, 'assigned', ?, 'manager', ?, ?)`,
            [
                orderId,
                oldStatus,
                managerId,
                historyReason,
                historyRemarks
            ]
        );

        // =========================================
        // 13. COMMIT TRANSACTION
        // =========================================

        await connection.commit();

        return {

            message: existingAssignment
                ? "Delivery person reassigned successfully"
                : "Delivery person assigned successfully",

            data: {

                order_id: orderId,

                assignment_id: assignmentId,

                assignment_number: assignmentNumber,

                delivery_person_id: agentId,

                delivery_agent_id: agentId,

                previous_delivery_person_id:
                    existingAssignment
                        ? existingAssignment.delivery_person_id
                        : null,

                assignment_status: "pending",

                order_status: "assigned",

                reassigned: !!existingAssignment,

                reassignment_reason: reason || null

            }

        };

    } catch (error) {

        await connection.rollback();

        throw error;

    } finally {

        connection.release();
    }
};







// =====================================================
// EXPORT
// =====================================================


const retryPayment = async (payload, customerId) => {

    let connection;

    try {

        const orderId = Number(payload?.order_id);
        const userId = Number(customerId || payload?.user_id);

        if (
            !Number.isSafeInteger(orderId) || orderId <= 0 ||
            !Number.isSafeInteger(userId) || userId <= 0
        ) {
            throwError("Valid order ID and customer ID are required");
        }

        connection = await pool.getConnection();

        await connection.beginTransaction();

        // =========================================
        // 1. FETCH EXISTING ORDER
        // =========================================

        const [orders] = await connection.execute(
            `SELECT *
             FROM orders
             WHERE id = ?
               AND customer_id = ?
             FOR UPDATE`,
            [orderId, userId]
        );

        if (!orders.length) {
            throwError("Order not found", 404);
        }

        const order = orders[0];

        // =========================================
        // 2. VALIDATE PAYMENT RETRY
        // =========================================

        if (
            String(order.payment_method).toLowerCase() !== "online"
        ) {
            throwError(
                "Payment retry is available only for online orders"
            );
        }

        if (
            !["payment_pending", "payment_failed"].includes(
                String(order.order_status).toLowerCase()
            )
        ) {
            throwError(
                "This order is not eligible for payment retry"
            );
        }

        if (
            String(order.payment_status).toLowerCase() === "paid"
        ) {
            throwError("This order is already paid");
        }

        // =========================================
        // 3. CALCULATE OUTSTANDING AMOUNT
        // =========================================

        const paidAmount = Number(order.paid_amount || 0);

        const dueAmount = Number(
            order.payment_due_amount != null
                ? order.payment_due_amount
                : Number(order.grand_total || 0) - paidAmount
        );

        if (
            !Number.isFinite(dueAmount) ||
            dueAmount <= 0
        ) {
            throwError("No outstanding payment is due");
        }

        const amountInPaise = Math.round(dueAmount * 100);

        if (
            !Number.isSafeInteger(amountInPaise) ||
            amountInPaise <= 0
        ) {
            throwError("Invalid Razorpay payment amount");
        }

        // =========================================
        // 4. GET NEXT PAYMENT ATTEMPT
        // =========================================

        const [attemptRows] = await connection.execute(
            `SELECT COALESCE(MAX(attempt_number), 0) AS last_attempt
             FROM payment_transactions
             WHERE order_id = ?`,
            [orderId]
        );

        const attemptNumber =
            Number(attemptRows[0].last_attempt || 0) + 1;

        // =========================================
        // 5. INSERT NEW PAYMENT TRANSACTION
        // =========================================

        const [transactionResult] = await connection.execute(
            `INSERT INTO payment_transactions (
                order_id,
                attempt_number,
                gateway_name,
                amount,
                currency,
                payment_method,
                collection_type,
                transaction_status,
                settlement_status,
                initiated_at
            ) VALUES (?, ?, ?, ?, 'INR', ?, ?, ?, ?, NOW())`,
            [
                orderId,
                attemptNumber,
                "razorpay",
                dueAmount,
                "online",
                "online_gateway",
                "initiated",
                "not_applicable"
            ]
        );

        const transactionId = transactionResult.insertId;

        // =========================================
        // 6. CREATE RAZORPAY ORDER
        // =========================================

        const razorpayOrder = await getRazorpay().orders.create({

            amount: amountInPaise,

            currency: "INR",

            receipt: String(
                order.order_number || orderId
            ).slice(0, 40),

            notes: {
                order_id: String(orderId),
                transaction_id: String(transactionId),
                order_number: String(order.order_number || ""),
                attempt_number: String(attemptNumber)
            }

        });

        // =========================================
        // 7. SAVE RAZORPAY ORDER DETAILS
        // =========================================

        await connection.execute(
            `UPDATE payment_transactions
             SET gateway_order_id = ?,
                 gateway_response = ?
             WHERE id = ?
               AND order_id = ?`,
            [
                razorpayOrder.id,
                JSON.stringify(razorpayOrder),
                transactionId,
                orderId
            ]
        );

        // =========================================
        // 8. UPDATE EXISTING ORDER PAYMENT STATUS
        // =========================================

        await connection.execute(
            `UPDATE orders
             SET payment_status = 'initiated',
                 payment_due_amount = ?
             WHERE id = ?
               AND customer_id = ?`,
            [
                dueAmount,
                orderId,
                userId
            ]
        );

        // =========================================
        // 9. COMMIT
        // =========================================

        await connection.commit();

        // =========================================
        // 10. RETURN CHECKOUT DETAILS
        // =========================================

        return {

            order_id: orderId,

            order_number: order.order_number,

            payment_transaction_id: transactionId,

            attempt_number: attemptNumber,

            amount: dueAmount,

            razorpay: {
                key: process.env.RAZORPAY_KEY_ID,
                razorpay_order_id: razorpayOrder.id,
                amount: razorpayOrder.amount,
                currency: razorpayOrder.currency
            }

        };

    } catch (error) {

        if (connection) {
            await connection.rollback();
        }

        throw error;

    } finally {

        if (connection) {
            connection.release();
        }
    }
};


module.exports = {
    placeOrder,
    paymentSuccess,
    paymentFailed,
    getOrderDetails,
    getCustomerOrders,

     // NEW
    updateOrderStatus,
    assignDeliveryPerson,
    getAllOrders,


    verifyRazorpayPayment,retryPayment
};
