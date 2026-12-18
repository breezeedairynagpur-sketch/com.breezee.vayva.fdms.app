sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "./formatter/formatter", "sap/ui/core/Fragment",
    "sap/ui/model/json/JSONModel",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/m/Dialog",
    "sap/m/VBox",
    "sap/m/HBox",
    "sap/m/Label",
    "sap/m/Text",
    "sap/m/Button",
    "sap/m/ObjectStatus",
    "sap/m/TextArea",
    'sap/ui/core/BusyIndicator'
], function (BaseController, Controller, formatter, Fragment, JSONModel, Filter, FilterOperator, MessageToast, MessageBox, Dialog, VBox, HBox, Label, Text, Button, ObjectStatus, TextArea, BusyIndicator) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.manager.ManagerOrders",
        {
            formatter: formatter,

            _deliveryAgents: [
            ],
            getDeliveryUsers: async function () {
                try {

                    const response = await fetch(
                        "/api/auth/delivery-users",
                        {
                            method: "GET",
                            credentials: "include",
                            headers: {
                                "Content-Type": "application/json"
                            }
                        }
                    );

                    const result = await response.json();

                    if (!result.success) {
                        MessageToast.show(result.message || "Unable to fetch delivery users");
                        return;
                    }

                    const oDeliveryModel = new JSONModel({
                        deliveryAgents: result.data
                    });

                    this.getView().setModel(oDeliveryModel, "deliveryModel");

                    console.log("Delivery Users:", result.data);

                } catch (error) {

                    console.error("Delivery Users Error:", error);

                    MessageToast.show("Failed to load delivery users");

                }
            },
            onInit: function () {

                this.oCustomer = this.getSession()?.user;

                this._oOrdersService = null;
                this._sSearchValue = "";
                this._sStatusFilter = "ALL";

                this._loadOrders();
                this.getDeliveryUsers()
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("ManagerOrders").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched: function () {
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

                this.oCustomer = this.getSession()?.user;

                this._oOrdersService = null;
                this._sSearchValue = "";
                this._sStatusFilter = "ALL";

                this._loadOrders();
                this.getDeliveryUsers()
            },

            // LOAD ORDERS
            _loadOrders: function () {
                var that = this;
                BusyIndicator.show(1);

                sap.ui.require([
                    "vayvaFDMSStaffUI/service/managerOrders.service"
                ], function (ManagerOrdersService) {

                    that._oOrdersService = ManagerOrdersService;

                    ManagerOrdersService.getOrders().then(function (aOrders) {

                        aOrders = aOrders || [];

                        var oModel = new JSONModel({
                            orders: aOrders.orders || [],
                            summary: aOrders.summary || {}
                        });

                        that.getView().setModel(oModel, "orders");

                        that._applyFilters();
                        MessageToast.show("Orders Loaded successfully.");

                    }).catch(function (error) {
                        console.error("Manager orders loading error:", error);
                        MessageBox.error("Unable to load orders.");
                    });
                });
            },


            // SUMMARY


            // REFRESH
            onRefreshOrders: function () {
                this._loadOrders();
                MessageToast.show("Refreshing orders...");
            },

            // SEARCH
            onSearchOrders: function (oEvent) {
                this._sSearchValue = oEvent.getParameter("newValue") || "";
                this._applyFilters();
            },

            // STATUS FILTER
            onOrderStatusFilter: function (oEvent) {
                this._sStatusFilter = oEvent.getSource().getSelectedKey();
                this._applyFilters();
            },

            // APPLY SEARCH + STATUS FILTER
            _applyFilters: function () {
                BusyIndicator.show();

                var oTable = this.byId("managerOrdersTable");

                if (!oTable) {
                    console.error("Manager orders table not found");
                    return;
                }

                var oBinding = oTable.getBinding("items");

                if (!oBinding) {
                    console.error("Manager orders binding not found");
                    return;
                }

                var aFilters = [];
                var sSearch = String(this._sSearchValue || "").trim().toLowerCase();

                // SEARCH FILTER
                if (sSearch) {

                    var aSearchFields = [
                        "order_number",
                        "first_name",
                        "last_name",
                        "contact_name",
                        "landmark",
                        "contact_mobile",
                        "order_number"
                    ];

                    var aSearchFilters = aSearchFields.map(function (sField) {

                        return new Filter({
                            path: sField,
                            test: function (vValue) {

                                if (vValue === null || vValue === undefined) {
                                    return false;
                                }

                                return String(vValue)
                                    .toLowerCase()
                                    .includes(sSearch);
                            }
                        });

                    });

                    aFilters.push(
                        new Filter({
                            filters: aSearchFilters,
                            and: false
                        })
                    );
                }

                // STATUS FILTER
                if (this._sStatusFilter && this._sStatusFilter !== "ALL") {

                    aFilters.push(
                        new Filter(
                            "order_status",
                            FilterOperator.EQ,
                            this._sStatusFilter
                        )
                    );
                }

                try {

                    oBinding.filter(aFilters, "Application");

                    console.log("Search:", sSearch);
                    console.log("Status:", this._sStatusFilter);
                    console.log("Total filters:", aFilters.length);
                    BusyIndicator.hide();

                } catch (error) {

                    console.error("Manager order filter error:", error);

                }
            },

            // GET ORDER FROM ROW
            _getOrderFromEvent: function (oEvent) {

                var oContext = oEvent.getSource()
                    .getBindingContext("orders");

                return oContext ? oContext.getObject() : null;
            },

            // VIEW ORDER DETAILS
            // VIEW ORDER DETAILS
            onViewOrder: function (oEvent) {
                BusyIndicator.show(1);

                var oOrder = this._getOrderFromEvent(oEvent);

                if (!oOrder) {
                    MessageToast.show("Unable to get order details.");
                    return;
                }

                var oSelectedOrder = Object.assign({}, oOrder, {
                    showManagerActions: true,
                    selectedAgentId: "",
                    deliveryAgents: this.getView().getModel("deliveryModel").getProperty("/deliveryAgents")

                });

                var oModel = new JSONModel(oSelectedOrder);

                this.getView().setModel(oModel, "selectedOrder");

                var that = this;

                if (!this._pOrderDetailsDialog) {

                    this._pOrderDetailsDialog = Fragment.load({
                        id: this.getView().getId(),
                        name: "vayvaFDMSStaffUI.view.manager.fragment.OrderDetails",
                        controller: this
                    }).then(function (oDialog) {

                        that.getView().addDependent(oDialog);

                        return oDialog;
                    });
                }

                this._pOrderDetailsDialog.then(function (oDialog) {
                    oDialog.open();
                    BusyIndicator.hide();
                });
            },

            // CLOSE DETAILS
            onCloseOrderDetails: function () {

                this._pOrderDetailsDialog.then(function (oDialog) {
                    oDialog.close();
                });
            },

            onConfirmOrder: function () {

                this._updateOrderStatus(
                    "confirmed",
                    "Order confirmed by manager"
                );
            },
            onCancelOrder: function () {

                var that = this;

                var oReasonInput = new sap.m.TextArea({
                    width: "100%",
                    rows: 4,
                    placeholder: "Enter cancellation reason..."
                });

                var oDialog = new sap.m.Dialog({
                    title: "Cancel Order",
                    type: "Message",
                    contentWidth: "400px",

                    content: [
                        new sap.m.VBox({
                            width: "100%",
                            items: [
                                new sap.m.Label({
                                    text: "Cancellation Reason",
                                    required: true
                                }),
                                oReasonInput
                            ]
                        }).addStyleClass("sapUiSmallMargin")
                    ],

                    beginButton: new sap.m.Button({
                        text: "Confirm Cancellation",
                        type: "Reject",

                        press: function () {

                            var sReason = oReasonInput.getValue().trim();

                            if (!sReason) {
                                sap.m.MessageToast.show(
                                    "Cancellation reason is required."
                                );
                                return;
                            }

                            oDialog.close();
                            oDialog.destroy();


                            that._updateOrderStatus(
                                "cancelled",
                                sReason
                            );
                        }
                    }),

                    endButton: new sap.m.Button({
                        text: "Back",
                        press: function () {
                            oDialog.close();
                            oDialog.destroy();
                        }
                    })
                });

                oDialog.open();
            },
            onStartProcessing: function () {

                this._updateOrderStatus(
                    "processing",
                    "Order processing started by manager"
                );
            },
            onReadyForDispatch: function () {

                this._updateOrderStatus(
                    "ready_for_dispatch",
                    "Order ready for dispatch"
                );
            },
            onAssignDeliveryPerson: function () {
               

                var oModel = this.getView().getModel("selectedOrder");

                var sAgentId = oModel.getProperty("/selectedAgentId");
                var sStatus = oModel.getProperty("/order_status");
                if(!sAgentId){
                    if(sStatus==="Assigned"){
                        sAgentId = this.byId("idSelectManagerRe_Assignselect").getSelectedKey();
                    }
                    else{
                        sAgentId = this.byId("idSelectManagerAssignselect").getSelectedKey();
                        
                    }
                }
               
                var sReason = (
                    oModel.getProperty("/reassignmentReason") || ""
                ).trim();

                var sRemarks = (
                    oModel.getProperty("/reassignmentRemarks") || ""
                ).trim();

                if (!sAgentId) {
                    MessageToast.show("Please select a delivery person.");
                    return;
                }

                if (sStatus === "assigned" && !sReason) {
                    MessageToast.show("Reassignment reason is required.");
                    return;
                }

                var aAgents = oModel.getProperty("/deliveryAgents") || [];

                var oAgent = aAgents.find(function (oItem) {
                    return String(oItem.id) === String(sAgentId);
                });

                if (!oAgent) {
                    MessageToast.show("Invalid delivery person.");
                    return;
                }

                var oCurrentAssignment = oModel.getProperty("/currentAssignment");

                if (
                    sStatus === "assigned" &&
                    oCurrentAssignment &&
                    String(oCurrentAssignment.delivery_person_id) === String(sAgentId)
                ) {
                    MessageToast.show("This delivery person is already assigned.");
                    return;
                }

                this._assignDeliveryPerson(oAgent, sReason, sRemarks);
            },
            _assignDeliveryPerson: function (oAgent, sReason, sRemarks) {
                BusyIndicator.show(1)
                var oModel = this.getView().getModel("selectedOrder");

                var oOrder = oModel.getData();

                var that = this;

                var bReassignment = oOrder.order_status === "assigned";

                var oPayload = {
                    user: this.oCustomer,
                    order_id: oOrder.id,
                    delivery_agent_id: oAgent.id,
                    reassignment_reason: bReassignment ? sReason : "",
                    remarks: sRemarks || ""
                };

                this._oOrdersService.assignDeliveryPerson(oPayload)

                    .then(function (oResponse) {

                        oModel.setProperty("/order_status", "assigned");

                        oModel.setProperty("/delivery_agent_id", oAgent.id);

                        oModel.setProperty("/assigned_delivery_agent", oAgent);

                        oModel.setProperty("/selectedAgentId", "");

                        oModel.setProperty("/reassignmentReason", "");

                        oModel.setProperty("/reassignmentRemarks", "");

                        MessageToast.show(oResponse.message);
                        BusyIndicator.hide()
                        that.onCloseOrderDetails();
                        that._loadOrders();

                    })

                    .catch(function (error) {
                        BusyIndicator.hide()
                        MessageBox.error(
                            error.message || "Unable to assign delivery person."
                        );

                    });
            },




            _updateOrderStatus: function (sNewStatus, sReason) {
                BusyIndicator.show(1);

                var oModel = this.getView().getModel("selectedOrder");

                var oOrder = oModel.getData();

                var that = this;

                if (!oOrder || !oOrder.id) {
                    MessageBox.error("Invalid order.");
                    return;
                }

                var oPayload = {
                    order_id: oOrder.id,
                    order_status: sNewStatus,
                    reason: sReason
                };

                this._oOrdersService.updateOrderStatus(oPayload)

                    .then(function (oResponse) {

                        oModel.setProperty(
                            "/order_status",
                            oResponse.data.order_status
                        );

                        MessageToast.show(oResponse.message);

                        BusyIndicator.hide();
                        that.onCloseOrderDetails();
                        that._loadOrders();

                    })

                    .catch(function (error) {

                        console.error("Order status update error:", error);

                        BusyIndicator.hide();
                        MessageBox.error(
                            error.message || "Unable to update order status."
                        );
                    });
            },





        }
    );
});