
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/Dialog",
    "sap/m/Text",
    "sap/m/VBox",
    "sap/m/Label",
    "sap/m/Button",
    "sap/m/MessageToast",
    "./formatter/formatter", 
    'sap/ui/core/BusyIndicator'
], function (BaseController,
    Controller,
    JSONModel,
    MessageBox,
    Dialog,
    Text,
    VBox,
    Label,
    Button,
    MessageToast,formatter,BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.AdminCODSettlementHistory",
        {
formatter:formatter,
            onInit: function () {
                
             let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("adminCODSettlementHistory").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                this.getView().setModel(
                    new JSONModel({ items: [] }),
                    "history"
                );

                this._loadHistory();
            },

            _getUser: function () {
                return this.getSession()?.user;
            },

            _getIdentity: function () {
                var user = this._getUser();

                var id = user.id || user.user_id;

                if (!id) {
                    throw new Error("Admin user ID is missing");
                }

                return "?id=" + encodeURIComponent(id) +
                    "&role=admin";
            },

            _api: function () {
                return "/api/manage-order-cash";
            },

            onRefresh: function () {
                this._loadHistory();
            },

            onNavBack: function () {
                var history = sap.ui.core.routing.History.getInstance();
                var previous = history.getPreviousHash();

                if (previous !== undefined) {
                    window.history.go(-1);
                } else {
                    this.getOwnerComponent().getRouter().navTo("home", {}, true);
                }
            },

            _loadHistory: async function () {
                BusyIndicator.show()
                try {
                    var response = await fetch(
                        this._api() + "/settlements" + this._getIdentity()
                    );

                    var result = await response.json();
  BusyIndicator.hide()
                    if (!response.ok || result.success === false) {
                        throw new Error(
                            result.message || "Unable to load settlement history"
                        );
                    }

                    var data = result.data || result;

                    if (!Array.isArray(data)) {
                        data = [];
                    }

                    var historyItems = data
                        .filter(function (s) {
                            return s.settlement_type === "manager_to_admin";
                        })
                        .map(function (s) {
                            s._statusState =
                                s.settlement_status === "received"
                                    ? "Success"
                                    : s.settlement_status === "disputed"
                                        ? "Error"
                                        : s.settlement_status === "partially_received"
                                            ? "Warning"
                                            : s.settlement_status === "cancelled"
                                                ? "None"
                                                : "Information";

                            return s;
                        });

                    this.getView().getModel("history").setData({
                        items: historyItems
                    });

                } catch (e) {
                    MessageBox.error(e.message);
                }
            },

            onViewDetails: function (event) {
                var context = event.getSource().getBindingContext("history");
                var s = context.getObject();

                var dialog = new Dialog({
                    title: "Settlement Details",
                    contentWidth: "450px",

                    content: new VBox({
                        class: "sapUiSmallMargin",
                        items: [
                            new Label({ text: "Settlement Number" }),
                            new Text({ text: s.settlement_number || "-" }),

                            new Label({ text: "Settlement Type" }),
                            new Text({ text: s.settlement_type || "-" }),

                            new Label({ text: "Manager ID" }),
                            new Text({ text: String(s.from_user_id || "-") }),

                            new Label({ text: "Admin ID" }),
                            new Text({ text: String(s.to_user_id || "-") }),

                            new Label({ text: "Total Amount" }),
                            new Text({ text: "₹ " + (s.total_amount || 0) }),

                            new Label({ text: "Submitted Amount" }),
                            new Text({ text: "₹ " + (s.submitted_amount || 0) }),

                            new Label({ text: "Received Amount" }),
                            new Text({ text: "₹ " + (s.received_amount || 0) }),

                            new Label({ text: "Difference" }),
                            new Text({ text: "₹ " + (s.difference_amount || 0) }),

                            new Label({ text: "Status" }),
                            new Text({ text: s.settlement_status || "-" }),

                            new Label({ text: "Submitted At" }),
                            new Text({ text: s.submitted_at || "-" }),

                            new Label({ text: "Confirmed At" }),
                            new Text({ text: s.confirmed_at || "-" }),

                            new Label({ text: "Confirmed By" }),
                            new Text({ text: String(s.confirmed_by || "-") }),

                            new Label({ text: "Remarks" }),
                            new Text({ text: s.remarks || "-" })
                        ]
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

        }
    );
});
