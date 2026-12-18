sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/core/routing/History"
], function (BaseController,
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,
    History
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.manager.Home",
        {

            onInit: function () {

                this.getView().setModel(
                    new JSONModel({
                        orderOverview: {
                            totalOrders: 0,
                            activeOrders: 0,
                            pendingConfirmation: 0,
                            confirmedOrders: 0,
                            outForDelivery: 0,
                            deliveredOrders: 0,
                            returnedOrders: 0
                        },

                        paymentOverview: {
                            totalPaymentReceived: 0,
                            onlinePayments: 0,
                            codCollected: 0,
                            pendingAdminHandover: 0
                        }
                    }),
                    "managerDashboard"
                );

                this.loadDashboard();
             let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("manager").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

                 this.getView().setModel(
                    new JSONModel({
                        orderOverview: {
                            totalOrders: 0,
                            activeOrders: 0,
                            pendingConfirmation: 0,
                            confirmedOrders: 0,
                            outForDelivery: 0,
                            deliveredOrders: 0,
                            returnedOrders: 0
                        },

                        paymentOverview: {
                            totalPaymentReceived: 0,
                            onlinePayments: 0,
                            codCollected: 0,
                            pendingAdminHandover: 0
                        }
                    }),
                    "managerDashboard"
                );

                this.loadDashboard();
            },

            _api: function (path) {
                return "/api/manage-order-cash" + path;
            },

            _request: async function (url, options) {

                options = options || {};

                const response = await fetch(url, {
                    ...options,
                    headers: {
                        "Content-Type": "application/json",
                        ...(options.headers || {})
                    }
                });

                const result = await response.json();

                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message || "Request failed"
                    );
                }

                return result;
            },

            loadDashboard: async function () {
                sap.ui.core.BusyIndicator.show(1);

                try {

                    const result = await this._request(
                        this._api("/manager/dashboard")
                    );

                    const data = result.data || result;

this.getView().getModel("managerDashboard").setData(data);
                        sap.ui.core.BusyIndicator.hide();
                          MessageToast.show("Dashboard loaded successfully!");

                } catch (error) {

                    console.error(
                        "Manager dashboard error:",
                        error
                    );

                    MessageBox.error(
                        error.message ||
                        "Failed to load manager dashboard"
                    );
                }
            },

            onRefresh: function () {
                sap.ui.core.BusyIndicator.show(1);
                this.getView().setModel(
                    new JSONModel({
                        orderOverview: {
                            totalOrders: 0,
                            activeOrders: 0,
                            pendingConfirmation: 0,
                            confirmedOrders: 0,
                            outForDelivery: 0,
                            deliveredOrders: 0,
                            returnedOrders: 0
                        },

                        paymentOverview: {
                            totalPaymentReceived: 0,
                            onlinePayments: 0,
                            codCollected: 0,
                            pendingAdminHandover: 0
                        }
                    }),
                    "managerDashboard"
                );
 

                this.loadDashboard();
 
            },

            onNavBack: function () {

                const history = History.getInstance();
                const previousHash = history.getPreviousHash();

                if (previousHash !== undefined) {

                    window.history.go(-1);

                } else {

                    this.getOwnerComponent()
                        .getRouter()
                        .navTo("RouteDashboard", {}, true);
                }
            }

        }
    );
});