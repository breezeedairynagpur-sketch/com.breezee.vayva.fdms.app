
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    'sap/ui/core/BusyIndicator'
], function (
    BaseController,
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,
    BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.delivery.DeliveryHistory",
        {
            onInit: function () {
                this._deliveryUser = this.getSession()?.user;
                this._searchQuery = "";

                
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("DeliveryHistory").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched: function () {
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                this._searchQuery = "";

                var oHistoryModel = new JSONModel({
                    history: [],
                    filteredHistory: [],
                    filteredCount: 0,
                    loading: false,
                    period: "week",

                    kpis: {
                        total_events: 0,
                        accepted: 0,
                        picked_up: 0,
                        out_for_delivery: 0,
                        delivered: 0,
                        delivery_attempted: 0,
                        rescheduled: 0,
                        return_initiated: 0,
                        returned: 0,
                        rejected: 0
                    }
                });

                this.getView().setModel(
                    oHistoryModel,
                    "history"
                );

                this.loadDeliveryHistory();

            },

            // Call this when logged-in delivery user is available
            setDeliveryUser: function (oUser) {
                this._deliveryUser = oUser;
            },

            loadDeliveryHistory: function () {
                var oUser = this._deliveryUser;
                BusyIndicator.show(1)

                if (!oUser || !oUser.id) {
                    MessageToast.show(
                        "Delivery person details not found"
                    );
                    return;
                }

                if (oUser.role !== "delivery") {
                    MessageBox.error(
                        "This page is only available for delivery persons."
                    );
                    return;
                }

                var oModel = this.getView().getModel("history");
                var sPeriod = oModel.getProperty("/period");

                oModel.setProperty("/loading", true);

                var oPayload = Object.assign({}, oUser, {
                    period: sPeriod
                });

                var that = this;
                var API_BASE_URL = window.location.origin;
                $.ajax({
                    url: API_BASE_URL + "/api/manage-order-cash/delivery-history",
                    type: "POST",
                    contentType: "application/json",
                    data: JSON.stringify(oPayload),

                    success: function (response) {
                        var oData = response.data || response;

                        var aHistory = oData.history || [];
                        var oKpis = oData.kpis || {};

                        aHistory = aHistory.map(function (item) {
                            item.eventDisplay =
                                that._formatEvent(item.event_type);

                            item.eventDateDisplay =
                                that._formatDate(item.event_time);

                            item.attemptDisplay =
                                item.attempt_number || 0;

                            item.orderDisplay =
                                item.order_number ||
                                ("Order #" + item.order_id);

                            item.eventState =
                                that._getEventState(item.event_type);

                            return item;
                        });

                        oModel.setProperty("/kpis", {
                            total_events: Number(
                                oKpis.total_events || 0
                            ),
                            accepted: Number(
                                oKpis.accepted || 0
                            ),
                            picked_up: Number(
                                oKpis.picked_up || 0
                            ),
                            out_for_delivery: Number(
                                oKpis.out_for_delivery || 0
                            ),
                            delivered: Number(
                                oKpis.delivered || 0
                            ),
                            delivery_attempted: Number(
                                oKpis.delivery_attempted || 0
                            ),
                            rescheduled: Number(
                                oKpis.rescheduled || 0
                            ),
                            return_initiated: Number(
                                oKpis.return_initiated || 0
                            ),
                            returned: Number(
                                oKpis.returned || 0
                            ),
                            rejected: Number(
                                oKpis.rejected || 0
                            )
                        });

                        oModel.setProperty(
                            "/history",
                            aHistory
                        );

                        that._applySearch();

                        oModel.setProperty(
                            "/loading",
                            false
                        );
                        BusyIndicator.hide()
                    },

                    error: function (xhr) {
                        BusyIndicator.hide()
                        oModel.setProperty(
                            "/loading",
                            false
                        );

                        var sMessage =
                            "Unable to load delivery history";

                        if (
                            xhr.responseJSON &&
                            xhr.responseJSON.message
                        ) {
                            sMessage =
                                xhr.responseJSON.message;
                        }

                        MessageBox.error(sMessage);
                    }
                });
            },

            onPeriodChange: function (oEvent) {
                var sPeriod = oEvent.getParameter("selectedKey");

                var oModel = this.getView().getModel("history");

                oModel.setProperty(
                    "/period",
                    sPeriod
                );

                this.loadDeliveryHistory();
            },

            onRefresh: function () {
                this.loadDeliveryHistory();
            },

            onSearch: function (oEvent) {
                var sQuery =
                    oEvent.getParameter("query");

                if (sQuery === undefined) {
                    sQuery =
                        oEvent.getParameter("newValue");
                }

                this._searchQuery =
                    (sQuery || "").trim().toLowerCase();

                this._applySearch();
            },

            _applySearch: function () {
                var oModel =
                    this.getView().getModel("history");

                var aHistory =
                    oModel.getProperty("/history") || [];

                var sQuery =
                    this._searchQuery || "";

                var aFiltered = aHistory;

                if (sQuery) {
                    aFiltered = aHistory.filter(function (item) {
                        return (
                            String(item.order_number || "")
                                .toLowerCase()
                                .includes(sQuery) ||

                            String(item.event_type || "")
                                .toLowerCase()
                                .includes(sQuery) ||

                            String(item.eventDisplay || "")
                                .toLowerCase()
                                .includes(sQuery) ||

                            String(item.remarks || "")
                                .toLowerCase()
                                .includes(sQuery) ||

                            String(item.failure_reason || "")
                                .toLowerCase()
                                .includes(sQuery)
                        );
                    });
                }

                oModel.setProperty(
                    "/filteredHistory",
                    aFiltered
                );

                oModel.setProperty(
                    "/filteredCount",
                    aFiltered.length
                );
            },

            _formatEvent: function (sEvent) {
                if (!sEvent) {
                    return "";
                }

                return sEvent
                    .split("_")
                    .map(function (word) {
                        return word.charAt(0).toUpperCase() +
                            word.slice(1);
                    })
                    .join(" ");
            },

            _formatDate: function (sDate) {
                if (!sDate) {
                    return "";
                }

                var oDate = new Date(sDate);

                if (isNaN(oDate.getTime())) {
                    return sDate;
                }

                return oDate.toLocaleString();
            },

            _getEventState: function (sEvent) {
                switch (sEvent) {
                    case "delivered":
                        return "Success";

                    case "accepted":
                    case "picked_up":
                        return "Information";

                    case "out_for_delivery":
                        return "Information";

                    case "delivery_attempted":
                    case "rescheduled":
                        return "Warning";

                    case "returned":
                    case "return_initiated":
                    case "rejected":
                        return "Error";

                    default:
                        return "None";
                }
            },

            onHistoryPress: function (oEvent) {
                var oContext = oEvent.getSource()
                    .getBindingContext("history");

                if (!oContext) {
                    return;
                }

                var oItem = oContext.getObject();

                MessageBox.information(
                    "Order: " +
                    oItem.orderDisplay +

                    "\nEvent: " +
                    oItem.eventDisplay +

                    "\nAttempt: " +
                    oItem.attemptDisplay +

                    "\nRemarks: " +
                    (oItem.remarks || "-") +

                    "\nFailure Reason: " +
                    (oItem.failure_reason || "-") +

                    "\nRescheduled Date: " +
                    (oItem.rescheduled_date || "-") +

                    "\nOTP Status: " +
                    (oItem.otp_status || "-") +

                    "\nDate: " +
                    oItem.eventDateDisplay
                );
            }
        }
    );
});