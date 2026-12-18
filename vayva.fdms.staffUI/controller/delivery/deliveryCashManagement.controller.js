
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    'sap/ui/core/BusyIndicator',
    "./formatter/formatter"
], function (BaseController, Controller, JSONModel, MessageBox, MessageToast, BusyIndicator,formatter) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.delivery.deliveryCashManagement",
        {
            formatter:formatter,
            onInit: function () {
                this._selectedIds = [];

                var oModel = new JSONModel({
                    items: [],
                    view: "all",
                    availableTotal: "0.00",
                    pendingTotal: "0.00",
                    settledTotal: "0.00",
                    selectedTotal: "0.00",
                    canSubmit: false,
                    selectionMessage: ""
                });

                this.getView().setModel(oModel, "cash");

                this._loadCollections("all");
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("deliveryCashManagement").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched: function () {
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
            },

            _api: async function (url, options) {
                // Replace with/reuse your existing _api implementation
                // if it already handles authentication and API errors.

                options = options || {};

                var response = await fetch(url, {
                    method: options.method || "GET",
                    headers: Object.assign({
                        "Content-Type": "application/json"
                    }, options.headers || {}),
                    body: options.body,
                    credentials: "same-origin"
                });

                var result = await response.json();

                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message || "API request failed"
                    );
                }

                return result.data;
            },

            _getUser: function () {


                return this.getSession()?.user;

            },

            _getIdentityQuery: function () {
                var oUser = this._getUser();

                var id = oUser.id || oUser.user_id;
                var role = oUser.role ||
                    oUser.employee_role ||
                    oUser.user_role ||
                    "delivery";

                if (!id) {
                    throw new Error("Delivery employee ID not found");
                }

                return "?id=" + encodeURIComponent(id) +
                    "&role=" + encodeURIComponent(role);
            },

            onViewChange: function (oEvent) {
                var key = oEvent.getParameter("key");

                if (!key) {
                    key = this.getView()
                        .getModel("cash")
                        .getProperty("/view");
                }

                this.getView().getModel("cash")
                    .setProperty("/view", key);

                this._selectedIds = [];
                this._loadCollections(key);
            },

            _loadCollections: async function (view) {
                BusyIndicator.show()
                var oModel = this.getView().getModel("cash");

                oModel.setProperty("/canSubmit", false);
                oModel.setProperty("/selectionMessage", "");
                this._selectedIds = [];

                try {
                    var data = await this._api(
                        "/api/manage-order-cash/delivery/cod-collections" +
                        "?view=" + encodeURIComponent(view) +
                        this._getIdentityQuery().replace("?", "&")
                    );

                    oModel.setProperty("/items", data || []);

                    this._updateTotals(data || []);

                    this.getView().byId("codTable")
                        .removeSelections(true);
                    BusyIndicator.hide()

                } catch (err) {
                    BusyIndicator.hide()
                    MessageBox.error(err.message);
                }
            },

            _updateTotals: function (items) {
                var available = 0;
                var pending = 0;
                var settled = 0;

                items.forEach(function (item) {
                    var amount = Number(item.collected_amount || 0);

                    if (!item.settlement_id) {
                        available += amount;
                    } else if (
                        item.settlement_status === "received"
                    ) {
                        settled += amount;
                    } else {
                        pending += amount;
                    }
                });

                var oModel = this.getView().getModel("cash");

                oModel.setProperty(
                    "/availableTotal",
                    available.toFixed(2)
                );

                oModel.setProperty(
                    "/pendingTotal",
                    pending.toFixed(2)
                );

                oModel.setProperty(
                    "/settledTotal",
                    settled.toFixed(2)
                );

                oModel.setProperty("/selectedTotal", "0.00");
            },

            onSelectionChange: function () {
                var oTable = this.getView().byId("codTable");
                var selectedItems = oTable.getSelectedItems();

                this._selectedIds = selectedItems.map(function (item) {
                    return item.getBindingContext("cash").getObject().id;
                });

                var total = selectedItems.reduce(function (sum, item) {
                    var data = item.getBindingContext("cash").getObject();
                    return sum + Number(data.collected_amount || 0);
                }, 0);

                var oModel = this.getView().getModel("cash");

                oModel.setProperty(
                    "/selectedTotal",
                    total.toFixed(2)
                );

                oModel.setProperty(
                    "/canSubmit",
                    selectedItems.length > 0
                );

                oModel.setProperty(
                    "/selectionMessage",
                    selectedItems.length ?
                        selectedItems.length + " collection(s) selected" :
                        "Select COD collections to submit."
                );
            },

            onSubmitSettlement: async function () {
                BusyIndicator.show(1)
                if (!this._selectedIds.length) {
                    MessageToast.show("Select COD collections first");
                    return;
                }

                var oModel = this.getView().getModel("cash");
                var amount = Number(
                    oModel.getProperty("/selectedTotal")
                );

                if (!amount || amount <= 0) {
                    MessageBox.error("Invalid selected amount");
                    return;
                }
                BusyIndicator.show(1)
                try {
                    var managers = await this._api(
                        "/api/manage-order-cash/users/role/manager" +
                        this._getIdentityQuery()
                    );
                    BusyIndicator.hide(1)

                    if (!managers || !managers.length) {
                        MessageBox.error(
                            "No active manager available."
                        );
                        return;
                    }

                    this._openManagerDialog(managers, amount);
                    BusyIndicator.hide()

                } catch (err) {
                    BusyIndicator.hide()
                    MessageBox.error(err.message);
                }
            },


_openManagerDialog: function (managers, amount) {
    var that = this;

    var oSelect = new sap.m.Select({
        width: "100%",
        selectedKey: "",
        forceSelection: false,
        items: (Array.isArray(managers) ? managers : []).map(function (manager) {
            return new sap.ui.core.Item({
                key: String(manager.id),
                text: manager.full_name
            });
        })
    }).addStyleClass("vayvaHandoverSelect");

    var oDialog = new sap.m.Dialog({
        title: "Cash Handover",
        contentWidth: "430px",
        resizable: false,
        draggable: true,
        stretchOnPhone: true,

        content: [
            new sap.m.VBox({
                width: "100%",
                items: [

                    new sap.m.HBox({
                        alignItems: "Center",
                        items: [
                            new sap.ui.core.Icon({
                                src: "sap-icon://wallet",
                                size: "1.8rem"
                            }).addStyleClass("vayvaHandoverHeroIcon"),

                            new sap.m.VBox({
                                items: [
                                    new sap.m.Title({
                                        text: "Manager Cash Settlement",
                                        level: "H3"
                                    }).addStyleClass("vayvaHandoverHeroTitle"),

                                    new sap.m.Text({
                                        text: "Transfer collected COD cash to your manager"
                                    }).addStyleClass("vayvaHandoverHeroSubtitle")
                                ]
                            })
                        ]
                    }).addStyleClass("vayvaHandoverHero"),

                    new sap.m.VBox({
                        items: [
                            new sap.m.Label({
                                text: "TOTAL CASH TO HAND OVER"
                            }).addStyleClass("vayvaHandoverLabel"),

                            new sap.m.ObjectNumber({
                                number: Number(amount || 0).toFixed(2),
                                unit: "₹",
                                emphasized: true
                            }).addStyleClass("vayvaHandoverAmount"),

                            new sap.m.Text({
                                text: "Please verify the amount before submitting."
                            }).addStyleClass("vayvaHandoverHint")
                        ]
                    }).addStyleClass("vayvaHandoverSummary"),

                    new sap.m.VBox({
                        items: [
                            new sap.m.Label({
                                text: "Select Receiving Manager"
                            }).addStyleClass("vayvaHandoverFieldLabel"),

                            oSelect,

                            new sap.m.Text({
                                text: "The selected manager will receive this cash settlement for confirmation."
                            }).addStyleClass("vayvaHandoverInfo")
                        ]
                    }).addStyleClass("vayvaHandoverForm")
                ]
            }).addStyleClass("vayvaHandoverContent")
        ],

        beginButton: new sap.m.Button({
            text: "Submit Cash Handover",
            icon: "sap-icon://accept",
            type: "Emphasized",

            press: async function () {
                var managerId = oSelect.getSelectedKey();

                if (!managerId) {
                    sap.m.MessageBox.error("Select a manager");
                    return;
                }

                if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
                    sap.m.MessageBox.error("Invalid cash handover amount");
                    return;
                }

                oDialog.close();

                await that._createSettlement(
                    managerId,
                    amount
                );
            }
        }).addStyleClass("vayvaHandoverSubmitButton"),

        endButton: new sap.m.Button({
            text: "Cancel",
            press: function () {
                oDialog.close();
            }
        }).addStyleClass("vayvaHandoverCancelButton"),

        afterClose: function () {
            oDialog.destroy();
        }
    }).addStyleClass("vayvaHandoverDialog");

    oDialog.open();
},


          

            _createSettlement: async function (managerId, amount) {
                BusyIndicator.show(1)
                try {
                    var payload = {
                        settlementType: "delivery_to_manager",
                        toUserId: Number(managerId),
                        collectionIds: this._selectedIds.slice(),
                        amount: Number(amount.toFixed(2))
                    };

                    await this._api(
                        "/api/manage-order-cash/settlements" +
                        this._getIdentityQuery(),
                        {
                            method: "POST",
                            body: JSON.stringify(payload)
                        }
                    );
                    BusyIndicator.hide(1)

                    MessageToast.show(
                        "Cash submitted to manager successfully"
                    );

                    this._selectedIds = [];

                    var oModel = this.getView().getModel("cash");
                    oModel.setProperty("/canSubmit", false);
                    oModel.setProperty("/selectedTotal", "0.00");

                    this._loadCollections(
                        oModel.getProperty("/view")
                    );

                } catch (err) {
                    BusyIndicator.hide(1)
                    MessageBox.error(err.message);
                }
            },

            onNavBack: function () {
                history.go(-1);
            }
        }
    );
});
