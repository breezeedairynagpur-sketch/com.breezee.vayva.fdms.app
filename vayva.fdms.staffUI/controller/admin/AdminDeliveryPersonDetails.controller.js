sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/core/routing/History",
    'sap/ui/core/BusyIndicator'
], function (
    BaseController,
    Controller,
    JSONModel,
    MessageBox,
    MessageToast,
    History,BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.AdminDeliveryPersonDetails",
        {

            onInit: function () {

                this._personId = null;

                this.getView().setModel(
                    new JSONModel({
                        profile: {},
                        performance: {},
                        codSummary: {},
                        assignedOrders: [],
                        deliveryHistory: []
                    }),
                    "deliveryDetail"
                );

               
           let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("AdminDeliveryPersonDetails").attachPatternMatched(this._onRouteMatched, this);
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
                BusyIndicator.show(1)

                options = options || {};

                const response = await fetch(url, {
                    ...options,
                    headers: {
                        "Content-Type": "application/json",
                        ...(options.headers || {})
                    }
                });
                const result = await response.json();

BusyIndicator.hide()
                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message || "Request failed"
                    );
                }
                
                return result;
            },

            _onRouteMatched: function (event) {

                this._personId = event.getParameter(
                    "arguments"
                ).id;

                this.getView().setModel(
                    new JSONModel({
                        profile: {},
                        performance: {},
                        codSummary: {},
                        assignedOrders: [],
                        deliveryHistory: []
                    }),
                    "deliveryDetail"
                );
                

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

                    case "order_placed":
                    case "confirmed":
                    case "delivery_attempted":
                        return "Warning";

                    default:
                        return "None";
                }
            },

            loadDetails: async function () {

                if (!this._personId) {
                    return;
                }

                try {

                    const result = await this._request(
                        this._api(
                            "/admin/delivery-persons/" +
                            encodeURIComponent(this._personId)
                        )
                    );

                    const data = result.data || result;

                    const profile = data.profile || {};

                    profile.fullName = [
                        profile.first_name,
                        profile.last_name
                    ]
                        .filter(Boolean)
                        .join(" ") || "Delivery Person";

                    profile.statusState =
                        String(profile.status || "")
                            .toLowerCase() === "active"
                            ? "Success"
                            : "Warning";

                    const assignedOrders = (
                        data.assignedOrders || []
                    ).map(function (order) {

                        order.customerName =
                            order.contact_name ||
                            [
                                order.first_name,
                                order.last_name
                            ]
                                .filter(Boolean)
                                .join(" ") ||
                            "Customer";

                        order.assignedByName = [
                            order.assignedByFirstName,
                            order.assignedByLastName
                        ]
                            .filter(Boolean)
                            .join(" ") || "Unknown";

                        order.orderState =
                            this._getOrderState(
                                order.order_status
                            );

                        return order;

                    }.bind(this));

                    this.getView()
                        .getModel("deliveryDetail")
                        .setData({
                            profile: profile,
                            performance: data.performance || {},
                            codSummary: data.codSummary || {},
                            assignedOrders: assignedOrders,
                            deliveryHistory:
                                data.deliveryHistory || []
                        });

                } catch (error) {

                    console.error(error);

                    MessageBox.error(
                        error.message ||
                        "Failed to load delivery person details"
                    );
                }
            },

            onRefresh: function () {

                this.loadDetails();

                MessageToast.show(
                    "Details refreshed"
                );
            },

            onViewOrderDetails: function (event) {

                const context =
                    event.getSource().getBindingContext(
                        "deliveryDetail"
                    );

                if (!context) {
                    return;
                }

                const order = context.getObject();

               

                const details = [

                    "Order: " + (
                        order.order_number || order.orderId
                    ),

                    "Customer: " + order.customerName,

                    "Phone: " + (
                        order.contact_mobile || "N/A"
                    ),

                    

                    "Order Amount: ₹" + (
                        order.grand_total || 0
                    ),

                    "Payment Method: " + (
                        order.payment_method || "N/A"
                    ),

                    "Payment Status: " + (
                        order.payment_status || "N/A"
                    ),

                    "Order Status: " + (
                        order.order_status || "N/A"
                    ),

                    "Assignment Status: " + (
                        order.assignment_status || "N/A"
                    ),

                    "Assigned By: " + (
                        order.assignedByName || "N/A"
                    ),

                    "Assigned Date: " + (
                        order.assigned_at || "N/A"
                    ),

                    "Accepted Date: " + (
                        order.responded_at || "N/A"
                    ),

                    "Picked Up: " + (
                        order.picked_up_at || "N/A"
                    ),

                    "Completed: " + (
                        order.completed_at || "N/A"
                    ),

                    "Assignment Remarks: " + (
                        order.assignmentRemarks || "N/A"
                    ),

                    "Rejection Reason: " + (
                        order.rejection_reason || "N/A"
                    ),

                    "Reassignment Reason: " + (
                        order.reassignment_reason || "N/A"
                    ),

                    "COD Expected: ₹" + (
                        order.expected_amount || 0
                    ),

                    "COD Collected: ₹" + (
                        order.collected_amount || 0
                    ),

                    "COD Pending: ₹" + (
                        order.pending_amount || 0
                    ),

                    "Collection Status: " + (
                        order.collection_status || "N/A"
                    ),

                    "Collection Method: " + (
                        order.collection_method || "N/A"
                    ),

                    "Collected Date: " + (
                        order.collected_at || "N/A"
                    ),

                    "Collection Remarks: " + (
                        order.collectionRemarks || "N/A"
                    ),

                    "Settlement Number: " + (
                        order.settlement_number || "N/A"
                    ),

                    "Settlement Status: " + (
                        order.settlement_status || "N/A"
                    ),

                    "Settlement Submitted: ₹" + (
                        order.submitted_amount || 0
                    ),

                    "Settlement Received: ₹" + (
                        order.received_amount || 0
                    ),

                    "Settlement Confirmed: " + (
                        order.settlementConfirmedAt || "N/A"
                    )

                ].join("\n\n");

                MessageBox.information(
                    details,
                    {
                        title: "Order Details",
                        contentWidth: "40rem"
                    }
                );
            },

            onNavBack: function () {

                const history = History.getInstance();

                if (history.getPreviousHash() !== undefined) {
                    window.history.go(-1);
                } else {
                    this.getOwnerComponent()
                        .getRouter()
                        .navTo(
                            "AdminViewDeliveryPersons",
                            {},
                            true
                        );
                }
            }

        }
    );
});