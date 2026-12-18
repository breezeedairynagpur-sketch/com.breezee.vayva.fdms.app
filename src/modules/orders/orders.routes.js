
const express = require("express");
const router = express.Router();

const controller = require("./orders.controller");

// Place order
router.post("/placeOrder", controller.placeOrder);

// Online payment callbacks
router.post("/paymentSuccess", controller.paymentSuccess);
router.post("/paymentFailed", controller.paymentFailed);

// Get order details
router.post("/getOrderDetails", controller.getOrderDetails);
// Get all customer orders
router.post("/getCustomerOrders", controller.getCustomerOrders);

// Manager - Get all orders
router.post("/manager/getAllOrders", controller.getAllOrders);
router.put(
    "/manager/orders/update-status",
    controller.updateOrderStatus
);

router.put(
    "/manager/orders/assign-delivery",
    controller.assignDeliveryPerson
);


// =====================================================
// RAZORPAY PAYMENT
// =====================================================

router.post(
    "/verifyPayment",
    controller.verifyRazorpayPayment
);

router.post("/retryPayment", controller.retryPayment);
module.exports = router;
