
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "./formatter/formatter", 
    'sap/ui/core/BusyIndicator'
], function (BaseController,Controller, JSONModel, MessageToast, MessageBox,formatter,BusyIndicator) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.AdminViewOrders",
        {
  // Formatter Start
  formatter:formatter,
   
_formatStatus: function (sStatus) {
    var mStatus = {
                order_placed: "Order Placed",
                payment_pending: "Payment Pending",
                payment_failed: "Payment Failed",
                confirmed: "Confirmed",
                rejected: "Rejected",
                processing: "Processing",
                ready_for_dispatch: "Ready for Dispatch",
                assigned: "Assigned",
                accepted: "Accepted",
                picked_up: "Picked Up",
                out_for_delivery: "Out for Delivery",
                delivery_attempted: "Delivery Attempted",
                rescheduled: "Rescheduled",
                cancelled: "Cancelled",
                refund_initiated: "Refund Initiated",
                refunded: "Refunded"
            };

            return mStatus[sStatus] ||
                sStatus.replace(/_/g, " ").replace(/\b\w/g, function (c) {
                    return c.toUpperCase();
                });
        },
_getStatusState: function (status) {
    var mStates = {
        order_placed: "Information",
        confirmed: "Information",
        processing: "Warning",
        ready_for_dispatch: "Warning",
        assigned: "Information",
        accepted: "Information",
        picked_up: "Warning",
        shipped: "Information",
        out_for_delivery: "Warning",
        delivered: "Success",
        cancelled: "Error",
        returned: "Error"
    };
    return mStates[status] || "Information";
},

_getStatusIcon: function (status) {
    var mIcons = {
        order_placed: "sap-icon://cart",
        confirmed: "sap-icon://accept",
        processing: "sap-icon://synchronize",
        ready_for_dispatch: "sap-icon://shipping-status",
        assigned: "sap-icon://employee",
        accepted: "sap-icon://accept",
        picked_up: "sap-icon://shipping-status",
        shipped: "sap-icon://shipping-status",
        out_for_delivery: "sap-icon://journey-arrive",
        delivered: "sap-icon://complete",
        cancelled: "sap-icon://decline",
        returned: "sap-icon://undo"
    };

    return mIcons[status] || "sap-icon://information";
}
,
            // Formatter End
            onInit: function () {
                this._search = "";
                this._status = "";
                this._paymentMethod = "";

                this.getView().setModel(
                    new JSONModel({
                        orders: [],
                        ordersCount: 0,
                        status: "",
                        paymentMethod: ""
                    }),
                    "viewModel"
                );

            let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("AdminViewOrders").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                 this._search = "";
                this._status = "";
                this._paymentMethod = "";

                this.getView().setModel(
                    new JSONModel({
                        orders: [],
                        ordersCount: 0,
                        status: "",
                        paymentMethod: ""
                    }),
                    "viewModel"
                );
                this._loadOrders();

            },

            _getUser: function () {
                return JSON.parse(
                    localStorage.getItem("userDetail") || "{}"
                );
            },

            _loadOrders: async function () {
                try {
                    const params = new URLSearchParams();

                    if (this._search) {
                        params.append("search", this._search);
                    }

                    if (this._status) {
                        params.append("status", this._status);
                    }

                    if (this._paymentMethod) {
                        params.append("paymentMethod", this._paymentMethod);
                    }

                    const url =
                        "/api/manage-order-cash/admin/orders?" +
                        params.toString();
                    BusyIndicator.show(1)
                    const response = await fetch(url, {
                        method: "GET",
                        headers: {
                            "Content-Type": "application/json"
                        }
                    });

                    const result = await response.json();
                    BusyIndicator.hide(1)

                    if (!response.ok || result.success === false) {
                        throw new Error(
                            result.message || "Unable to load orders"
                        );
                    }

                    const data = Array.isArray(result)
                        ? result
                        : (result.data || result.orders || []);

                    const model = this.getView().getModel("viewModel");

                    model.setProperty("/orders", data);
                    model.setProperty("/ordersCount", data.length);

                } catch (error) {
                    BusyIndicator.hide(1)
                    MessageBox.error(error.message);
                }
            },

            onSearch: function (event) {
                this._search = event.getParameter("newValue") || "";
                this._loadOrders();
            },

            onFilterChange: function () {
                const model = this.getView().getModel("viewModel");

                this._status = model.getProperty("/status") || "";
                this._paymentMethod =
                    model.getProperty("/paymentMethod") || "";

                this._loadOrders();
            },

            onRefresh: function () {
                this._loadOrders();
                MessageToast.show("Orders refreshed");
            },

            onOrderPress: function (event) {
                const item = event.getSource();
                const context = item.getBindingContext("viewModel");
                const order = context.getObject();

                this.getOwnerComponent().getRouter().navTo(
                    "AdminOrderDetails",
                    {
                        id: order.id
                    }
                );
            },

            onNavBack: function () {
                history.go(-1);
            }

        }
    );
});
