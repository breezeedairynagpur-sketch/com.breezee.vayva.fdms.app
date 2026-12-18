
sap.ui.define([
    "./BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/core/Fragment",
    "sap/ui/core/format/NumberFormat"
], function (BaseController,
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,
    Fragment,
    NumberFormat
) {
    "use strict";

    return BaseController.extend("vayvaFDMSCustomerUI.controller.CustomerOrders", {

        onInit: function () {
            
                this.oCustomer = this.getSession()?.user;
             
              
            var oRouter = this.getOwnerComponent().getRouter();

            var oRoute = oRouter.getRoute("customerOrders");

            oRoute.attachPatternMatched(
                this._onRouteMatched,
                this
            );

        },
        _onRouteMatched: async function (oEvent) {

             let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

              this._oCurrencyFormat = NumberFormat.getCurrencyInstance({
                currencyCode: false
            });

            var oModel = new JSONModel({
                orders: [],
                totalOrders: 0,
                totalOrdersText: "0 Orders",
                loading: false,
                empty: false,
                hasOrders: false,
                hasError: false,
                error: ""
            });

            this.getView().setModel(oModel, "orders");

            this._loadOrders();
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

        _loadOrders: function () {
            var that = this;
            var oModel = this.getView().getModel("orders");

            oModel.setProperty("/loading", true);
            oModel.setProperty("/hasError", false);
            oModel.setProperty("/error", "");
            oModel.setProperty("/empty", false);
            oModel.setProperty("/hasOrders", false);

            fetch("/api/orders/getCustomerOrders", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    customer_id: this.oCustomer.id
                })
            })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error("Unable to fetch orders.");
                }
                return response.json();
            })
            .then(function (result) {

                if (!result.success) {
                    throw new Error(
                        result.message || "Failed to load orders."
                    );
                }

                var aOrders = result.data.orders || [];

                aOrders = aOrders.map(function (order) {

                    var sStatus = order.order_status || "";

                    order.statusText = that._formatStatus(sStatus);
                    order.statusState = that._getStatusState(sStatus);
                    order.statusIcon = that._getStatusIcon(sStatus);
                    order.delivery_date = that.formatDateTime(order.delivery_date);
                    order.expected_delivery_date = that.formatDateTime(order.expected_delivery_date);

                    order.paymentState =
                        order.payment_status === "paid" ?
                        "Success" :
                        order.payment_status === "failed" ?
                        "Error" : "Warning";

                    order.totalText = that._formatCurrency(
                        order.grand_total
                    );

                    order.itemCountText =
                        (order.items || []).reduce(function (total, item) {
                            return total + Number(item.quantity || 0);
                        }, 0) + " Items";

                    return order;
                });

                oModel.setProperty("/orders", aOrders);
                oModel.setProperty(
                    "/totalOrders",
                    result.data.total_orders || aOrders.length
                );

                oModel.setProperty(
                    "/totalOrdersText",
                    (result.data.total_orders || aOrders.length) +
                    " Orders"
                );

                oModel.setProperty("/hasOrders", aOrders.length > 0);
                oModel.setProperty("/empty", aOrders.length === 0);

            })
            .catch(function (error) {

                oModel.setProperty("/hasError", true);
                oModel.setProperty(
                    "/error",
                    error.message || "Something went wrong."
                );

                oModel.setProperty("/empty", false);
                MessageBox.error(error.message);

            })
            .finally(function () {
                oModel.setProperty("/loading", false);
            });
        },

        _formatCurrency: function (value) {
            return this._oCurrencyFormat.format(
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

        _getStatusState: function (status) {
            var mStates = {
                order_placed: "Information",
                confirmed: "Information",
                processing: "Warning",
                shipped: "Information",
                out_for_delivery: "Warning",
                delivered: "Success",
                cancelled: "Error",
                returned: "Error"
            };

            return mStates[status] || "None";
        },

        _getStatusIcon: function (status) {
            var mIcons = {
                order_placed: "sap-icon://cart",
                confirmed: "sap-icon://accept",
                processing: "sap-icon://synchronize",
                shipped: "sap-icon://shipping-status",
                out_for_delivery: "sap-icon://delivery",
                delivered: "sap-icon://complete",
                cancelled: "sap-icon://decline",
                returned: "sap-icon://undo"
            };

            return mIcons[status] || "sap-icon://information";
        },

        onRefresh: function () {
            this._loadOrders();
        },


 


onViewOrder: function (oEvent) {

    var oContext = oEvent.getSource()
        .getBindingContext("orders");

    if (!oContext) {
        return;
    }

    var oOrder = oContext.getObject();

    this.getOwnerComponent()
        .getRouter()
        .navTo("CustomerOrderDetails", {
            orderId: oOrder.id
        });

},



 


        

        formatCurrency: function (value) {
            return this._formatCurrency(value);
        },

        formatStatus: function (value) {
            return this._formatStatus(value);
        },

        

        onNavBack: function () {
                this.getOwnerComponent().getRouter().navTo("home");
            
        },

        onExit: function () {
            if (this._oOrderDialog) {
                this._oOrderDialog.destroy();
                this._oOrderDialog = null;
            }
        }

    });
});
