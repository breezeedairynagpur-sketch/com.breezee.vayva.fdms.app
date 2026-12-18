
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/m/Dialog",
    "sap/m/Label",
    "sap/m/Input",
    "sap/m/Text",
    "sap/m/VBox",
    "sap/m/Button",
    "./formatter/formatter",
    'sap/ui/core/BusyIndicator'
], function (BaseController,
    Controller,
    JSONModel,
    MessageBox,
    MessageToast,
    Dialog,
    Label,
    Input,Text,
    VBox,
    Button, formatter, BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.AdminCODSettlement",
        {
            formatter: formatter,
            onInit: function () {

                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("adminCODSettlement").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched: function () {
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

                this.getView().setModel(
                    new JSONModel({ items: [] }),
                    "settlements"
                );

                this.getView().setModel(
                    new JSONModel({
                        pendingCount: 0,
                        submittedAmount: 0,
                        receivedAmount: 0
                    }),
                    "summary"
                );

                this._loadSettlements();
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
                this._loadSettlements();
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

            _loadSettlements: async function () {
                try {
                    var identity = this._getIdentity();

                    BusyIndicator.show(1)
                    var response = await fetch(
                        this._api() + "/settlements" + identity
                    );

                    var result = await response.json();
                    BusyIndicator.hide(1)

                    if (!response.ok || result.success === false) {
                        throw new Error(result.message || "Failed to load settlements");
                    }

                    var data = result.data || result;

                    if (!Array.isArray(data)) {
                        data = [];
                    }

                    // Admin only sees manager-to-admin settlements.
                    var managerSettlements = data.filter(function (s) {
                        return s.settlement_type === "manager_to_admin";
                    });

                    var items = managerSettlements.map(function (s) {
                        s._pending = s.settlement_status === "submitted";
                        return s;
                    });

                    this.getView().getModel("settlements").setData({
                        items: items
                    });

                    this._updateSummary(items);

                } catch (e) {
                    MessageBox.error(e.message);
                }
            },

            _updateSummary: function (items) {
                var pending = items.filter(function (s) {
                    return s.settlement_status === "submitted";
                });

                var submittedAmount = pending.reduce(function (sum, s) {
                    return sum + Number(s.submitted_amount || 0);
                }, 0);

                var receivedAmount = items.reduce(function (sum, s) {
                    return sum + Number(s.received_amount || 0);
                }, 0);

                this.getView().getModel("summary").setData({
                    pendingCount: pending.length,
                    submittedAmount: submittedAmount.toFixed(2),
                    receivedAmount: receivedAmount.toFixed(2)
                });
            },

            onReceiveSettlement: function (event) {
                var context = event.getSource().getBindingContext("settlements");
                var settlement = context.getObject();

                this._openReceiveDialog(settlement);
            },

_openReceiveDialog: function (settlement) {
    var that = this;

    var input = new Input({
        type: "Number",
        value: String(settlement.submitted_amount || 0),
        width: "100%"
    });

    var remarks = new Input({
        placeholder: "Enter receipt remarks",
        width: "100%"
    });

    var dialog = new Dialog({
        title: "Confirm Cash Receipt",
        contentWidth: "400px",
        draggable: true,
        resizable: false,
        stretchOnPhone: true,
        class: "vayvaReceiveDialog sapUiContentPadding",

        content: new VBox({
            class: "vayvaReceiveContent",
            items: [
                new Label({
                    text: "Settlement Number"
                }),

                new Text({
                    text: settlement.settlement_number
                }).addStyleClass("vayvaReceiveValue"),

                new Label({
                    text: "Submitted Amount"
                }),

                new Text({
                    text: "₹ " + settlement.submitted_amount
                }).addStyleClass("vayvaReceiveAmount"),

                new Label({
                    text: "Actual Cash Received"
                }),

                input,

                new Label({
                    text: "Receipt Remarks"
                }),

                remarks
            ]
        }),

        beginButton: new Button({
            text: "Confirm Receipt",
            icon: "sap-icon://accept",
            type: "Emphasized",
            press: function () {
                var amount = Number(input.getValue());

                if (!Number.isFinite(amount) || amount < 0) {
                    MessageBox.error("Enter a valid received amount");
                    return;
                }

                if (amount > Number(settlement.submitted_amount)) {
                    MessageBox.error(
                        "Received amount cannot exceed submitted amount"
                    );
                    return;
                }

                dialog.close();

                that._confirmSettlement(
                    settlement.id,
                    amount,
                    remarks.getValue()
                );
            }
        }).addStyleClass("vayvaReceiveConfirmButton"),

        endButton: new Button({
            text: "Cancel",
            icon: "sap-icon://decline",
            press: function () {
                dialog.close();
            }
        }).addStyleClass("vayvaReceiveCancelButton"),

        afterClose: function () {
            dialog.destroy();
        }
    });

    dialog.open();
},

            _openReceiveDialogBK: function (settlement) {
                var that = this;

                var input = new Input({
                    type: "Number",
                    value: String(settlement.submitted_amount || 0),
                    width: "100%"
                });

                var remarks = new Input({
                    placeholder: "Receipt remarks",
                    width: "100%"
                });

                var dialog = new Dialog({
                    title: "Confirm Cash Receipt",
                    contentWidth: "400px",
                    content: new VBox({
                        class: "sapUiSmallMargin",
                        items: [
                            new Label({
                                text: "Settlement Number"
                            }),

                            new Label({
                                text: settlement.settlement_number
                            }),

                            new Label({
                                text: "Submitted Amount"
                            }),

                            new Label({
                                text: "₹ " + settlement.submitted_amount
                            }),

                            new Label({
                                text: "Actual Cash Received"
                            }),

                            input,

                            new Label({
                                text: "Remarks"
                            }),

                            remarks
                        ]
                    }),

                    beginButton: new Button({
                        text: "Confirm Receipt",
                        type: "Emphasized",
                        press: function () {
                            var amount = Number(input.getValue());

                            if (!Number.isFinite(amount) || amount < 0) {
                                MessageBox.error("Enter a valid received amount");
                                return;
                            }

                            if (amount > Number(settlement.submitted_amount)) {
                                MessageBox.error(
                                    "Received amount cannot exceed submitted amount"
                                );
                                return;
                            }

                            dialog.close();

                            that._confirmSettlement(
                                settlement.id,
                                amount,
                                remarks.getValue()
                            );
                        }
                    }),

                    endButton: new Button({
                        text: "Cancel",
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

            _confirmSettlement: async function (
                settlementId,
                receivedAmount,
                remarks
            ) {
                try {
                    var identity = this._getIdentity();
                    BusyIndicator.show(1)
                    var response = await fetch(
                        this._api() +
                        "/settlements/" +
                        settlementId +
                        "/confirm" +
                        identity,
                        {
                            method: "PATCH",
                            headers: {
                                "Content-Type": "application/json"
                            },
                            body: JSON.stringify({
                                receivedAmount: receivedAmount,
                                remarks: remarks
                            })
                        }
                    );

                    var result = await response.json();
                    BusyIndicator.hide(1)

                    if (!response.ok || result.success === false) {
                        throw new Error(
                            result.message || "Cash confirmation failed"
                        );
                    }

                    MessageToast.show("Cash receipt confirmed");

                    this._loadSettlements();

                } catch (e) {
                    MessageBox.error(e.message);
                }
            }

        }
    );
});
