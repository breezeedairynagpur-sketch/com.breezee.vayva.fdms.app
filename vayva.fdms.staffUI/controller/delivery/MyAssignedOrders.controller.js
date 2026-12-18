
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/core/Fragment",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator",
    'sap/ui/core/BusyIndicator',"./formatter/formatter", 
], function (BaseController,
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,
    Fragment,
    Filter,
    FilterOperator,
    BusyIndicator,formatter
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.delivery.MyAssignedOrders",
        {
            formatter:formatter,
            onInit: function () {
                this.userDetail = this.getSession()?.user;

                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("MyAssignedOrders").attachPatternMatched(this._onRouteMatched, this);
            },

            _onRouteMatched: function (oEvent) {

                let bLoggedIn = this.setUpdateLoginUIFlag();

                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                    return;
                }

                // Get route query parameter
                let oQuery = oEvent.getParameter("arguments")["?query"] || {};

                let sFilter = oQuery.filter || "ALL";

                this.getView().setModel(
                    new JSONModel({ items: [] }),
                    "orders"
                );

                this.getView().setModel(
                    new JSONModel({
                        assigned: 0,
                        accepted: 0,
                        outForDelivery: 0,
                        delivered: 0
                    }),
                    "summary"
                );



                this.getView().setModel(
                    new JSONModel({
                        status: sFilter
                    }),
                    "filters"
                );

                this.loadAssignedOrders();
            },

            // ================================
            // API HELPERS
            // ================================

            _getToken: function () {

                // Change these keys to match your existing login implementation.
                return localStorage.getItem("token") ||
                    localStorage.getItem("accessToken") ||
                    "";
            },


            _request: async function (url, options) {

                options = options || {};

                const userDetail = this.getSession()?.user;

                if (!userDetail || !userDetail.id) {
                    throw new Error("Logged-in user details not found");
                }

                const method = (options.method || "GET").toUpperCase();

                const headers = Object.assign(
                    {
                        "Accept": "application/json"
                    },
                    options.headers || {}
                );

                const requestOptions = {
                    method: method,
                    credentials: "same-origin",
                    headers: headers
                };

                if (method !== "GET" && method !== "HEAD") {

                    headers["Content-Type"] = "application/json";

                    let bodyData = {};

                    if (options.body) {
                        bodyData = typeof options.body === "string"
                            ? JSON.parse(options.body)
                            : options.body;
                    }

                    requestOptions.body = JSON.stringify({
                        ...bodyData,
                        userDetail: {
                            id: userDetail.id,
                            role: userDetail.role
                        }
                    });
                }

                const response = await fetch(url, requestOptions);

                let result = {};

                try {
                    result = await response.json();
                } catch (e) {
                    result = {};
                }

                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message ||
                        result.error ||
                        "Request failed"
                    );
                }

                return result;
            },


            _api: function (path) {

                return "/api/manage-order-cash" + path;
            },

            // ================================
            // LOAD ASSIGNED ORDERS
            // ================================

            loadAssignedOrders: async function (searchValue) {
                BusyIndicator.show(1)
                const oView = this.getView();

                try {
                    oView.setBusy(true);

                    const oUser = this.userDetail;

                    if (!oUser || !oUser.id) {
                        throw new Error("User details missing");
                    }

                    const sUrl = this._api("/delivery/assigned-all-orders");

                    const oParams = new URLSearchParams({
                        id: String(oUser.id),
                        role: oUser.role || "",
                        search: searchValue || ""
                    });

                    const response = await fetch(
                        `${sUrl}?${oParams.toString()}`,
                        {
                            method: "GET",
                            credentials: "same-origin",
                            headers: {
                                "Accept": "application/json"
                            }
                        }
                    );

                    if (!response.ok) {
                        throw new Error("Failed to load assigned orders");
                    }

                    const oResult = await response.json();

                    if (!oResult.success) {
                        throw new Error("Unable to fetch assigned orders");
                    }

                    // Get API orders
                    let aOrders = Array.isArray(oResult.data)
                        ? oResult.data
                        : [];

                    // Normalize API response
                    aOrders = aOrders.map(function (order) {
                        return this._normalizeOrder(order);
                    }.bind(this));

                    // Set orders model
                    const oOrdersModel = oView.getModel("orders");

                    if (oOrdersModel) {
                        oOrdersModel.setData({
                            items: aOrders,
                            total: oResult.pagination?.total || aOrders.length
                        });
                    }

                    // Update summary
                    this._updateSummary(aOrders);

                    // Apply existing filters
                    this._applyFilter();
                    BusyIndicator.hide()

                } catch (error) {
                    console.error("Assigned orders loading error:", error);
                    BusyIndicator.hide()
                    MessageBox.error(
                        error.message || "Unable to load assigned orders. Please try again."
                    );

                } finally {
                    BusyIndicator.hide()
                    oView.setBusy(false);
                }
            },







            _normalizeOrder: function (order) {

                let address = {};

                try {
                    address = typeof order.address_snapshot === "string"
                        ? JSON.parse(order.address_snapshot)
                        : (order.address_snapshot || {});
                } catch (e) {
                    console.error("Invalid address snapshot", e);
                }

                const status = String(order.order_status || "").toLowerCase();

                return {
                    ...order,

                    // Common status property
                    status: status,
                    orderStatus: status,

                    orderId: order.order_number,
                    orderNumber: order.order_number,

                    // Customer
                    customerName: [
                        order.first_name,
                        order.last_name
                    ].filter(Boolean).join(" ") || order.contact_name || "Customer",

                    customerPhone: order.contact_mobile || address.contact_mobile || "",
                    alternatePhone: order.alternative_mobile || "",

                    // Address
                    deliveryAddress: [
                        order.address_line1 || address.address_line1,
                        order.address_line2 || address.address_line2
                    ].filter(Boolean).join(", "),

                    landmark: order.landmark || address.landmark || "",
                    city: order.city || address.city || "",
                    state: order.state || address.state || "",
                    country: order.country || address.country || "",
                    pincode: order.pincode || address.pincode || "",

                    fullAddress: [
                        order.address_line1 || address.address_line1,
                        order.address_line2 || address.address_line2,
                        order.landmark || address.landmark,
                        order.city || address.city,
                        order.state || address.state,
                        order.pincode || address.pincode,
                        order.country || address.country
                    ].filter(Boolean).join(", "),

                    // Payment
                    paymentMethod: order.payment_method || "",
                    paymentStatus: order.payment_status || "",

                    subtotal: Number(order.subtotal || 0),
                    discount: Number(order.discount_amount || 0),
                    deliveryCharge: Number(order.delivery_charge || 0),
                    totalAmount: Number(order.grand_total || 0),

                    codAmount: Number(order.cod_amount || 0),
                    paidAmount: Number(order.paid_amount || 0),
                    pendingAmount: Number(order.payment_due_amount || 0),

                    // Delivery
                    deliveryAgentId: order.delivery_agent_id,
                    assignmentId: order.assignment_id,
                    assignmentStatus: order.assignment_status,

                    // Dates
                    orderDate: order.order_date,
                    assignedAt: order.assigned_at,

                    // Instructions
                    remarks: order.delivery_instructions ||
                        address.delivery_instructions ||
                        order.customer_notes || "",

                    // Google Maps
                    latitude: Number(order.latitude || address.latitude || 0),
                    longitude: Number(order.longitude || address.longitude || 0),

                    mapLocationUrl: order.map_location_url ||
                        address.map_location_url || "",

                    // Product details
                    items: order.items || order.order_items || [],

                    // Dynamic action visibility
                    showAccept: status === "assigned",
                    showPickup: status === "accepted",
                    showOutForDelivery: status === "picked_up" || status === "rescheduled",
                    showDelivered: status === "out_for_delivery" ||
                        status === "delivery_attempted",
                    //  ||  status === "rescheduled",
                    showDeliveryAttempted: status === "out_for_delivery",
                    showReschedule: status === "delivery_attempted",
                    showInitiateReturn: status === "delivery_attempted",
                    showMarkReturned: status === "return_initiated",

                    // Status display
                    statusState: this._getStatusState(status)
                };
            },



            _getStatusState: function (status) {

                switch (status) {

                    case "delivered":
                        return "Success";

                    case "delivery_attempted":
                    case "rescheduled":
                    case "return_initiated":
                        return "Warning";

                    case "returned":
                        return "Error";

                    case "accepted":
                    case "picked_up":
                    case "out_for_delivery":
                        return "Information";

                    default:
                        return "None";
                }
            },

            _updateSummary: function (orders) {

                var summary = {
                    assigned: 0,
                    accepted: 0,
                    outForDelivery: 0,
                    delivered: 0
                };

                orders.forEach(function (order) {

                    switch (order.status) {

                        case "assigned":
                            summary.assigned++;
                            break;

                        case "accepted":
                        case "picked_up":
                            summary.accepted++;
                            break;

                        case "out_for_delivery":
                            summary.outForDelivery++;
                            break;

                        case "delivered":
                            summary.delivered++;
                            break;
                    }

                });

                this.getView().getModel("summary").setData(summary);
            },

            // ================================
            // FILTER
            // ================================

            onFilterChange: function () {

                this._applyFilter();
            },

            _applyFilter: function () {

                var status = this.getView()
                    .getModel("filters")
                    .getProperty("/status");

                var table = this.byId("assignedOrdersTable");

                var binding = table.getBinding("items");

                if (!binding) {
                    return;
                }

                if (status === "ALL") {

                    binding.filter([]);

                } else {

                    binding.filter([
                        new Filter(
                            "status",
                            FilterOperator.EQ,
                            status
                        )
                    ]);
                }
            },

            onRefresh: function () {
                 this.getView().setModel(
                    new JSONModel({
                        status: "ALL"
                    }),
                    "filters"
                );

                this.loadAssignedOrders();
            },

            // ================================
            // VIEW ORDER
            // ================================


            onViewOrder: async function (oEvent) {
                BusyIndicator.show(1)

                const oContext = oEvent.getSource()
                    .getBindingContext("orders");

                if (!oContext) {
                    MessageBox.error("Order information not found.");
                    return;
                }

                const oOrder = oContext.getObject();

                this.getView().setModel(
                    new JSONModel({
                        ...oOrder
                    }),
                    "detail"
                );

                if (!this._orderDetailsDialog) {

                    this._orderDetailsDialog = await Fragment.load({
                        id: this.getView().getId(),
                        name: "vayvaFDMSStaffUI.view.delivery.fragment.AssignedOrderDetails",
                        controller: this
                    });

                    this.getView().addDependent(
                        this._orderDetailsDialog
                    );
                }

                this._orderDetailsDialog.open();
                BusyIndicator.hide()
            },

            onCloseOrderDetails: function () {

                if (this._orderDetailsDialog) {
                    this._orderDetailsDialog.close();
                }
            },


            onCloseOrderDetails: function () {

                if (this._orderDetailsDialog) {
                    this._orderDetailsDialog.close();
                }
            },


            onGetDirections: function () {

                const oOrder = this.getView()
                    .getModel("detail")
                    .getData();

                const latitude = Number(oOrder.latitude);
                const longitude = Number(oOrder.longitude);

                if (
                    !Number.isFinite(latitude) ||
                    !Number.isFinite(longitude) ||
                    (latitude === 0 && longitude === 0)
                ) {
                    MessageBox.warning(
                        "Customer location coordinates are unavailable."
                    );
                    return;
                }

                const sUrl =
                    "https://www.google.com/maps/dir/?api=1" +
                    "&destination=" +
                    encodeURIComponent(latitude + "," + longitude) +
                    "&travelmode=driving";

                sap.m.URLHelper.redirect(sUrl, true);
            },




            onDetailDeliveryAction: function (sStatus, sMessage) {
                
                const oOrder = this.getView()
                    .getModel("detail")
                    .getData();

                MessageBox.confirm(
                    sMessage + " for order " + oOrder.order_number + "?",
                    {
                        actions: [
                            MessageBox.Action.YES,
                            MessageBox.Action.NO
                        ],

                        onClose: async function (sAction) {

                            if (sAction !== MessageBox.Action.YES) {
                                return;
                            }

                            await this._updateDeliveryStatus(
                                oOrder,
                                sStatus
                            );
                            this.onCloseOrderDetails()

                        }.bind(this)
                    }
                );
            },

            onDetailAcceptOrder: function () {
                const oOrder = this.getView().getModel("detail").getData();

                this._respondToAssignment(oOrder, true);
            },

            onDetailPickupOrder: function () {
                this.onDetailDeliveryAction(
                    "picked_up",
                    "Mark order as picked up"
                );
            },

            onDetailOutForDelivery: function () {
                this.onDetailDeliveryAction(
                    "out_for_delivery",
                    "Mark order as out for delivery"
                );
            },

            onDetailDelivered: function () {

                const oOrder = this.getView()
                    .getModel("detail")
                    .getData();

                if (oOrder.payment_method === "cod") {
                    this._openCODDeliveryDialog(oOrder);
                    return;
                }

                this.onDetailDeliveryAction(
                    "delivered",
                    "Mark order as delivered"
                );
            },

_openCODDeliveryDialog: function (oOrder) {

    const oInput = new sap.m.Input({
        type: "Number",
        value: String(oOrder.cod_amount || 0),
        width: "100%",
        placeholder: "Enter amount received"
    }).addStyleClass("vayvaCODInput");

    const oMethod = new sap.m.Select({
        width: "100%",
        selectedKey: "cash",
        items: [
            new sap.ui.core.Item({
                key: "cash",
                text: "Cash"
            }),
            new sap.ui.core.Item({
                key: "upi",
                text: "UPI"
            })
        ]
    }).addStyleClass("vayvaCODInput");

    const oRemarks = new sap.m.TextArea({
        width: "100%",
        rows: 3,
        placeholder: "Add collection remarks (optional)"
    }).addStyleClass("vayvaCODInput");

    const oDialog = new sap.m.Dialog({
        title: "COD Collection",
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
                            }).addStyleClass("vayvaCODHeroIcon"),

                            new sap.m.VBox({
                                items: [
                                    new sap.m.Title({
                                        text: "Collect Customer Payment",
                                        level: "H3"
                                    }).addStyleClass("vayvaCODHeroTitle"),

                                    new sap.m.Text({
                                        text: "Verify the amount before completing delivery"
                                    }).addStyleClass("vayvaCODHeroSubtitle")
                                ]
                            })
                        ]
                    }).addStyleClass("vayvaCODHero"),

                    new sap.m.VBox({
                        items: [
                            new sap.m.Label({
                                text: "ORDER NUMBER"
                            }).addStyleClass("vayvaCODLabel"),

                            new sap.m.Text({
                                text: oOrder.order_number || "-"
                            }).addStyleClass("vayvaCODOrderNumber"),

                            new sap.m.Label({
                                text: "ORDER COD AMOUNT"
                            }).addStyleClass("vayvaCODLabel"),

                            new sap.m.ObjectNumber({
                                number: Number(oOrder.cod_amount || 0).toFixed(2),
                                unit: "₹",
                                emphasized: true
                            }).addStyleClass("vayvaCODAmount")
                        ]
                    }).addStyleClass("vayvaCODSummary"),

                    new sap.m.VBox({
                        items: [
                            new sap.m.Label({
                                text: "Amount Received"
                            }).addStyleClass("vayvaCODFieldLabel"),

                            oInput,

                            new sap.m.Label({
                                text: "Collection Method"
                            }).addStyleClass("vayvaCODFieldLabel"),

                            oMethod,

                            new sap.m.Label({
                                text: "Remarks"
                            }).addStyleClass("vayvaCODFieldLabel"),

                            oRemarks
                        ]
                    }).addStyleClass("vayvaCODForm")
                ]
            }).addStyleClass("vayvaCODContent")
        ],

        beginButton: new sap.m.Button({
            text: "Received and Delivered",
            icon: "sap-icon://accept",
            type: "Accept",

            press: async function () {
                BusyIndicator.show(1)

                const amount = Number(oInput.getValue());
                const orderAmount = Number(oOrder.cod_amount || 0);

                if (!Number.isFinite(amount) || amount < 0) {
                    sap.m.MessageBox.error(
                        "Please enter a valid collected amount"
                    );
                    return;
                }

                if (amount > orderAmount) {
                    sap.m.MessageBox.error(
                        "Collected amount cannot exceed the COD amount"
                    );
                    return;
                }

                oDialog.close();

                await this._completeCODDelivery(
                    oOrder,
                    amount,
                    oMethod.getSelectedKey(),
                    oRemarks.getValue()
                );
                BusyIndicator.hide()

            }.bind(this)
        }).addStyleClass("vayvaCODConfirmButton"),

        endButton: new sap.m.Button({
            text: "Cancel",
            press: function () {
                oDialog.close();
            }
        }).addStyleClass("vayvaCODCancelButton"),

        afterClose: function () {
            oDialog.destroy();
        }
    }).addStyleClass("vayvaCODDialog");

    oDialog.open();
},

            _openCODDeliveryDialogBK: function (oOrder) {

                const oInput = new sap.m.Input({
                    type: "Number",
                    value: String(oOrder.cod_amount || 0),
                    width: "80%"
                });

                const oMethod = new sap.m.Select({
                    width: "80%",
                    selectedKey: "cash",
                    items: [
                        new sap.ui.core.Item({
                            key: "cash",
                            text: "Cash"
                        }),
                        new sap.ui.core.Item({
                            key: "upi",
                            text: "UPI"
                        })
                    ]
                });

                const oRemarks = new sap.m.TextArea({
                    width: "80%",
                    rows: 2,
                    placeholder: "Remarks (optional)"
                });

                const oDialog = new sap.m.Dialog({
                    title: "COD Collection",
                    contentWidth: "350px",
                    content: [
                        new sap.m.VBox({
                            width: "100%",
                            items: [
                                new sap.m.Label({
                                    text: "Order Number"
                                }),
                                new sap.m.Text({
                                    text: oOrder.order_number
                                }),

                                new sap.m.Label({
                                    text: "Order Amount"
                                }),
                                new sap.m.ObjectNumber({
                                    number: Number(oOrder.cod_amount || 0).toFixed(2),
                                    unit: "₹"
                                }),

                                new sap.m.Label({
                                    text: "Amount Received"
                                }),
                                oInput,

                                new sap.m.Label({
                                    text: "Collection Method"
                                }),
                                oMethod,

                                new sap.m.Label({
                                    text: "Remarks"
                                }),
                                oRemarks
                            ]
                        }).addStyleClass("sapUiSmallMargin")
                    ],

                    beginButton: new sap.m.Button({
                        text: "Received and Delivered",
                        type: "Accept",

                        press: async function () {

                            const amount = Number(oInput.getValue());

                            if (!Number.isFinite(amount) || amount < 0) {
                                sap.m.MessageBox.error(
                                    "Please enter a valid collected amount"
                                );
                                return;
                            }

                            if (amount > Number(oOrder.total_amount)) {
                                sap.m.MessageBox.error(
                                    "Collected amount cannot exceed order amount"
                                );
                                return;
                            }

                            oDialog.close();

                            await this._completeCODDelivery(
                                oOrder,
                                amount,
                                oMethod.getSelectedKey(),
                                oRemarks.getValue()
                            );

                        }.bind(this)
                    }),

                    endButton: new sap.m.Button({
                        text: "Cancel",
                        press: function () {
                            oDialog.close();
                        }
                    }),

                    afterClose: function () {
                        oDialog.destroy();
                    }
                });

                oDialog.open();
            },
            _completeCODDelivery: async function (
                oOrder,
                amount,
                method,
                remarks
            ) {

                try {

                    // Step 1: Update delivery status
                    await this._request(
                        this._api(
                            "/orders/" + oOrder.id + "/delivery-action"
                        ),
                        {
                            method: "PATCH",
                            body: {
                                status: "delivered",
                                remarks: remarks || "Order delivered"
                            }
                        }
                    );

                    // Step 2: Record COD collection
                    await this._request(
                        this._api(
                            "/orders/" + oOrder.id + "/cod-collection"
                        ),
                        {
                            method: "POST",
                            body: {
                                amount: amount,
                                method: method,
                                remarks: remarks || "COD collected during delivery"
                            }
                        }
                    );

                    MessageToast.show(
                        "Amount received and order delivered successfully"
                    );

                    // Step 3: Refresh orders
                    await this.loadAssignedOrders();

                    this._refreshDetailOrder(oOrder.id);

                } catch (error) {

                    MessageBox.error(
                        "Delivery/COD update failed: " + error.message +
                        "\n\nIf the order was already marked delivered, " +
                        "verify the COD collection before retrying."
                    );

                }
            },



            onDetailDeliveryAttempted: function () {
                this.onDetailDeliveryAction(
                    "delivery_attempted",
                    "Mark delivery as attempted"
                );
            },

            onDetailReschedule: function () {
                this.onDetailDeliveryAction(
                    "rescheduled",
                    "Reschedule delivery"
                );
            },

            onDetailInitiateReturn: function () {
                this.onDetailDeliveryAction(
                    "return_initiated",
                    "Initiate return"
                );
            },

            onDetailMarkReturned: function () {
                this.onDetailDeliveryAction(
                    "returned",
                    "Mark order as returned"
                );
            },



            // ================================
            // ACCEPT ASSIGNMENT
            // ================================

            onAcceptOrder: function (event) {

                var context = event.getSource()
                    .getBindingContext("orders");

                var order = context.getObject();

                MessageBox.confirm(
                    "Accept delivery for order " +
                    order.order_number + "?",
                    {
                        actions: [
                            MessageBox.Action.YES,
                            MessageBox.Action.NO
                        ],

                        onClose: function (action) {

                            if (action === MessageBox.Action.YES) {

                                this._respondToAssignment(
                                    order,
                                    true
                                );
                            }

                        }.bind(this)
                    }
                );
            },


            _respondToAssignment: async function (
                order,
                accept,
                reason
            ) {
                try {

                    const result = await this._request(
                        this._api(
                            "/assignments/" +
                            order.assignment_id +
                            "/respond"
                        ),
                        {
                            method: "PATCH",
                            body: {
                                accept: accept,
                                reason: reason || undefined
                            }
                        }
                    );

                    MessageToast.show(
                        accept
                            ? "Order accepted successfully"
                            : "Assignment rejected successfully"
                    );

                    await this.loadAssignedOrders();

                    this._refreshDetailOrder(order.id);

                } catch (error) {

                    MessageBox.error(
                        "Assignment update failed: " + error.message
                    );
                }
            },

            _refreshDetailOrder: function (orderId) {

                const oOrdersModel = this.getView().getModel("orders");
                const oDetailModel = this.getView().getModel("detail");

                if (!oOrdersModel || !oDetailModel) {
                    return;
                }

                const aOrders = oOrdersModel.getProperty("/items") || [];

                const oUpdatedOrder = aOrders.find(function (item) {
                    return String(item.id) === String(orderId);
                });

                if (oUpdatedOrder) {
                    oDetailModel.setData({
                        ...oUpdatedOrder
                    });
                }
            },


            // ================================
            // REJECT ASSIGNMENT
            // ================================

            onRejectOrder: function (event) {

                var context = event.getSource()
                    .getBindingContext("orders");

                var order = context.getObject();

                MessageBox.prompt(
                    "Enter the reason for rejecting this assignment",
                    {
                        title: "Reject Assignment",

                        placeholder: "Reason",

                        actions: [
                            MessageBox.Action.OK,
                            MessageBox.Action.CANCEL
                        ],

                        onClose: function (action, value) {

                            if (
                                action === MessageBox.Action.OK &&
                                value &&
                                value.trim()
                            ) {

                                this._respondToAssignment(
                                    order,
                                    false,
                                    value.trim()
                                );
                            }

                        }.bind(this)
                    }
                );
            },

            // ================================
            // PICKUP
            // ================================

            onPickupOrder: function (event) {

                var context = event.getSource()
                    .getBindingContext("orders");

                var order = context.getObject();

                MessageBox.confirm(
                    "Mark order " +
                    order.order_number +
                    " as picked up?",
                    {
                        onClose: function (action) {

                            if (
                                action === MessageBox.Action.OK
                            ) {

                                this._updateDeliveryStatus(
                                    order,
                                    "picked_up"
                                );
                            }

                        }.bind(this)
                    }
                );
            },

            // ================================
            // OUT FOR DELIVERY
            // ================================

            onOutForDelivery: function (event) {

                var context = event.getSource()
                    .getBindingContext("orders");

                var order = context.getObject();

                MessageBox.confirm(
                    "Mark order " +
                    order.order_number +
                    " as Out for Delivery?",
                    {
                        onClose: function (action) {

                            if (
                                action === MessageBox.Action.OK
                            ) {

                                this._updateDeliveryStatus(
                                    order,
                                    "out_for_delivery"
                                );
                            }

                        }.bind(this)
                    }
                );
            },



            _updateDeliveryStatus: async function (order, status) {
                BusyIndicator.show(1)
                try {

                    const result = await this._request(
                        this._api(
                            "/orders/" + order.id + "/delivery-action"
                        ),
                        {
                            method: "PATCH",
                            body: {
                                status: status
                            }
                        }
                    );

                    MessageToast.show(
                        result.message || "Delivery status updated successfully"
                    );

                    await this.loadAssignedOrders();

                    this._refreshDetailOrder(order.id);
                    BusyIndicator.hide(1)

                } catch (error) {
                    BusyIndicator.hide(1)
                    MessageBox.error(
                        "Delivery update failed: " + error.message
                    );
                }
            },



            onGetRowDirections: function (oEvent) {

                const oContext = oEvent.getSource()
                    .getBindingContext("orders");

                if (!oContext) {
                    MessageBox.error("Order information not found.");
                    return;
                }

                const oOrder = oContext.getObject();

                const latitude = Number(oOrder.latitude || 0);
                const longitude = Number(oOrder.longitude || 0);

                let sDestination = "";

                // Prefer coordinates
                if (
                    latitude !== 0 &&
                    longitude !== 0 &&
                    Number.isFinite(latitude) &&
                    Number.isFinite(longitude)
                ) {
                    sDestination = latitude + "," + longitude;
                } else if (oOrder.fullAddress) {
                    // Fallback to address
                    sDestination = oOrder.fullAddress;
                }

                if (!sDestination) {
                    MessageBox.warning(
                        "Customer delivery address is unavailable."
                    );
                    return;
                }

                const sUrl =
                    "https://www.google.com/maps/dir/?api=1" +
                    "&destination=" +
                    encodeURIComponent(sDestination) +
                    "&travelmode=driving";

                sap.m.URLHelper.redirect(sUrl, true);
            },

            onMakeCall: function (oEvent) {

                const oContext = oEvent.getSource()
                    .getBindingContext("orders");

                if (!oContext) {
                    MessageBox.error("Order information not found.");
                    return;
                }

                const oOrder = oContext.getObject();

                const sPhone = String(
                    oOrder.customerPhone || ""
                ).replace(/[^\d+]/g, "");

                if (!sPhone) {
                    MessageBox.warning(
                        "Customer mobile number is unavailable."
                    );
                    return;
                }

                sap.m.URLHelper.redirect(
                    "tel:" + sPhone,
                    true
                );
            },


        }
    );
});
