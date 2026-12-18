
const service = require("./siteSettings.service");

function wrap(fn) {
    return (req, res, next) => {
        Promise.resolve(fn(req, res))
            .catch(next);
    };
}

function actor(req) {

    let user = req.body?.user;

    // GET requests: read user from header
    if (!user && req.headers["x-user-detail"]) {
        try {
            user = JSON.parse(
                decodeURIComponent(req.headers["x-user-detail"])
            );
        } catch (error) {
            user = {};
        }
    }
 

    const id = user?.id ?? user?.user_id;
    const role = String(user?.role || "").toLowerCase();

    if (!id || role !== "admin") {
        const error = new Error("Admin access required");
        error.status = 403;
        throw error;
    }

    return {
        id: Number(id),
        role
    };
}

function booleanValue(value) {
    return value === true || value === 1 || value === "1";
}

function validatePincode(data) {
    if (!/^\d{6}$/.test(String(data.pincode || ""))) {
        throw Object.assign(
            new Error("PIN code must contain exactly 6 digits"),
            { status: 400 }
        );
    }

    if (!data.city) {
        throw Object.assign(
            new Error("City is required"),
            { status: 400 }
        );
    }
}

function validateStore(data) {
    const required = [
        "store_name",
        "store_code",
        "address_line1",
        "city",
        "state",
        "pincode"
    ];

    for (const field of required) {
        if (!data[field]) {
            throw Object.assign(
                new Error(`${field} is required`),
                { status: 400 }
            );
        }
    }

    if (!/^\d{6}$/.test(String(data.pincode))) {
        throw Object.assign(
            new Error("Store PIN code must contain 6 digits"),
            { status: 400 }
        );
    }
}

/* SETTINGS */

exports.getSettings = wrap(async (req, res) => {
    actor(req);

    const data = await service.getSettings();

    res.json({
        success: true,
        data
    });
});

exports.updateSettings = wrap(async (req, res) => {
    const admin = actor(req);
    const data = req.body;

    const numericFields = [
        "standard_delivery_charge",
        "cod_charge",
        "minimum_order_amount"
    ];

    for (const field of numericFields) {
        if (Number(data[field]) < 0 || !Number.isFinite(Number(data[field]))) {
            throw Object.assign(
                new Error(`${field} must be a valid non-negative number`),
                { status: 400 }
            );
        }
    }

    if (
        data.maximum_order_amount !== null &&
        data.maximum_order_amount !== "" &&
        Number(data.maximum_order_amount) < Number(data.minimum_order_amount)
    ) {
        throw Object.assign(
            new Error("Maximum order amount must be greater than minimum order amount"),
            { status: 400 }
        );
    }

    const payload = {
        orders_enabled: booleanValue(data.orders_enabled) ? 1 : 0,

        standard_delivery_charge: Number(data.standard_delivery_charge),

        free_delivery_enabled: booleanValue(data.free_delivery_enabled) ? 1 : 0,
        free_delivery_minimum:
            data.free_delivery_minimum === "" ||
            data.free_delivery_minimum == null
                ? null
                : Number(data.free_delivery_minimum),

        cod_charge_enabled: booleanValue(data.cod_charge_enabled) ? 1 : 0,
        cod_charge: Number(data.cod_charge),

        minimum_order_amount: Number(data.minimum_order_amount),

        maximum_order_amount:
            data.maximum_order_amount === "" ||
            data.maximum_order_amount == null
                ? null
                : Number(data.maximum_order_amount),

        allow_cod: booleanValue(data.allow_cod) ? 1 : 0,
        allow_online_payment: booleanValue(data.allow_online_payment) ? 1 : 0
    };

    if (
        payload.free_delivery_enabled &&
        (payload.free_delivery_minimum == null ||
         payload.free_delivery_minimum < 0)
    ) {
        throw Object.assign(
            new Error("Free delivery threshold must be valid"),
            { status: 400 }
        );
    }

    if (!payload.allow_cod && !payload.allow_online_payment) {
        throw Object.assign(
            new Error("At least one payment method must be enabled"),
            { status: 400 }
        );
    }

    const result = await service.updateSettings(payload, admin);

    res.json({
        success: true,
        message: "Settings updated successfully",
        data: result
    });
});

/* PIN CODES */

exports.getPincodes = wrap(async (req, res) => {
    actor(req);

    const data = await service.getPincodes();

    res.json({
        success: true,
        data
    });
});

exports.createPincode = wrap(async (req, res) => {
    const admin = actor(req);

    validatePincode(req.body);

    const data = {
        ...req.body,
        delivery_available: booleanValue(req.body.delivery_available) ? 1 : 0,
        estimated_delivery_days: Number(req.body.estimated_delivery_days || 1)
    };

    const result = await service.createPincode(data, admin);

    res.status(201).json({
        success: true,
        message: "PIN code created",
        data: result
    });
});

exports.updatePincode = wrap(async (req, res) => {
    const admin = actor(req);

    validatePincode(req.body);

    const data = {
        ...req.body,
        delivery_available: booleanValue(req.body.delivery_available) ? 1 : 0,
        estimated_delivery_days: Number(req.body.estimated_delivery_days || 1)
    };

    const result = await service.updatePincode(
        req.params.id,
        data,
        admin
    );

    res.json({
        success: true,
        message: "PIN code updated",
        data: result
    });
});

exports.updatePincodeStatus = wrap(async (req, res) => {
    const admin = actor(req);

    const result = await service.updatePincodeStatus(
        req.params.id,
        booleanValue(req.body.delivery_available) ? 1 : 0,
        admin
    );

    res.json({
        success: true,
        message: "PIN code status updated",
        data: result
    });
});

exports.deletePincode = wrap(async (req, res) => {
    actor(req);

    await service.deletePincode(req.params.id);

    res.json({
        success: true,
        message: "PIN code deleted"
    });
});

/* STORES */

exports.getStores = wrap(async (req, res) => {
    actor(req);

    const data = await service.getStores();

    res.json({
        success: true,
        data
    });
});

exports.createStore = wrap(async (req, res) => {
    const admin = actor(req);

    validateStore(req.body);

    const result = await service.createStore(
        req.body,
        admin
    );

    res.status(201).json({
        success: true,
        message: "Store created",
        data: result
    });
});

exports.updateStore = wrap(async (req, res) => {
    const admin = actor(req);

    validateStore(req.body);

    const result = await service.updateStore(
        req.params.id,
        req.body,
        admin
    );

    res.json({
        success: true,
        message: "Store updated",
        data: result
    });
});

exports.updateStoreStatus = wrap(async (req, res) => {
    const admin = actor(req);

    const result = await service.updateStoreStatus(
        req.params.id,
        booleanValue(req.body.is_active) ? 1 : 0,
        admin
    );

    res.json({
        success: true,
        message: "Store status updated",
        data: result
    });
});

exports.setDefaultStore = wrap(async (req, res) => {
    const admin = actor(req);

    const result = await service.setDefaultStore(
        req.params.id,
        admin
    );

    res.json({
        success: true,
        message: "Default store updated",
        data: result
    });
});

exports.deleteStore = wrap(async (req, res) => {
    actor(req);

    await service.deleteStore(req.params.id);

    res.json({
        success: true,
        message: "Store deleted"
    });
});
