sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/core/routing/History",
    "sap/ui/core/Fragment"
], function (
    BaseController,
    Controller,
    JSONModel,
    MessageBox,
    MessageToast,
    History,Fragment
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.AdminManagerPersonDetails",
        {

            onInit: function () {

                this._managerId = null;

                this.getView().setModel(
                    new JSONModel({
                        profile: {},
                        performance: {},
                        codSummary: {},
                        managerOrders: [],
                        settlementHistory: []
                    }),
                    "managerDetail"
                );

               
            let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("AdminManagerPersonDetails").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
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

            _onRouteMatched: function (event) {

                this._managerId =
                    event.getParameter("arguments").id;

                this.loadDetails();
            },

            _getOrderState: function (status) {

                switch (
                    String(status || "").toLowerCase()
                ) {

                    case "delivered":
                        return "Success";

                    case "out_for_delivery":
                    case "processing":
                    case "picked_up":
                        return "Information";

                    case "returned":
                    case "cancelled":
                        return "Error";

                    case "confirmed":
                    case "ready_for_delivery":
                    case "ready_for_dispatch":
                        return "Warning";

                    default:
                        return "None";
                }
            },

            loadDetails: async function () {

                if (!this._managerId) {
                    return;
                }

                try {

                    const result = await this._request(
                        this._api(
                            "/admin/manager-persons/" +
                            encodeURIComponent(this._managerId)
                        )
                    );

                    const data = result.data || result;

                    const profile = data.profile || {};

                    profile.statusState =
                        String(profile.status || "")
                            .toLowerCase() === "active"
                            ? "Success"
                            : "Warning";

                    const managerOrders = (
                        data.managerOrders || []
                    ).map(function (order) {

                        order.customerName =
                            order.contact_name ||
                            order.full_name ||
                            "Customer";

                        order.orderState =
                            this._getOrderState(
                                order.order_status
                            );

                        return order;

                    }.bind(this));

                    this.getView()
                        .getModel("managerDetail")
                        .setData({
                            profile: profile,
                            performance: data.performance || {},
                            codSummary: data.codSummary || {},
                            managerOrders: managerOrders,
                            settlementHistory:
                                data.settlementHistory || []
                        });

                } catch (error) {

                    console.error(error);

                    MessageBox.error(
                        error.message ||
                        "Failed to load manager details"
                    );
                }
            },

            onRefresh: function () {

                this.loadDetails();

                MessageToast.show(
                    "Manager details refreshed"
                );
            },

          
onViewOrder: async function (oEvent) {
    const oContext = oEvent.getSource().getBindingContext("managerDetail");
    if (!oContext) {
        return;
    }

    const oOrder = oContext.getObject();

    const money = function (value) {
        const n = Number(value || 0);
        return n.toFixed(2);
    };

    const statusState = function (status) {
        const s = String(status || "").toLowerCase();

        if (["delivered", "completed", "collected", "received", "confirmed"].includes(s)) {
            return "Success";
        }

        if (["pending", "submitted", "out_for_delivery", "partial", "partially_received"].includes(s)) {
            return "Warning";
        }

        if (["rejected", "failed", "returned", "disputed", "cancelled"].includes(s)) {
            return "Error";
        }

        return "None";
    };

    const oData = {
        orderId: oOrder.order_id || oOrder.id || "-",
        orderNumber: oOrder.order_number || oOrder.order_id || oOrder.id || "-",

        orderStatus: oOrder.order_status || oOrder.status || "-",
        orderState: statusState(oOrder.order_status || oOrder.status),

        orderAmount: money(oOrder.total_amount || oOrder.order_amount || oOrder.amount),
        paymentMethod: oOrder.payment_method || "-",
        paymentStatus: oOrder.payment_status || "-",
        paymentState: statusState(oOrder.payment_status),

        customerName: oOrder.customerName || oOrder.contact_name || oOrder.full_name || "-",
        customerMobile: oOrder.contact_mobile || oOrder.customer_mobile || oOrder.mobile || "-",
        address: oOrder.address_snapshot || oOrder.delivery_address || oOrder.address || "-",

        deliveryPersonName: oOrder.deliveryPersonName || oOrder.delivery_person_name || oOrder.delivery_person_full_name || "-",
        deliveryPersonMobile: oOrder.deliveryPersonMobile || oOrder.delivery_person_mobile || "-",

        assignmentStatus: oOrder.assignment_status || "-",
        assignmentState: statusState(oOrder.assignment_status),

        assignedBy: oOrder.assigned_by_name || oOrder.manager_name || "-",
        assignedAt: oOrder.assigned_at || "-",
        assignmentNumber: oOrder.assignment_number || "-",

        expectedCOD: money(oOrder.expected_amount || oOrder.cod_expected || oOrder.cod_amount),
        collectedCOD: money(oOrder.collected_amount || oOrder.cod_collected),
        pendingCOD: money(oOrder.pending_amount || oOrder.cod_pending),

        codStatus: oOrder.collection_status || oOrder.cod_status || "-",
        codState: statusState(oOrder.collection_status || oOrder.cod_status),
        collectionMethod: oOrder.collection_method || "-",
        codRemarks: oOrder.cod_remarks || oOrder.collection_remarks || "-",

        settlementNumber: oOrder.settlement_number || "-",
        settlementStatus: oOrder.settlement_status || "-",
        settlementState: statusState(oOrder.settlement_status),

        submittedAmount: money(oOrder.submitted_amount),
        receivedAmount: money(oOrder.received_amount),
        settlementDifference: money(oOrder.difference_amount),
        receiptNumber: oOrder.receipt_number || "-"
    };

    this.getView().setModel(
        new JSONModel(oData),
        "orderDetail"
    );

    if (!this._oOrderDetailsDialog) {
        this._oOrderDetailsDialog = await Fragment.load({
            name: "vayvaFDMSStaffUI.view.admin.fragment.AdminManagerOrderDetails",
            controller: this
        });

        this.getView().addDependent(this._oOrderDetailsDialog);
    }

    this._oOrderDetailsDialog.open();
},

onCloseOrderDialog: function () {
    if (this._oOrderDetailsDialog) {
        this._oOrderDetailsDialog.close();
    }
},


            onNavBack: function () {

                const history = History.getInstance();

                if (history.getPreviousHash() !== undefined) {

                    window.history.go(-1);

                } else {

                    this.getOwnerComponent()
                        .getRouter()
                        .navTo(
                            "AdminViewManagerPersons",
                            {},
                            true
                        );
                }
            }

        }
    );
});