sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    'sap/ui/core/BusyIndicator',
      "./formatter/formatter"
], function (BaseController,
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,BusyIndicator,formatter
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.Home",
        {
            formatter:formatter,
            // Formatter Start
            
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

               

                

                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("admin").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                 this.getView().setModel(
                    new JSONModel({
                        overview: {
                            totalUsers: 0,
                            totalOrders: 0,
                            activeOrders: 0,
                            deliveredOrders: 0,
                            onlinePayments: 0,
                            codCollected: 0,
                            totalRevenue: 0,
                            totalProducts: 0
                        },
                        recentOrders: []
                    }),
                    "adminDashboard"
                );

                this.loadDashboard();
            },


            _api: function (path) {
                return "/api/manage-order-cash" + path;
            },

            _request: async function (url, options) {

                options = options || {};
                BusyIndicator.show()
                const response = await fetch(url, {
                    ...options,
                    headers: {
                        "Content-Type": "application/json",
                        ...(options.headers || {})
                    }
                });

                const result = await response.json();
                BusyIndicator.hide()
                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message || "Request failed"
                    );
                }

                return result;
            },

            _getStatusState: function (status) {

                switch (
                    String(status || "").toLowerCase()
                ) {

                    case "delivered":
                        return "Success";

                    case "out_for_delivery":
                    case "processing":
                    case "picked_up":
                    case "accepted":
                        return "Information";

                    case "rejected":
                    case "cancelled":
                    case "returned":
                    case "payment_failed":
                        return "Error";

                    case "order_placed":
                    case "confirmed":
                    case "ready_for_dispatch":
                    case "assigned":
                    case "delivery_attempted":
                    case "rescheduled":
                        return "Warning";

                    default:
                        return "None";
                }
            },

            loadDashboard: async function () {

                try {

                    const result = await this._request(
                        this._api("/admin/dashboard")
                    );

                    const data = result.data || result;

                    const recentOrders = (
                        data.recentOrders || []
                    ).map(function (order) {

                        const customerName =
                            order.contact_name ||
                            [
                                order.first_name,
                                order.last_name
                            ]
                                .filter(Boolean)
                                .join(" ") ||
                            "Customer";

                        return {
                            ...order,
                            customerName: customerName,
                            statusState: this._getStatusState(
                                order.order_status
                            )
                        };

                    }.bind(this));

                    this.getView()
                        .getModel("adminDashboard")
                        .setData({
                            overview: data.overview || {},
                            recentOrders: recentOrders
                        });

                } catch (error) {

                    console.error(
                        "Admin dashboard error:",
                        error
                    );

                    MessageBox.error(
                        error.message ||
                        "Failed to load admin dashboard"
                    );
                }
            },

            onRefresh: function () {

                this.loadDashboard();

                MessageToast.show(
                    "Dashboard refreshed"
                );
            },
            onViewAllActiveOrderes :function(){
                    this.getOwnerComponent().getRouter().navTo("AdminViewOrders");
            }

        }
    );
});