const { pool } = require("../../config/database");

const getCheckoutItems = async (payload) => {

    const {
        user_id,
        items,
        coupon_code,
        payment_method = "online",
        pincode
    } = payload;

    // =================================
    // VALIDATE REQUEST
    // =================================

    if (!user_id || !Number.isSafeInteger(Number(user_id)) || Number(user_id) <= 0) {
        throw {
            statusCode: 400,
            message: "Valid User ID is required"
        };
    }

    if (!Array.isArray(items) || items.length === 0) {
        throw {
            statusCode: 400,
            message: "Cart items are required"
        };
    }
            // =================================
        // PINCODE VALIDATION
        // =================================

        const deliveryPincode = String(pincode || "").trim();

        if (!/^[0-9]{6}$/.test(deliveryPincode)) {
            // throw {
            //     statusCode: 400,
            //     message: "Please enter a valid 6-digit delivery pincode"
            // };
        }


    const paymentMethod = String(payment_method)
        .trim()
        .toLowerCase();

    if (!["cod", "online"].includes(paymentMethod)) {
        throw {
            statusCode: 400,
            message: "Invalid payment method"
        };
    }

    // =================================
    // FETCH SITE SETTINGS
    // =================================

    const [settingsRows] = await pool.execute(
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
         ORDER BY id ASC
         LIMIT 1`
    );

    if (!settingsRows.length) {
        throw {
            statusCode: 500,
            message: "Site settings have not been configured"
        };
    }

    const settings = settingsRows[0];

    // =================================
    // CHECK ORDER AVAILABILITY
    // =================================

    if (!Number(settings.orders_enabled)) {
        throw {
            statusCode: 400,
            message: "Orders are currently disabled"
        };
    }

    // =================================
    // CHECK PAYMENT METHOD
    // =================================

    if (paymentMethod === "cod" && !Number(settings.allow_cod)) {
        throw {
            statusCode: 400,
            message: "Cash on Delivery is currently unavailable"
        };
    }

    if (
        paymentMethod === "online" &&
        !Number(settings.allow_online_payment)
    ) {
        throw {
            statusCode: 400,
            message: "Online payment is currently unavailable"
        };
    }

    // =================================
    // VALIDATE PRODUCT IDs AND QUANTITIES
    // =================================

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
            throw {
                statusCode: 400,
                message: "Invalid product ID or quantity"
            };
        }

        productMap.set(
            productId,
            (productMap.get(productId) || 0) + qty
        );

        if (productMap.get(productId) > 10000) {
            throw {
                statusCode: 400,
                message: "Invalid product quantity"
            };
        }
    }

    const productIds = [...productMap.keys()];

    // =================================
    // FETCH PRODUCT DETAILS
    // =================================

    const placeholders = productIds.map(() => "?").join(",");

    const [products] = await pool.execute(
        `SELECT
            id AS product_id,
            product_name,
            selling_price
         FROM products
         WHERE id IN (${placeholders})
           AND status = 1`,
        productIds
    );

    if (products.length !== productIds.length) {
        throw {
            statusCode: 400,
            message: "One or more products are unavailable"
        };
    }

    // =================================
    // CALCULATE SUBTOTAL
    // =================================

    let subtotal = 0;

    const checkoutItems = products.map(product => {

        const qty = productMap.get(Number(product.product_id));

        const price = Number(product.selling_price);

        const total = Number((price * qty).toFixed(2));

        subtotal += total;

        return {
            product_id: product.product_id,
            product_name: product.product_name,
            selling_price: price,
            qty: qty,
            total: total
        };
    });

    subtotal = Number(subtotal.toFixed(2));

    // =================================
    // CHECK MINIMUM ORDER AMOUNT
    // =================================

    const minimumOrderAmount = Number(
        settings.minimum_order_amount || 0
    );

    if (subtotal < minimumOrderAmount) {
        throw {
            statusCode: 400,
            message:
                `Minimum order amount is ₹${minimumOrderAmount}. ` +
                `Please add more items to your cart.`
        };
    }

    // =================================
    // CHECK MAXIMUM ORDER AMOUNT
    // =================================

    const maximumOrderAmount =
        settings.maximum_order_amount == null
            ? null
            : Number(settings.maximum_order_amount);

    if (
        maximumOrderAmount !== null &&
        maximumOrderAmount > 0 &&
        subtotal > maximumOrderAmount
    ) {
        throw {
            statusCode: 400,
            message:
                `Maximum order amount is ₹${maximumOrderAmount}.`
        };
    }

    // =================================
    // COUPON VALIDATION
    // =================================

    let discount = 0;
    let appliedCoupon = null;

    const couponCode = String(coupon_code || "")
        .trim()
        .toUpperCase();

    if (couponCode) {

        const [coupons] = await pool.execute(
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
             LIMIT 1`,
            [couponCode]
        );

        if (!coupons.length) {
            throw {
                statusCode: 400,
                message: "Invalid or inactive coupon code"
            };
        }

        const coupon = coupons[0];

        const now = new Date();

        if (
            coupon.start_date &&
            now < new Date(coupon.start_date)
        ) {
            throw {
                statusCode: 400,
                message: "Coupon is not active yet"
            };
        }

        if (
            coupon.expiry_date &&
            now > new Date(coupon.expiry_date)
        ) {
            throw {
                statusCode: 400,
                message: "Coupon has expired"
            };
        }

        if (subtotal < Number(coupon.min_order_amount || 0)) {
            throw {
                statusCode: 400,
                message:
                    "Your order amount has not yet reached the minimum purchase requirement of ₹" +
                    coupon.min_order_amount +
                    ". Please add more items to your cart to reach ₹" +
                    coupon.min_order_amount +
                    " and enjoy this coupon offer!"
            };
        }

        const discountValue = Number(coupon.discount_value);

        if (coupon.discount_type === "percentage") {

            discount = subtotal * discountValue / 100;

        } else if (coupon.discount_type === "flat") {

            discount = discountValue;

        } else {

            throw {
                statusCode: 400,
                message: "Invalid coupon discount configuration"
            };
        }

        // Maximum discount limit

        if (coupon.max_discount !== null) {
            discount = Math.min(
                discount,
                Number(coupon.max_discount)
            );
        }

        // Discount cannot exceed subtotal

        discount = Math.min(discount, subtotal);

        discount = Number(discount.toFixed(2));

        appliedCoupon = coupon.coupon_code;
    }

    // =================================
    // DELIVERY CHARGE
    // =================================

    let deliveryCharge = Number(
        settings.standard_delivery_charge || 0
    );

    let freeDeliveryApplied = false;

    if (Number(settings.free_delivery_enabled)) {

        const freeDeliveryMinimum =
            settings.free_delivery_minimum == null
                ? null
                : Number(settings.free_delivery_minimum);

        if (
            freeDeliveryMinimum !== null &&
            subtotal >= freeDeliveryMinimum
        ) {
            deliveryCharge = 0;
            freeDeliveryApplied = true;
        }
    }

    deliveryCharge = Number(deliveryCharge.toFixed(2));

    // =================================
    // COD CHARGE
    // =================================

    let codCharge = 0;

    if (
        paymentMethod === "cod" &&
        Number(settings.cod_charge_enabled)
    ) {
        codCharge = Number(settings.cod_charge || 0);
    }

    codCharge = Number(codCharge.toFixed(2));

    // =================================
    // FINAL TOTAL
    // =================================

    const total = Number(
        Math.max(
            0,
            subtotal + deliveryCharge + codCharge - discount
        ).toFixed(2)
    );

    // =================================
// CHECK PINCODE SERVICEABILITY
// =================================
let pincodeDetails = [];
if(deliveryPincode){
const [pincodeRows] = await pool.execute(
    `SELECT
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
     WHERE pincode = ?
     LIMIT 1`,
    [deliveryPincode]
);

if (!pincodeRows.length) {
    throw {
        statusCode: 400,
        message: "Sorry! We currently do not deliver to this pincode.Please Check avaiable pincode areas."
    };
}

const pincodeDetails = pincodeRows[0];

if (!Number(pincodeDetails.delivery_available)) {
    throw {
        statusCode: 400,
        message:
            pincodeDetails.delivery_note ||
            "Delivery is currently unavailable at this location."
    };
}
}
// =================================
// ESTIMATED DELIVERY DATE
// =================================
let   estimatedDeliveryDays =1;
if(pincodeDetails.length!==0){
  estimatedDeliveryDays = Number(
    pincodeDetails.estimated_delivery_days
);
} 


const estimatedDeliveryDate = new Date();

estimatedDeliveryDate.setHours(0, 0, 0, 0);

estimatedDeliveryDate.setDate(
    estimatedDeliveryDate.getDate() + estimatedDeliveryDays
);

const formattedDeliveryDate = [
    String(estimatedDeliveryDate.getDate()).padStart(2, "0"),    
    String(estimatedDeliveryDate.getMonth() + 1).padStart(2, "0"),
    estimatedDeliveryDate.getFullYear()
].join("-");

    // =================================
    // RETURN CHECKOUT SUMMARY
    // =================================

    return {

        user_id: Number(user_id),

        items: checkoutItems,

        item_count: checkoutItems.length,

        subtotal: subtotal,

        minimum_order_amount: minimumOrderAmount,

        maximum_order_amount: maximumOrderAmount,

        delivery_charge: deliveryCharge,

        free_delivery_applied: freeDeliveryApplied,

        cod_charge: codCharge,

        payment_method: paymentMethod,

        available_payment_methods: {
            cod: Boolean(Number(settings.allow_cod)),
            online: Boolean(Number(settings.allow_online_payment))
        },

        coupon_code: appliedCoupon,

        discount: discount,

        total: total,

estimated_delivery_days: estimatedDeliveryDays,

estimated_delivery_date: formattedDeliveryDate

    };
};

module.exports = {
    getCheckoutItems
};