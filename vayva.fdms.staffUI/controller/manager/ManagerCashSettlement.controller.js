
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/Dialog",
    "sap/m/VBox",
    "sap/m/HBox",
    "sap/m/Label",
    "sap/m/Text",
    "sap/m/Button",
    "sap/m/TextArea",
    "sap/m/Select",
"sap/ui/core/Item",
    'sap/ui/core/BusyIndicator'
], function (
    BaseController,
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,
    Dialog,
    VBox,
    HBox,
    Label,
    Text,
    Button,
    TextArea,Select,
Item,BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.manager.ManagerCashSettlement",
        {
            onInit: function () {
                
             let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("ManagerCashSettlement").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

                 this.getView().setModel(new JSONModel({
                    incoming: [],
                    availableCollections: [],
                    incomingTotal: 0,
                    adminTotal: 0,
                    loading: false
                }), "cash");

                this._loadCashData();
            },
            admins: [],

         _loadAdmins: async function () {
    var user = this._getUser();

    var response = await this._request(
        "/api/manage-order-cash/users/role/admin?id=" +
        encodeURIComponent(user.id) +
        "&role=" +
        encodeURIComponent(user.role)
    );

    var admins = response.data ||
                 response.users ||
                 response.items ||
                 [];

    if (!Array.isArray(admins)) {
        admins = admins.items || [];
    }

    this.getView()
        .getModel("cash")
        .setProperty("/admins", admins);

    return admins;
},

            _getUser: function () {
                return this.getSession()?.user || {};
            },

            _getManagerId: function () {
                var user = this._getUser();
                return user.id;
            },

            _getRole: function () {
                var user = this._getUser();
                return user.role;
            },

            _request: async function (url, options) {
                options = options || {};

                var response = await fetch(url, {
                    method: options.method || "GET",
                    headers: Object.assign({
                        "Content-Type": "application/json"
                    }, options.headers || {}),
                    credentials: "same-origin",
                    body: options.body
                        ? JSON.stringify(options.body)
                        : undefined
                });

                var result = await response.json();

                if (!response.ok || result.success === false) {
                    throw new Error(result.message || "Request failed");
                }

                return result;
            },


_loadCashData: async function () {
    BusyIndicator.show(1)
    var oModel = this.getView().getModel("cash");
    var user = this._getUser();
    var managerId = user.id;
    var role = user.role;

    if (!managerId || role !== "manager") {
        MessageBox.error("Manager session not found.");
        return;
    }

    oModel.setProperty("/loading", true);

    try {
        // Delivery -> Manager settlements
        var settlementResponse = await this._request(
            "/api/manage-order-cash/settlements?id=" +
            encodeURIComponent(managerId) +
            "&role=" + encodeURIComponent(role),
        );

        var settlementData =
            settlementResponse.data ||
            settlementResponse.settlements ||
            settlementResponse.items ||
            [];

        if (!Array.isArray(settlementData)) {
            settlementData = settlementData.items || [];
        }

        var incoming = settlementData.filter(function (s) {
            return s.settlement_type === "delivery_to_manager" &&
                   s.settlement_status === "submitted" &&
                   Number(s.to_user_id) === Number(managerId);
        });

        oModel.setProperty("/incoming", incoming);

        // Collections available for Manager -> Admin
        var collectionResponse = await this._request(
            "/api/manage-order-cash/collections/available-for-manager-settlement?id=" +
            encodeURIComponent(managerId) +
            "&role=" + encodeURIComponent(role)
        );

        var collectionData =
            collectionResponse.data ||
            collectionResponse.collections ||
            collectionResponse.items ||
            [];

        if (!Array.isArray(collectionData)) {
            collectionData = collectionData.items || [];
        }

        oModel.setProperty("/availableCollections", collectionData);

        this._updateIncomingSelectionTotal();
        this._updateAdminSelectionTotal();
        BusyIndicator.hide()

    } catch (error) {
        BusyIndicator.hide()
        MessageBox.error(
            error.message || "Unable to load cash data."
        );
    } finally {
        BusyIndicator.hide()
        oModel.setProperty("/loading", false);
    }
},


           

            _getSelectedIncoming: function () {
                return this.byId("incomingSettlementsTable")
                    .getSelectedItems()
                    .map(function (item) {
                        return item.getBindingContext("cash").getObject();
                    });
            },

            _getSelectedCollections: function () {
                return this.byId("managerCollectionsTable")
                    .getSelectedItems()
                    .map(function (item) {
                        return item.getBindingContext("cash").getObject();
                    });
            },

            _updateIncomingSelectionTotal: function () {
                var selected = this._getSelectedIncoming();

                var total = selected.reduce(function (sum, item) {
                    return sum + Number(
                        item.submitted_amount ||
                        item.total_amount ||
                        0
                    );
                }, 0);

                this.getView().getModel("cash")
                    .setProperty("/incomingTotal", total.toFixed(2));
            },

            _updateAdminSelectionTotal: function () {
                var selected = this._getSelectedCollections();

                var total = selected.reduce(function (sum, item) {
                    return sum + Number(
                        item.collected_amount ||
                        item.amount ||
                        0
                    );
                }, 0);

                this.getView().getModel("cash")
                    .setProperty("/adminTotal", total.toFixed(2));
            },

            onIncomingSelectionChange: function () {
                this._updateIncomingSelectionTotal();
            },

            onCollectionSelectionChange: function () {
                this._updateAdminSelectionTotal();
            },

            onConfirmIncoming: function () {
                var selected = this._getSelectedIncoming();

                if (!selected.length) {
                    MessageToast.show("Select at least one settlement.");
                    return;
                }

                var total = selected.reduce(function (sum, item) {
                    return sum + Number(
                        item.submitted_amount ||
                        item.total_amount ||
                        0
                    );
                }, 0);

                var managerId = this._getManagerId();

                var dialog = new Dialog({
                    title: "Confirm Cash Received",
                    contentWidth: "420px",
                    content: new VBox({
                        gap: "0.75rem",
                        items: [
                            new Text({
                                text: "Selected settlements: " + selected.length
                            }),
                            new Text({
                                text: "Total submitted: ₹" + total.toFixed(2)
                            }),
                            new Label({
                                text: "Remarks (optional)"
                            }),
                            new TextArea({
                                width: "100%",
                                rows: 3,
                                placeholder: "Enter remarks"
                            })
                        ]
                    }),
                    beginButton: new Button({
                        text: "Confirm Receipt",
                        type: "Emphasized",
                        press: async function () {
                            var remarks = dialog.getContent()[0]
                                .getItems()[3].getValue();

                            dialog.close();

                            try {
                                for (var i = 0; i < selected.length; i++) {
                                    var settlement = selected[i];

                                    var submittedAmount = Number(
                                        settlement.submitted_amount ||
                                        settlement.total_amount ||
                                        0
                                    );

                                    await this._request(
                                        "/api/manage-order-cash/settlements/" +
                                        settlement.id + "/confirm",
                                        {
                                            method: "PATCH",
                                            body: {
                                                receivedAmount: submittedAmount,
                                                remarks: remarks,
                                                userDetail: this._getUser()
                                            }
                                        }
                                    );
                                }

                                MessageBox.success(
                                    "Cash receipt confirmed.\nTotal: ₹" +
                                    total.toFixed(2),
                                    {
                                        onClose: function () {
                                            this.byId("incomingSettlementsTable")
                                                .removeSelections();

                                            this._loadCashData();
                                        }.bind(this)
                                    }
                                );

                            } catch (error) {
                                MessageBox.error(
                                    error.message ||
                                    "Failed to confirm settlement."
                                );
                                this._loadCashData();
                            }
                        }.bind(this)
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
onSubmitToAdmin: async function () {
    var selected = this._getSelectedCollections();

    if (!selected.length) {
        MessageToast.show("Select COD collections.");
        return;
    }

    var total = selected.reduce(function (sum, item) {
        return sum + Number(
            item.collected_amount || item.amount || 0
        );
    }, 0);

    // Load available admins
    var admins;

    try {
        admins = await this._loadAdmins();
    } catch (error) {
        MessageBox.error(
            error.message || "Unable to load admin users."
        );
        return;
    }

    if (!admins.length) {
        MessageBox.warning("No admin users found.");
        return;
    }

    // Admin dropdown
    var adminSelect = new Select({
    width: "100%",
    forceSelection: false,
    selectedKey: "",
    items: admins.map(function (admin) {
        return new Item({
            key: String(admin.id),
            text: admin.full_name + " (" + admin.mobile + ")"
        });
    })
});

    var remarksInput = new TextArea({
        width: "100%",
        rows: 3,
        placeholder: "Enter remarks (optional)"
    });

    var dialog = new Dialog({
        title: "Submit Cash to Admin",
        contentWidth: "450px",
        content: new VBox({
            gap: "0.75rem",
            items: [
                new Text({
                    text: "Selected COD collections: " + selected.length
                }),

                new sap.m.Title({
                    text: "Total Amount: ₹" + total.toFixed(2),
                    level: "H3"
                }),

                new Label({
                    text: "Select Admin",
                    required: true
                }),

                adminSelect,

                new Label({
                    text: "Remarks (optional)"
                }),

                remarksInput
            ]
        }),

        beginButton: new Button({
            text: "Submit Settlement",
            type: "Emphasized",

            press: async function () {
                var adminId = adminSelect.getSelectedKey();

                if (!adminId) {
                    MessageToast.show("Please select an admin.");
                    return;
                }

                var remarks = remarksInput.getValue();

                var collectionIds = selected.map(function (c) {
                    return c.id;
                });

                try {
                    await this._request(
                        "/api/manage-order-cash/settlements",
                        {
                            method: "POST",
                            body: {
                                settlementType: "manager_to_admin",
                                toUserId: Number(adminId),
                                collectionIds: collectionIds,
                                amount: total,
                                remarks: remarks,
                                userDetail: this._getUser()
                            }
                        }
                    );

                    dialog.close();

                    MessageBox.success(
                        "Settlement successfully submitted to Admin.\n" +
                        "Amount: ₹" + total.toFixed(2),
                        {
                            onClose: function () {
                                this.byId("managerCollectionsTable")
                                    .removeSelections();

                                this._loadCashData();
                            }.bind(this)
                        }
                    );

                } catch (error) {
                    MessageBox.error(
                        error.message ||
                        "Unable to submit settlement."
                    );
                }
            }.bind(this)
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

            onSubmitToAdminBK: function () {
                var selected = this._getSelectedCollections();

                if (!selected.length) {
                    MessageToast.show("Select COD collections.");
                    return;
                }

                var total = selected.reduce(function (sum, item) {
                    return sum + Number(
                        item.collected_amount ||
                        item.amount ||
                        0
                    );
                }, 0);

                var adminId = this._getAdminId();

                if (!adminId) {
                    MessageBox.error(
                        "Admin receiver ID is not configured."
                    );
                    return;
                }

                var dialog = new Dialog({
                    title: "Submit Cash to Admin",
                    contentWidth: "420px",
                    content: new VBox({
                        gap: "0.75rem",
                        items: [
                            new Text({
                                text: "Selected COD collections: " +
                                    selected.length
                            }),
                            new Text({
                                text: "Total amount: ₹" +
                                    total.toFixed(2)
                            }),
                            new Label({
                                text: "Remarks (optional)"
                            }),
                            new TextArea({
                                width: "100%",
                                rows: 3,
                                placeholder: "Enter remarks"
                            })
                        ]
                    }),
                    beginButton: new Button({
                        text: "Submit Settlement",
                        type: "Emphasized",
                        press: async function () {
                            var remarks = dialog.getContent()[0]
                                .getItems()[3].getValue();

                            dialog.close();

                            try {
                                var collectionIds = selected.map(function (c) {
                                    return c.id;
                                });

                                await this._request(
                                    "/api/manage-order-cash/settlements",
                                    {
                                        method: "POST",
                                        body: {
                                            settlementType: "manager_to_admin",
                                            toUserId: adminId,
                                            collectionIds: collectionIds,
                                            amount: total,
                                            remarks: remarks
                                        }
                                    }
                                );

                                MessageBox.success(
                                    "Settlement submitted to Admin.\nAmount: ₹" +
                                    total.toFixed(2),
                                    {
                                        onClose: function () {
                                            this.byId("managerCollectionsTable")
                                                .removeSelections();

                                            this._loadCashData();
                                        }.bind(this)
                                    }
                                );

                            } catch (error) {
                                MessageBox.error(
                                    error.message ||
                                    "Unable to submit settlement."
                                );
                            }
                        }.bind(this)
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

            // Replace with your admin lookup logic if available.
            _getAdminId: function () {
                return this.getSession()?.adminId ||
                       this.getSession()?.user?.admin_id ||
                       null;
            },

            onRefresh: function () {
                this.byId("incomingSettlementsTable")
                    .removeSelections();

                this.byId("managerCollectionsTable")
                    .removeSelections();

                this._loadCashData();
            }
        }
    );
});
