
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/Dialog",
    "sap/m/Label",
    "sap/m/Input",
    "sap/m/TextArea",
    "sap/m/Button",
    "./formatter/formatter",
    'sap/ui/core/BusyIndicator'
], function (BaseController,
    Controller,
    JSONModel,
    MessageBox,
    Dialog,
    Label,
    Input,
    TextArea,
    Button, formatter, BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.AdminOrderDetails",
        {
            formatter: formatter,
            onInit: function () {
                this.getView().setModel(
                    new JSONModel({
                        order: {},
                        assignments: [],
                        deliveryHistory: [],
                        statusHistory: [],
                        codCollections: [],
                        settlementHistory: [],
                        paymentTransactions: [],
                        refunds: [],
                        codCollected: 0
                    }),
                    "order"
                );


                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("AdminOrderDetails").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched: function (event) {
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                this.getView().setModel(
                    new JSONModel({
                        order: {},
                        assignments: [],
                        deliveryHistory: [],
                        statusHistory: [],
                        codCollections: [],
                        settlementHistory: [],
                        paymentTransactions: [],
                        refunds: [],
                        codCollected: 0
                    }),
                    "order"
                );

                const id = event.getParameter("arguments").id;

                this._orderId = id;
                this._loadDetails(id);
            },

            /* ===============================
               LOAD ORDER DETAILS
            =============================== */

            _loadDetails: async function (id) {
                try {
                    BusyIndicator.show()
                    const response = await fetch(
                        "/api/manage-order-cash/admin/orders/" +
                        encodeURIComponent(id),
                        {
                            method: "GET",
                            headers: {
                                "Content-Type": "application/json"
                            },
                            credentials: "include"
                        }
                    );

                    const result = await response.json();
                    BusyIndicator.hide()

                    if (!response.ok || result.success === false) {
                        throw new Error(
                            result.message ||
                            "Unable to load order details"
                        );
                    }

                    const data = result.data || result;

                    const collections =
                        data.codCollections || [];

                    const codCollected = collections.reduce(
                        function (sum, item) {
                            return sum + Number(
                                item.collected_amount || 0
                            );
                        },
                        0
                    );


                    const order = data.order || {};
                    const orderStatus = String(
                        order.order_status || ""
                    ).toLowerCase();

                    const paymentStatus = String(
                        order.payment_status || ""
                    ).toLowerCase();

                    const refunds = data.refunds || [];
                    const refundStatus = String(
                        refunds[0]?.refund_status || ""
                    ).toLowerCase();

                    const acceptedPaymentStatuses = [
                        "paid",
                        "completed",
                        "success",
                        "successful"
                    ];

                    const restrictedStatuses = [
                        "delivered",
                        "cancelled",
                        "returned",
                        "return_initiated",
                        "refund_initiated",
                        "refunded"
                    ];

                    const showRefundPanel = [
                        "cancelled",
                        "return_initiated",
                        "returned",
                        "delivered",
                        "refund_initiated",
                        "refunded"
                    ].includes(orderStatus);

                    const canRefund =
                        orderStatus === "cancelled" &&
                        acceptedPaymentStatuses.includes(paymentStatus);

                    this.getView()
                        .getModel("order")
                        .setData({
                            order: order,
                            assignments: data.assignments || [],
                            deliveryHistory: data.deliveryHistory || [],
                            statusHistory: data.statusHistory || [],
                            codCollections: collections,
                            settlementHistory: data.settlementHistory || [],
                            paymentTransactions: data.paymentTransactions || [],
                            refunds: refunds,
                            codCollected: codCollected,

                            canCancel: !restrictedStatuses.includes(orderStatus),
                            canAssign: !restrictedStatuses.includes(orderStatus),

                            showRefundPanel: showRefundPanel,

                            canRefundProcessing:
                                canRefund && refundStatus === "pending",

                            canRefundSuccess:
                                canRefund && refundStatus === "processing",

                            refundDone:
                                refundStatus === "refunded"
                        });

                } catch (error) {
                    BusyIndicator.hide()
                    MessageBox.error(error.message);
                }
            },

            onRefresh: function () {
                if (this._orderId) {
                    this._loadDetails(this._orderId);
                }
            },

            onNavBack: function () {
                this.getOwnerComponent()
                    .getRouter()
                    .navTo("AdminViewOrders", {}, true);
            },

            /* ===============================
               CANCEL ORDER
            =============================== */

            onCancelOrder: function () {
                const order = this.getView()
                    .getModel("order")
                    .getProperty("/order");

                const status = String(
                    order.order_status || ""
                ).toLowerCase();

                const blockedStatuses = [
                    "delivered",
                    "cancelled",
                    "returned",
                    "return_initiated",
                    "refund_initiated",
                    "refunded"
                ];

                if (blockedStatuses.includes(status)) {
                    MessageBox.warning(
                        "This order cannot be cancelled in its current status."
                    );
                    return;
                }

                const reasonInput = new TextArea({
                    width: "100%",
                    rows: 4,
                    placeholder: "Enter cancellation reason"
                });

                const dialog = new Dialog({
                    title: "Cancel Order",
                    contentWidth: "30rem",
                    content: [
                        new Label({
                            text: "Cancellation Reason",
                            required: true
                        }),
                        reasonInput
                    ],
                    beginButton: new Button({
                        text: "Cancel Order",
                        type: "Negative",
                        press: async function () {
                            const reason = reasonInput
                                .getValue()
                                .trim();

                            if (!reason) {
                                MessageBox.warning(
                                    "Cancellation reason is required."
                                );
                                return;
                            }

                            dialog.close();

                            await this._cancelOrderRequest(
                                order.id,
                                reason
                            );
                        }.bind(this)
                    }),
                    endButton: new Button({
                        text: "Close",
                        press: function () {
                            dialog.close();
                        }
                    }),
                    afterClose: function () {
                        dialog.destroy();
                    }
                });

                dialog.open();
            },

            _cancelOrderRequest: async function (
                orderId,
                reason
            ) {
                try {
                    const userDetail = this.getSession()?.user;

                    const response = await fetch(
                        "/api/manage-order-cash/admin/orders/" +
                        encodeURIComponent(orderId) +
                        "/cancel",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json"
                            },
                            credentials: "include",
                            body: JSON.stringify({
                                userDetail: userDetail,
                                reason: reason
                            })
                        }
                    );

                    const result = await response.json();

                    if (!response.ok ||
                        result.success === false) {
                        throw new Error(
                            result.message ||
                            "Order cancellation failed"
                        );
                    }

                    MessageBox.success(
                        result.message ||
                        "Order cancelled successfully",
                        {
                            onClose: function () {
                                this._loadDetails(orderId);
                            }.bind(this)
                        }
                    );

                } catch (error) {
                    MessageBox.error(error.message);
                }
            },

            /* ===============================
               ASSIGN DELIVERY PERSON
            =============================== */

            onAssignDelivery: function () {
                const order = this.getView()
                    .getModel("order")
                    .getProperty("/order");

                const status = String(
                    order.order_status || ""
                ).toLowerCase();

                const blockedStatuses = [
                    "delivered",
                    "cancelled",
                    "returned",
                    "return_initiated",
                    "refund_initiated",
                    "refunded"
                ];

                if (blockedStatuses.includes(status)) {
                    MessageBox.warning(
                        "Delivery assignment is not allowed for this order status."
                    );
                    return;
                }

                const personInput = new Input({
                    type: "Number",
                    placeholder: "Enter delivery person ID"
                });

                const remarksInput = new TextArea({
                    rows: 3,
                    width: "100%",
                    placeholder: "Assignment / reassignment reason"
                });

                const dialog = new Dialog({
                    title: "Assign Delivery Person",
                    contentWidth: "30rem",
                    content: [
                        new Label({
                            text: "Delivery Person ID",
                            required: true
                        }),
                        personInput,
                        new Label({
                            text: "Remarks"
                        }),
                        remarksInput
                    ],
                    beginButton: new Button({
                        text: "Assign",
                        type: "Emphasized",
                        press: async function () {
                            const personId = personInput
                                .getValue()
                                .trim();

                            const remarks = remarksInput
                                .getValue()
                                .trim();

                            if (!personId ||
                                Number(personId) <= 0) {
                                MessageBox.warning(
                                    "Enter a valid delivery person ID."
                                );
                                return;
                            }

                            dialog.close();

                            await this._assignDeliveryRequest(
                                order.id,
                                personId,
                                remarks
                            );
                        }.bind(this)
                    }),
                    endButton: new Button({
                        text: "Close",
                        press: function () {
                            dialog.close();
                        }
                    }),
                    afterClose: function () {
                        dialog.destroy();
                    }
                });

                dialog.open();
            },

            _assignDeliveryRequest: async function (
                orderId,
                deliveryPersonId,
                remarks
            ) {
                try {
                    const userDetail = this.getSession()?.user;

                    const response = await fetch(
                        "/api/manage-order-cash/admin/orders/" +
                        encodeURIComponent(orderId) +
                        "/assign",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json"
                            },
                            credentials: "include",
                            body: JSON.stringify({
                                userDetail: userDetail,
                                deliveryPersonId: deliveryPersonId,
                                remarks: remarks
                            })
                        }
                    );

                    const result = await response.json();

                    if (!response.ok ||
                        result.success === false) {
                        throw new Error(
                            result.message ||
                            "Assignment failed"
                        );
                    }

                    MessageBox.success(
                        result.message ||
                        "Delivery person assigned successfully",
                        {
                            onClose: function () {
                                this._loadDetails(orderId);
                            }.bind(this)
                        }
                    );

                } catch (error) {
                    MessageBox.error(error.message);
                }
            },

            /* ===============================
               PAYMENT INSPECTION
            =============================== */

            onInspectPayment: function () {
                const model = this.getView()
                    .getModel("order");

                const order = model.getProperty("/order");

                const totalCollected = Number(
                    model.getProperty("/codCollected") || 0
                );

                MessageBox.information(
                    "Payment Method: " +
                    (order.payment_method || "N/A") +
                    "\nPayment Status: " +
                    (order.payment_status || "N/A") +
                    "\nTotal Amount: ₹" +
                    (order.grand_total || 0) +
                    "\nCOD Amount: ₹" +
                    (order.cod_amount || 0) +
                    "\nCollected: ₹" +
                    totalCollected +
                    "\nPayment Received: ₹" +
                    (order.payment_received_amount || 0) +
                    "\nPayment Due: ₹" +
                    (order.payment_due_amount || 0),
                    {
                        title: "Payment Inspection"
                    }
                );
            },

            /* ===============================
               REFUND ACTIONS
            =============================== */

            onRefundProcessing: function () {
                this._updateRefundStatus("processing");
            },

            onRefundSuccess: function () {
                this._updateRefundStatus("refunded");
            },

            _updateRefundStatus: async function (
                refundStatus
            ) {
                const model = this.getView()
                    .getModel("order");

                const order = model.getProperty("/order");

                const orderStatus = String(
                    order.order_status || ""
                ).toLowerCase();

                const paymentStatus = String(
                    order.payment_status || ""
                ).toLowerCase();

                const acceptedPaymentStatuses = [
                    "paid",
                    "completed",
                    "success",
                    "successful"
                ];

                if (orderStatus !== "cancelled") {
                    MessageBox.warning(
                        "Refund actions are available only for cancelled orders."
                    );
                    return;
                }

                if (!acceptedPaymentStatuses.includes(
                    paymentStatus
                )) {
                    MessageBox.warning(
                        "Refund actions are available only when payment has been received."
                    );
                    return;
                }

                const refunds = model.getProperty("/refunds") || [];

                const refund = refunds.find(function (item) {
                    return item.refund_status === "pending" ||
                        item.refund_status === "processing";
                }) || refunds[0];

                if (!refund || !refund.id) {
                    MessageBox.error(
                        "Refund record not found."
                    );
                    return;
                }

                if (refundStatus === "processing") {
                    if (refund.refund_status !== "pending") {
                        MessageBox.warning(
                            "Only pending refunds can be marked as processing."
                        );
                        return;
                    }

                    await this._submitRefundStatus(
                        refund.id,
                        "processing",
                        null,
                        null,
                        "Refund processing started by Admin"
                    );

                    return;
                }

                if (refundStatus === "refunded") {
                    if (refund.refund_status !== "processing") {
                        MessageBox.warning(
                            "Only processing refunds can be confirmed."
                        );
                        return;
                    }

                    const referenceInput = new Input({
                        placeholder: "Enter refund reference",
                        width: "100%"
                    });

                    const methodInput = new Input({
                        placeholder: "UPI / Bank / Original Payment",
                        width: "100%"
                    });

                    const remarksInput = new TextArea({
                        rows: 2,
                        width: "100%",
                        placeholder: "Refund confirmation remarks"
                    });

                    const dialog = new Dialog({
                        title: "Confirm Refund",
                        contentWidth: "30rem",
                        content: [
                            new Label({
                                text: "Refund Reference",
                                required: true
                            }),
                            referenceInput,
                            new Label({
                                text: "Refund Method"
                            }),
                            methodInput,
                            new Label({
                                text: "Remarks"
                            }),
                            remarksInput
                        ],
                        beginButton: new Button({
                            text: "Confirm Refund",
                            type: "Accept",
                            press: async function () {
                                const reference =
                                    referenceInput.getValue().trim();

                                const method =
                                    methodInput.getValue().trim();

                                const remarks =
                                    remarksInput.getValue().trim();

                                if (!reference) {
                                    MessageBox.warning(
                                        "Refund reference is required."
                                    );
                                    return;
                                }

                                dialog.close();

                                await this._submitRefundStatus(
                                    refund.id,
                                    "refunded",
                                    reference,
                                    method,
                                    remarks
                                );
                            }.bind(this)
                        }),
                        endButton: new Button({
                            text: "Close",
                            press: function () {
                                dialog.close();
                            }
                        }),
                        afterClose: function () {
                            dialog.destroy();
                        }
                    });

                    dialog.open();
                }
            },

            _submitRefundStatus: async function (
                refundId,
                refundStatus,
                refundReference,
                refundMethod,
                remarks
            ) {
                try {
                    const response = await fetch(
                        "/api/manage-order-cash/admin/refunds/" +
                        encodeURIComponent(refundId) +
                        "/status",
                        {
                            method: "POST",
                            headers: {
                                "Content-Type": "application/json"
                            },
                            credentials: "include",
                            body: JSON.stringify({
                                refundStatus: refundStatus,
                                refundReference: refundReference,
                                refundMethod: refundMethod,
                                remarks: remarks
                            })
                        }
                    );

                    const data = await response.json();

                    if (!response.ok ||
                        data.success === false) {
                        throw new Error(
                            data.message ||
                            "Unable to update refund"
                        );
                    }

                    MessageBox.success(
                        data.message ||
                        "Refund status updated successfully",
                        {
                            onClose: function () {
                                this._loadDetails(this._orderId);
                            }.bind(this)
                        }
                    );

                } catch (error) {
                    MessageBox.error(
                        error.message ||
                        "Unable to update refund status"
                    );
                }
            }

        }
    );
});
