
sap.ui.define([
    "./BaseController",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/ui/core/format/NumberFormat",
    "sap/ui/core/BusyIndicator"
], function (
    BaseController,
    JSONModel,
    MessageBox,
    NumberFormat,
    BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSCustomerUI.controller.CustomerOrderDetails",
        {

            onInit: function () {
                this._bRetryPaymentInProgress = false;
this._bVerifyingRetryPayment = false;


                this._currencyFormat =
                    NumberFormat.getCurrencyInstance({
                        currencyCode: false
                    });

                var oModel = new JSONModel({
                    loading: false,
                    loaded: false,
                    hasError: false,
                    error: "",
                    order: {},
                    address: {},
                    items: [],
                    payments: [],
                    statusHistory: []
                });

                this.getView().setModel(oModel, "detail");

                this.getOwnerComponent()
                    .getRouter()
                    .getRoute("CustomerOrderDetails")
                    .attachPatternMatched(
                        this._onRouteMatched,
                        this
                    );
            },

            _onRouteMatched: function (oEvent) {
                this._bRetryPaymentInProgress = false;
this._bVerifyingRetryPayment = false;

                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

                var oArgs = oEvent.getParameter("arguments");

                this._orderId = oArgs.orderId;

                this._loadOrderDetails();
            },
   formatDateTime: function (value) {
    if (!value) return "";

    const date = new Date(value);

    if (isNaN(date.getTime())) return "";

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
},
            _loadOrderDetails: async function () {

                var oModel = this.getView().getModel("detail");

                oModel.setProperty("/loading", true);
                oModel.setProperty("/loaded", false);
                oModel.setProperty("/hasError", false);
                oModel.setProperty("/error", "");

                try {

                    var oCustomer = this.getSession()?.user;

                    if (!oCustomer || !oCustomer.id) {
                        throw new Error("Customer session not found.");
                    }

                    var response = await fetch(
                        "/api/orders/getOrderDetails",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                                "Accept": "application/json"
                            },
                            body: JSON.stringify({
                                user_id: oCustomer.id,
                                order_id: this._orderId
                            })
                        }
                    );

                    var result = await response.json();

                    if (!response.ok || !result.success) {
                        throw new Error(
                            result.message ||
                            "Unable to fetch order details."
                        );
                    }

                    var data = result.data;
                    var order = data.order || {};
                    var address = data.address || {};

                    var isOnlinePayment =
    String(order.payment_method || "").toLowerCase() === "online";

var isPaymentPending =
    ["payment_pending", "payment_failed"].includes(
        String(order.order_status || "").toLowerCase()
    );

var dueAmount = Number(order.payment_due_amount || 0);

order.canRetryPayment =
    isOnlinePayment &&
    isPaymentPending &&
    dueAmount > 0;

order.retryButtonText =
    order.order_status === "payment_failed"
        ? "Retry Payment"
        : "Pay Now";




                    order.delivery_date = this.formatDateTime(order.delivery_date);
                    order.expected_delivery_date = this.formatDateTime(order.expected_delivery_date);
                    order.statusText =
                        this._formatStatus(order.order_status);

                    order.statusState =
                        this._getStatusState(order.order_status);

                    order.statusIcon =
                        this._getStatusIcon(order.order_status);

                    order.paymentState =
                        order.payment_status === "paid" ?
                        "Success" :
                        order.payment_status === "failed" ?
                        "Error" : "Warning";

                    order.orderDateText =
                        this._formatDate(order.order_date);

                    order.subtotalText =
                        this._formatCurrency(order.subtotal);

                    order.discountText =
                        "- " + this._formatCurrency(
                            order.discount_amount
                        );

                    order.taxText =
                        this._formatCurrency(order.tax_amount);

                    order.deliveryText =
                        this._formatCurrency(order.delivery_charge);

                    order.grandTotalText =
                        this._formatCurrency(order.grand_total);

                    order.paidText =
                        this._formatCurrency(order.paid_amount);

                    order.dueText =
                        this._formatCurrency(order.payment_due_amount);

                    address.hasMap =
                        !!address.map_location_url;

                    var items = (data.items || []).map(function (item) {

                        item.quantityText =
                            "Quantity: " + item.quantity;

                        item.unitPriceText =
                            "Unit Price: " +
                            this._formatCurrency(item.unit_price);

                        item.lineTotalText =
                            this._formatCurrency(item.line_total);

                        return item;

                    }.bind(this));

                    var payments = (data.payments || []).map(
                        function (payment) {

                            payment.paymentState =
                                payment.transaction_status === "success" ?
                                "Success" :
                                payment.transaction_status === "failed" ?
                                "Error" : "Warning";

                            payment.amountText =
                                this._formatCurrency(payment.amount);

                            payment.completedText =
                                this._formatDate(payment.completed_at);

                            return payment;

                        }.bind(this)
                    );

                    var statusHistory =
                        (data.status_history || [])
                        .slice()
                        .reverse()
                        .map(function (history) {

                            history.newStatusText =
                                this._formatStatus(history.new_status);

                            history.changedDateText =
                                this._formatDate(history.created_at);

                            return history;

                        }.bind(this));

                    oModel.setProperty("/order", order);
                    oModel.setProperty("/address", address);
                    oModel.setProperty("/items", items);
                    oModel.setProperty("/payments", payments);
                    oModel.setProperty(
                        "/statusHistory",
                        statusHistory
                    );

                    oModel.setProperty("/loaded", true);

                } catch (error) {

                    oModel.setProperty("/hasError", true);
                    oModel.setProperty(
                        "/error",
                        error.message || "Something went wrong."
                    );

                    MessageBox.error(error.message);

                } finally {

                    oModel.setProperty("/loading", false);

                }
            },
            onRetryPayment: async function () {

                if (this._bRetryPaymentInProgress) {
                    return;
                }

                var oCustomer = this.getSession()?.user;

                if (!oCustomer || !oCustomer.id) {
                    MessageBox.error("Customer session not found.");
                    return;
                }

                this._bRetryPaymentInProgress = true;
                BusyIndicator.show(0);

                try {

                    // Step 1: Request a new Razorpay order from backend
                    var response = await fetch(
                        "/api/orders/retryPayment",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                                "Accept": "application/json"
                            },
                            body: JSON.stringify({
                                user_id: oCustomer.id,
                                order_id: this._orderId
                            })
                        }
                    );

                    var result = await response.json();

                    if (!response.ok || !result.success) {
                        throw new Error(
                            result.message || "Unable to start payment."
                        );
                    }

                    var oPaymentData = result.data;

                    if (
                        !oPaymentData ||
                        !oPaymentData.razorpay ||
                        !oPaymentData.payment_transaction_id
                    ) {
                        throw new Error(
                            "Payment details were not received from server."
                        );
                    }

                    // Step 2: Open Razorpay popup
                    BusyIndicator.hide();

                    this._openOrderRazorpayCheckout(oPaymentData);

                } catch (error) {

                    BusyIndicator.hide();

                    this._bRetryPaymentInProgress = false;

                    MessageBox.error(
                        error.message || "Unable to start payment."
                    );

                }
            },


            _openOrderRazorpayCheckout: function (oPaymentData) {

                if (typeof window.Razorpay !== "function") {

                    this._bRetryPaymentInProgress = false;

                    MessageBox.error(
                        "Razorpay Checkout is not loaded. Please refresh the page and try again."
                    );

                    return;
                }

                var oCustomer = this.getSession()?.user || {};
                var oRazorpayData = oPaymentData.razorpay;

                var that = this;

                var options = {

                    key: oRazorpayData.key,

                    amount: oRazorpayData.amount,

                    currency: oRazorpayData.currency || "INR",

                    name: "Breezee Dairy Farms",

                    description:
                        "Payment for Order " +
                        (oPaymentData.order_number || this._orderId),

                    order_id: oRazorpayData.razorpay_order_id,

                    prefill: {
                        name: oCustomer.full_name || "",
                        email: oCustomer.email || "",
                        contact: oCustomer.mobile || oCustomer.phone || ""
                    },

                    notes: {
                        order_id: String(this._orderId),
                        transaction_id: String(
                            oPaymentData.payment_transaction_id
                        )
                    },

                    theme: {
                        color: "#103B70"
                    },

                    handler: function (oPaymentResponse) {

                        that._verifyOrderRazorpayPayment(
                            oPaymentResponse,
                            oPaymentData
                        );
                    },

                    modal: {

                        ondismiss: function () {

                            that._bRetryPaymentInProgress = false;

                            MessageBox.warning(
                                "Payment was not completed. You can try again using the Pay Now button."
                            );
                        }
                    }
                };

                try {

                    var oRazorpay = new window.Razorpay(options);

                    oRazorpay.on("payment.failed", function (response) {

                        that._bRetryPaymentInProgress = false;

                        MessageBox.error(
                            response.error?.description ||
                            "Payment failed. Please try again."
                        );

                    });

                    oRazorpay.open();

                } catch (error) {

                    this._bRetryPaymentInProgress = false;

                    MessageBox.error(
                        error.message || "Unable to open Razorpay Checkout."
                    );
                }
            },


            _verifyOrderRazorpayPayment: async function (
                oPaymentResponse,
                oPaymentData
            ) {

                if (this._bVerifyingRetryPayment) {
                    return;
                }

                var oCustomer = this.getSession()?.user;

                if (!oCustomer || !oCustomer.id) {
                    MessageBox.error("Customer session not found.");
                    return;
                }

                this._bVerifyingRetryPayment = true;
                BusyIndicator.show(0);

                try {

                    // Step 3: Verify payment with backend
                    var response = await fetch(
                        "/api/orders/verifyPayment",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json",
                                "Accept": "application/json"
                            },
                            body: JSON.stringify({

                                user_id: oCustomer.id,

                                order_id: this._orderId,

                                transaction_id:
                                    oPaymentData.payment_transaction_id,

                                razorpay_order_id:
                                    oPaymentResponse.razorpay_order_id,

                                razorpay_payment_id:
                                    oPaymentResponse.razorpay_payment_id,

                                razorpay_signature:
                                    oPaymentResponse.razorpay_signature

                            })
                        }
                    );

                    var result = await response.json();

                    if (!response.ok || !result.success) {
                        throw new Error(
                            result.message || "Payment verification failed."
                        );
                    }

                    BusyIndicator.hide();

                    this._bVerifyingRetryPayment = false;
                    this._bRetryPaymentInProgress = false;

                    MessageBox.success(
                        "Your payment was successful!",
                        {
                            title: "Payment Successful",
                            onClose: function () {
                                this._loadOrderDetails();
                            }.bind(this)
                        }
                    );

                } catch (error) {

                    BusyIndicator.hide();

                    this._bVerifyingRetryPayment = false;
                    this._bRetryPaymentInProgress = false;

                    MessageBox.error(
                        error.message ||
                        "Payment verification failed. Please refresh your order details."
                    );

                    this._loadOrderDetails();

                }
            },
            _formatCurrency: function (value) {

                return this._currencyFormat.format(
                    Number(value || 0),
                    "INR"
                );
            },

            _formatStatus: function (status) {

                return (status || "")
                    .split("_")
                    .map(function (word) {
                        return word.charAt(0).toUpperCase() +
                            word.slice(1);
                    })
                    .join(" ");
            },

            _formatDate: function (value) {

                if (!value) {
                    return "Not available";
                }

                var date = new Date(value);

                if (isNaN(date.getTime())) {
                    return "Not available";
                }

                return date.toLocaleString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit"
                });
            },

            _getStatusState: function (status) {

                var states = {
                    order_placed: "Information",
                    confirmed: "Information",
                    processing: "Warning",
                    shipped: "Information",
                    out_for_delivery: "Warning",
                    delivered: "Success",
                    cancelled: "Error",
                    returned: "Error"
                };

                return states[status] || "None";
            },

            _getStatusIcon: function (status) {

                var icons = {
                    order_placed: "sap-icon://cart",
                    confirmed: "sap-icon://accept",
                    processing: "sap-icon://synchronize",
                    shipped: "sap-icon://shipping-status",
                    out_for_delivery: "sap-icon://delivery",
                    delivered: "sap-icon://complete",
                    cancelled: "sap-icon://decline",
                    returned: "sap-icon://undo"
                };

                return icons[status] ||
                    "sap-icon://information";
            },

            onOpenMap: function () {

                var address = this.getView()
                    .getModel("detail")
                    .getProperty("/address");

                if (address.map_location_url) {

                    window.open(
                        address.map_location_url,
                        "_blank"
                    );
                }
            },

            onRefresh: function () {
                this._loadOrderDetails();
            },

            onNavBack: function () {

                var router = this.getOwnerComponent().getRouter();

                router.navTo("customerOrders");
            },

            onExit: function () {

                var route = this.getOwnerComponent()
                    .getRouter()
                    .getRoute("customerOrders");

                if (route) {
                    route.detachPatternMatched(
                        this._onRouteMatched,
                        this
                    );
                }
            }

        }
    );
});
