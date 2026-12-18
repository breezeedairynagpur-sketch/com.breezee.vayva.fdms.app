
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    'sap/ui/core/BusyIndicator'
], function (
    BaseController,
    Controller,
    JSONModel,
    MessageBox,
    MessageToast,BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.manager.ManagerCashHistory",
        {
            onInit: function () {
               
            let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("ManagerCashHistory").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

                 this.getView().setModel(new JSONModel({
                    history: [],
                    filteredHistory: [],
                    totalReceived: "0.00",
                    totalSubmitted: "0.00",
                    loading: false,
                    filter: "all"
                }), "history");

                this._loadHistory();
            },

            _getUser: function () {
                return this.getSession()?.user || {};
            },

            _request: async function (url) {
                var response = await fetch(url, {
                    method: "GET",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    credentials: "same-origin"
                });

                var result = await response.json();

                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message || "Request failed"
                    );
                }

                return result;
            },

            _loadHistory: async function () {
                BusyIndicator.show(1)
                var model = this.getView().getModel("history");
                var user = this._getUser();

                if (!user.id || user.role !== "manager") {
                    MessageBox.error("Manager session not found.");
                    return;
                }

                model.setProperty("/loading", true);

                try {
                    var response = await this._request(
                        "/api/manage-order-cash/history?id=" +
                        encodeURIComponent(user.id) +
                        "&role=" +
                        encodeURIComponent(user.role)
                    );

                    var data = response.data || [];

                    model.setProperty("/history", data);

                    this._calculateTotals(data);
                    this._applyFilter();
                    BusyIndicator.hide()

                } catch (error) {
                    BusyIndicator.hide()
                    MessageBox.error(
                        error.message || "Failed to load cash history."
                    );
                } finally {
                    BusyIndicator.hide()
                    model.setProperty("/loading", false);
                }
            },

            _calculateTotals: function (data) {
                var received = data.filter(function (s) {
                    return s.settlement_type === "delivery_to_manager" &&
                           s.settlement_status === "received";
                }).reduce(function (sum, s) {
                    return sum + Number(s.received_amount || 0);
                }, 0);

                var submitted = data.filter(function (s) {
                    return s.settlement_type === "manager_to_admin";
                }).reduce(function (sum, s) {
                    return sum + Number(s.submitted_amount || 0);
                }, 0);

                var model = this.getView().getModel("history");

                model.setProperty("/totalReceived", received.toFixed(2));
                model.setProperty("/totalSubmitted", submitted.toFixed(2));
            },

            _applyFilter: function () {
                var model = this.getView().getModel("history");
                var data = model.getProperty("/history") || [];
                var filter = model.getProperty("/filter");

                var filtered = data.filter(function (s) {
                    if (filter === "incoming") {
                        return s.settlement_type === "delivery_to_manager";
                    }

                    if (filter === "outgoing") {
                        return s.settlement_type === "manager_to_admin";
                    }

                    return true;
                });

                model.setProperty("/filteredHistory", filtered);
            },

            onFilterChange: function (event) {
                var value = event.getParameter("key");

                this.getView().getModel("history")
                    .setProperty("/filter", value);

                this._applyFilter();
            },

            onRefresh: function () {
                this._loadHistory();
            },

            onViewDetails: function (event) {
                var context = event.getSource()
                    .getBindingContext("history");

                var settlement = context.getObject();

                MessageBox.information(
                    "Settlement: " + settlement.settlement_number +
                    "\nDirection: " +
                    (settlement.settlement_type === "delivery_to_manager"
                        ? "Delivery → Manager"
                        : "Manager → Admin") +
                    "\nFrom: " + (settlement.from_user_name || "-") +
                    "\nTo: " + (settlement.to_user_name || "-") +
                    "\nSubmitted: ₹" +
                    Number(settlement.submitted_amount || 0).toFixed(2) +
                    "\nReceived: ₹" +
                    Number(settlement.received_amount || 0).toFixed(2) +
                    "\nDifference: ₹" +
                    Number(settlement.difference_amount || 0).toFixed(2) +
                    "\nStatus: " + settlement.settlement_status +
                    "\nReceipt: " +
                    (settlement.receipt_number || "-") +
                    "\nRemarks: " +
                    (settlement.remarks || "-")
                );
            },

            formatDirection: function (type) {
                return type === "delivery_to_manager"
                    ? "Delivery → Manager"
                    : "Manager → Admin";
            },

            formatStatusState: function (status) {
                switch (status) {
                    case "received":
                        return "Success";

                    case "submitted":
                    case "partially_received":
                        return "Warning";

                    case "disputed":
                        return "Error";

                    case "cancelled":
                        return "None";

                    default:
                        return "Information";
                }
            }
        }
    );
});
