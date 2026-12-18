sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    'sap/ui/core/BusyIndicator',
    "./formatter/formatter"
], function (
    BaseController,
    Controller,
    JSONModel,
    MessageBox,
    BusyIndicator,
    formatter
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.delivery.Home",
        {
            formatter:formatter,
            onInit: function () {

                this.userDetail = this.getSession()?.user;




                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("delivery").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched: function () {
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

                this.getView().setModel(
                    new JSONModel({
                        overview: {
                            assignedOrders: 0,
                            readyToAccept: 0,
                            outForDelivery: 0,
                            delivered: 0,
                            failedReturned: 0,
                            codToCollect: 0
                        },

                        codSummary: {
                            pendingSubmission: 0,
                            submittedToManager: 0
                        },

                        recentOrders: []
                    }),
                    "dashboard"
                );

                this.loadDashboard();
            },


            // =========================================
            // LOAD DASHBOARD
            // =========================================

            loadDashboard: async function () {
                BusyIndicator.show(1)

                const oView = this.getView();

                try {

                    oView.setBusy(true);

                    const oUser = this.getSession()?.user;

                    if (!oUser || !oUser.id) {
                        throw new Error(
                            "Logged-in user details not found"
                        );
                    }

                    const sUrl =
                        "/api/manage-order-cash/delivery/dashboard?id=" +
                        encodeURIComponent(oUser.id);

                    const response = await fetch(
                        sUrl,
                        {
                            method: "GET",
                            credentials: "same-origin",

                            headers: {
                                Accept: "application/json"
                            }
                        }
                    );

                    const result = await response.json();

                    if (
                        !response.ok ||
                        result.success === false
                    ) {
                        throw new Error(
                            result.message ||
                            "Unable to load dashboard"
                        );
                    }

                    const data = result.data || {};

                    const aOrders = (
                        data.recentOrders || []
                    ).map(function (order) {

                        let address = {};

                        try {
                            address = typeof order.address_snapshot === "string"
                                ? JSON.parse(order.address_snapshot)
                                : (order.address_snapshot || {});
                        } catch (e) {
                            address = {};
                        }

                        order.customerName = [
                            order.first_name,
                            order.last_name
                        ].filter(Boolean).join(" ") ||
                            order.contact_name ||
                            "Customer";

                        order.customerPhone =
                            order.contact_mobile ||
                            address.contact_mobile ||
                            "";

                        return order;
                    });

                    oView.getModel("dashboard").setData({

                        overview: data.overview || {},

                        codSummary: data.codSummary || {},

                        recentOrders: aOrders

                    });
                    BusyIndicator.hide()

                } catch (error) {
                    BusyIndicator.hide()
                    console.error(
                        "Delivery dashboard error:",
                        error
                    );

                    MessageBox.error(
                        error.message ||
                        "Unable to load delivery dashboard"
                    );

                } finally {
                    BusyIndicator.hide()
                    oView.setBusy(false);
                }
            },


            // =========================================
            // REFRESH
            // =========================================

            onRefresh: function () {
                this.loadDashboard();
            },


            // =========================================
            // NAVIGATE TO ACTIVE DELIVERIES
            // =========================================

            onViewActiveDeliveries: function () {

                this.getOwnerComponent().getRouter().navTo("MyAssignedOrders", {
                    "?query": {
                        filter: "out_for_delivery"
                    }
                });
            },


            onViewAllActiveDeliveries: function () {

                this.getOwnerComponent().getRouter().navTo("MyAssignedOrders", {
                    "?query": {
                        filter: "out_for_delivery"
                    }
                });
            },

            onOpenDeliveryHistory: function () {

                this.getOwnerComponent().getRouter().navTo("DeliveryHistory");
            },

            // =========================================
            // BACK
            // =========================================

            onNavBack: function () {

                const oHistory =
                    sap.ui.core.routing.History.getInstance();

                const sPreviousHash =
                    oHistory.getPreviousHash();

                if (sPreviousHash !== undefined) {

                    window.history.go(-1);

                } else {

                    this.getOwnerComponent()
                        .getRouter()
                        .navTo("RouteDashboard", {}, true);
                }
            },
            onNavToCODPending :function(){
                this.getOwnerComponent()
                        .getRouter()
                        .navTo("deliveryCashManagement")
            }

        }
    );
});