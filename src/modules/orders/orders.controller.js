
const service = require("./orders.service");

const placeOrder = async (req, res) => {
    try {
        const result = await service.placeOrder(req.body);

        return res.status(201).json({
            success: true,
            message: result.message,
            data: result.data
        });

    } catch (error) {
        console.error("Place order error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to place order"
        });
    }
};


const paymentSuccess = async (req, res) => {
    try {
        const result = await service.paymentSuccess(
            req.body,
            req.headers["x-payment-callback-secret"]
        );

        return res.status(200).json({
            success: true,
            message: "Payment completed successfully",
            data: result
        });

    } catch (error) {
        console.error("Payment success error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Payment update failed"
        });
    }
};


const paymentFailed = async (req, res) => {
    try {
        const result = await service.paymentFailed(
            req.body,
            req.headers["x-payment-callback-secret"]
        );

        return res.status(200).json({
            success: true,
            message: "Payment failure updated successfully",
            data: result
        });

    } catch (error) {
        console.error("Payment failed error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Payment failure update failed"
        });
    }
};


const getOrderDetails = async (req, res) => {
    try {
        const result = await service.getOrderDetails(req.body);

        return res.status(200).json({
            success: true,
            message: "Order details fetched successfully",
            data: result
        });

    } catch (error) {
        console.error("Get order details error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to fetch order details"
        });
    }
};
const getCustomerOrders = async (req, res) => {
    try {
        const result = await service.getCustomerOrders(req.body);

        return res.status(200).json({
            success: true,
            message: "Customer orders fetched successfully",
            data: result
        });

    } catch (error) {
        console.error("Get customer orders error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to fetch customer orders"
        });
    }
};


// =====================================================
// MANAGER - GET ALL ORDERS
// =====================================================

const getAllOrders = async (req, res) => {
    try {
        const result = await service.getAllOrders();

        return res.status(200).json({
            success: true,
            message: "All orders fetched successfully",
            data: result
        });

    } catch (error) {
        console.error("Get all orders error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to fetch all orders"
        });
    }
};

// =====================================================
// MANAGER - UPDATE ORDER STATUS
// =====================================================

const updateOrderStatus = async (req, res) => {
    try {

        const result = await service.updateOrderStatus(
            req.body,
            {
                id: req.user?.id || null,
                role: req.user?.role || "manager"
            }
        );

        return res.status(200).json({
            success: true,
            message: result.message,
            data: result.data
        });

    } catch (error) {

        console.error("Update order status error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to update order status"
        });
    }
};


// =====================================================
// MANAGER - ASSIGN DELIVERY PERSON
// =====================================================

const assignDeliveryPerson = async (req, res) => {
    try { 
        const result = await service.assignDeliveryPerson(
            req.body,
            {
                id: req.body.user?.id || null,
                role: req.body.user?.role || "manager"
            }
        );

        return res.status(200).json({
            success: true,
            message: result.message,
            data: result.data
        });

    } catch (error) {

        console.error("Assign delivery person error:", error);

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message || "Failed to assign delivery person"
        });
    }
};



// =====================================================
// RAZORPAY PAYMENT VERIFICATION
// =====================================================

const verifyRazorpayPayment = async (req, res) => {

    try {

        const result = await service.verifyRazorpayPayment(
            req.body,
    req.body?.user_id

        );

        return res.status(200).json({
            success: true,
            message: "Razorpay payment verified successfully",
            data: result
        });

    } catch (error) {

        console.error(
            "Razorpay payment verification error:",
            error
        );

        return res.status(error.statusCode || 500).json({
            success: false,
            message: error.message ||
                "Razorpay payment verification failed"
        });
    }
};

const retryPayment = async (req, res) => {

    try {

        const result = await service.retryPayment(
            req.body,
            req.body?.user_id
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

module.exports = {
    placeOrder,
    paymentSuccess,
    paymentFailed,
    getOrderDetails,
    getCustomerOrders ,

     // NEW MANAGER SERVICES
    updateOrderStatus,
    assignDeliveryPerson,
    getAllOrders,
    verifyRazorpayPayment,retryPayment
};
