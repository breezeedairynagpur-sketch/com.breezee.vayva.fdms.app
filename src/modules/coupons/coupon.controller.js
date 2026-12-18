// coupon.controller.js

const service = require("./coupon.service");

// Reuse the wrap helper from your existing controller pattern
const wrap = fn => async (req, res) => {
    try {
        const data = await fn(req);

        res.status(200).json({
            success: true,
            data
        });

    } catch (err) {
        res.status(err.status || 500).json({
            success: false,
            message: err.message || 'Internal server error'
        });
    }
};
exports.getAdminCoupons = wrap(req => {
    return service.getAdminCoupons(req.query);
});

exports.getAdminCouponById = wrap(req => {
    return service.getAdminCouponById(req.params.id);
});

exports.createAdminCoupon = wrap(req => {
    return service.createAdminCoupon(req.body);
});

exports.updateAdminCoupon = wrap(req => {
    return service.updateAdminCoupon(
        req.params.id,
        req.body
    );
});

exports.toggleAdminCouponStatus = wrap(req => {
    return service.toggleAdminCouponStatus(
        req.params.id,
        req.body.status
    );
});

exports.deleteAdminCoupon = wrap(req => {
    return service.deleteAdminCoupon(req.params.id);
});

exports.getAdminCouponHistory = wrap(req => {
    return service.getAdminCouponHistory(
        req.params.id,
        req.query
    );
});

exports.validateCoupon = wrap(req => {
    return service.validateCoupon(req.body);
}); 

// Retry Razorpay Payment
exports.retryPayment = async (req, res) => {
    try {
        const result = await service.retryPayment(
            req.body,
            req.user?.id
        );

        return res.status(200).json({
            success: true,
            message: "Payment retry initialized successfully",
            data: result
        });

    } catch (error) {

        console.error("Retry payment error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Unable to retry payment"
        });
    }
};