sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/core/format/DateFormat",
    "./formatter/formatter", 
    'sap/ui/core/BusyIndicator'
], function (BaseController,
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,
    DateFormat,formatter,BusyIndicator
) {
    "use strict";

    return BaseController.extend("vayvaFDMSStaffUI.controller.admin.Coupons", {

        API: "/api/admin/coupons",
formatter:formatter,
        onInit: function () {
            
        let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("Coupons").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                this.getView().setModel(new JSONModel({
                coupons: [],
                kpis: {},
                search: "",
                statusFilter: "",
                typeFilter: ""
            }), "coupon");

            this.getView().setModel(new JSONModel({
                coupon: {},
                history: [],
                kpis: {},
                search: "",
                orderStatus: "",
                paymentStatus: "",
                dateFrom: "",
                dateTo: ""
            }), "history");

            this._loadCoupons();
            },

        _request: async function (url, options) {
            BusyIndicator.show()
            const response = await fetch(url, {
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                ...(options || {})
            });

            const result = await response.json();
            BusyIndicator.hide()
            if (!response.ok || result.success === false) {
                throw new Error(result.message || "Request failed");
            }

            return result.data !== undefined
                ? result.data
                : result;
        },

        _loadCoupons: async function () {
            try {
                const model = this.getView().getModel("coupon");

                const params = new URLSearchParams();

                if (model.getProperty("/search")) {
                    params.set("search", model.getProperty("/search"));
                }

                if (model.getProperty("/statusFilter")) {
                    params.set("status", model.getProperty("/statusFilter"));
                }

                if (model.getProperty("/typeFilter")) {
                    params.set("discountType", model.getProperty("/typeFilter"));
                }

                const data = await this._request(
                    this.API + "?" + params.toString()
                );

                model.setProperty("/coupons", data.coupons || []);
                model.setProperty("/kpis", data.kpis || {});

            } catch (e) {
                MessageBox.error(e.message);
            }
        },

        onSearch: function () {
            this._loadCoupons();
        },

        onFilterChange: function () {
            this._loadCoupons();
        },

        onClearFilters: function () {
            const model = this.getView().getModel("coupon");

            model.setProperty("/search", "");
            model.setProperty("/statusFilter", "");
            model.setProperty("/typeFilter", "");

            this._loadCoupons();
        },

        onCreateCoupon: function () {
    this._openCouponDialog({
        id: null,
        coupon_code: "",
        discount_type: "percentage",
        discount_value: "",
        min_order_amount: "0",
        max_discount: "",
        start_date: "",
        expiry_date: "",
        status: 1,
        statusBool: true
    });
},

onEditCoupon: function (event) {
    const context = event.getSource().getBindingContext("coupon");
    const coupon = context.getObject();

    this._openCouponDialog({
        id: coupon.id,
        coupon_code: coupon.coupon_code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        min_order_amount: coupon.min_order_amount,
        max_discount: coupon.max_discount,
        start_date: this._toDateTimeInput(coupon.start_date),
        expiry_date: this._toDateTimeInput(coupon.expiry_date),
        status: Number(coupon.status),
        statusBool: Number(coupon.status) === 1
    });
},

_toDateTimeInput: function (value) {
    if (!value) return "";

    const date = new Date(value);

    if (isNaN(date.getTime())) {
        return String(value).replace("T", " ").substring(0, 19);
    }

    const pad = n => String(n).padStart(2, "0");

    return date.getFullYear() + "-" +
        pad(date.getMonth() + 1) + "-" +
        pad(date.getDate()) + " " +
        pad(date.getHours()) + ":" +
        pad(date.getMinutes()) + ":" +
        pad(date.getSeconds());
},

_openCouponDialog: function (data) {

    this._applyDiscountTypeUI(data);

    this.getView().setModel(
        new JSONModel(data),
        "editCoupon"
    );

    if (!this._couponDialog) {
        this._couponDialog = sap.ui.xmlfragment(
            "vayvaFDMSStaffUI.view.admin.fragment.CouponEditDialog",
            this
        );

        this.getView().addDependent(this._couponDialog);
    }

    this._couponDialog.open();
},

_applyDiscountTypeUI: function (data) {

    if (data.discount_type === "percentage") {
        data.discountValueLabel = "Discount Percentage (%)";
        data.discountValuePlaceholder = "Example: 10";
        data.discountValueHelp =
            "Enter the percentage to deduct from the eligible order amount.";
        data.showMaxDiscount = true;
    } else {
        data.discountValueLabel = "Discount Amount (₹)";
        data.discountValuePlaceholder = "Example: 50";
        data.discountValueHelp =
            "Enter the fixed amount to deduct from the eligible order amount.";
        data.showMaxDiscount = false;
        data.max_discount = "";
    }
},

onDiscountTypeChange: function (event) {

    const selectedType = event.getParameter("selectedItem").getKey();

    const model = this.getView().getModel("editCoupon");

    const data = model.getData();

    data.discount_type = selectedType;

    this._applyDiscountTypeUI(data);

    model.setData(data);
},

onEditCouponStatusChange: function (event) {

    const enabled = event.getParameter("state");

    const model = this.getView().getModel("editCoupon");

    model.setProperty("/statusBool", enabled);
    model.setProperty("/status", enabled ? 1 : 0);
},

       onSaveCoupon: async function () {

    const data = this.getView()
        .getModel("editCoupon")
        .getData();

    const couponCode = String(data.coupon_code || "").trim();

    if (!couponCode) {
        MessageBox.warning("Enter coupon code");
        return;
    }

    const discountValue = Number(data.discount_value);

    if (!Number.isFinite(discountValue) || discountValue <= 0) {
        MessageBox.warning("Enter a valid discount value");
        return;
    }

    if (data.discount_type === "percentage" && discountValue > 100) {
        MessageBox.warning("Percentage cannot exceed 100");
        return;
    }

    const minOrder = Number(data.min_order_amount || 0);

    if (!Number.isFinite(minOrder) || minOrder < 0) {
        MessageBox.warning("Enter a valid minimum order amount");
        return;
    }

    if (data.discount_type === "percentage") {
        if (data.max_discount !== "" && data.max_discount != null) {
            const maxDiscount = Number(data.max_discount);

            if (!Number.isFinite(maxDiscount) || maxDiscount <= 0) {
                MessageBox.warning("Enter a valid maximum discount");
                return;
            }
        }
    }

    const payload = {
        coupon_code: couponCode.toUpperCase(),
        discount_type: data.discount_type,
        discount_value: discountValue,
        min_order_amount: minOrder,
        max_discount: data.discount_type === "percentage"
            ? (data.max_discount === "" || data.max_discount == null
                ? null
                : Number(data.max_discount))
            : null,
        start_date: data.start_date || null,
        expiry_date: data.expiry_date || null,
        status: data.statusBool ? 1 : 0
    };

    try {

        const id = data.id;

        if (id) {
            await this._request(
                this.API + "/" + id,
                {
                    method: "PUT",
                    body: JSON.stringify(payload)
                }
            );
        } else {
            await this._request(
                this.API,
                {
                    method: "POST",
                    body: JSON.stringify(payload)
                }
            );
        }

        this._couponDialog.close();

        MessageToast.show("Coupon saved successfully");

        await this._loadCoupons();

    } catch (e) {
        MessageBox.error(e.message);
    }
},

        onCloseCouponDialog: function () {
            if (this._couponDialog) {
                this._couponDialog.close();
            }
        },

        onToggleCoupon: async function (event) {
            const context = event.getSource().getBindingContext("coupon");
            const coupon = context.getObject();

            const newStatus = Number(coupon.status) === 1 ? 0 : 1;

            try {
                await this._request(
                    this.API + "/" + coupon.id + "/status",
                    {
                        method: "PATCH",
                        body: JSON.stringify({
                            status: newStatus
                        })
                    }
                );

                MessageToast.show("Coupon status updated");
                this._loadCoupons();

            } catch (e) {
                MessageBox.error(e.message);
            }
        },

        onDeleteCoupon: function (event) {
            const context = event.getSource().getBindingContext("coupon");
            const coupon = context.getObject();

            MessageBox.confirm(
                "Delete coupon " + coupon.coupon_code + "?",
                {
                    onClose: async function (action) {
                        if (action !== MessageBox.Action.OK) return;

                        try {
                            await this._request(
                                this.API + "/" + coupon.id,
                                {
                                    method: "DELETE"
                                }
                            );

                            MessageToast.show("Coupon deleted");
                            this._loadCoupons();

                        } catch (e) {
                            MessageBox.error(e.message);
                        }
                    }.bind(this)
                }
            );
        },

        onCouponHistory: async function (event) {
            const context = event.getSource().getBindingContext("coupon");
            const coupon = context.getObject();

            this.getView().getModel("history").setData({
                coupon: coupon,
                history: [],
                kpis: {},
                search: "",
                orderStatus: "",
                paymentStatus: "",
                dateFrom: "",
                dateTo: ""
            });

            if (!this._historyDialog) {
                this._historyDialog = sap.ui.xmlfragment(
                    "vayvaFDMSStaffUI.view.admin.fragment.CouponHistoryDialog",
                    this
                );

                this.getView().addDependent(this._historyDialog);
            }

            this._historyDialog.open();

            await this._loadHistory(coupon.id);
        },

        _loadHistory: async function (couponId) {
            try {
                const model = this.getView().getModel("history");
                const params = new URLSearchParams();

                [
                    "search",
                    "orderStatus",
                    "paymentStatus",
                    "dateFrom",
                    "dateTo"
                ].forEach(function (key) {
                    const value = model.getProperty("/" + key);

                    if (value) {
                        params.set(key, value);
                    }
                });

                const data = await this._request(
                    this.API + "/" + couponId +
                    "/history?" + params.toString()
                );

                model.setProperty("/history", data.history || []);
                model.setProperty("/kpis", data.kpis || {});

            } catch (e) {
                MessageBox.error(e.message);
            }
        },

        onHistoryFilter: function () {
            const couponId = this.getView()
                .getModel("history")
                .getProperty("/coupon/id");

            this._loadHistory(couponId);
        },

        onClearHistoryFilters: function () {
            const model = this.getView().getModel("history");

            model.setProperty("/search", "");
            model.setProperty("/orderStatus", "");
            model.setProperty("/paymentStatus", "");
            model.setProperty("/dateFrom", "");
            model.setProperty("/dateTo", "");

            this.onHistoryFilter();
        },

        onCloseHistory: function () {
            if (this._historyDialog) {
                this._historyDialog.close();
            }
        },

        formatDiscount: function (type, value, maxDiscount) {
            if (type === "percentage") {
                const text = value + "%";

                if (maxDiscount != null && maxDiscount !== "") {
                    return text + " (Max ₹" + maxDiscount + ")";
                }

                return text;
            }

            return "₹" + value;
        },

        formatCouponStatus: function (status) {
            if (status === "active") return "Active";
            if (status === "inactive") return "Disabled";
            if (status === "expired") return "Expired";
            if (status === "scheduled") return "Scheduled";

            return status || "-";
        },

        formatStatusState: function (status) {
            if (status === "active") return "Success";
            if (status === "inactive") return "Error";
            if (status === "expired") return "Warning";
            if (status === "scheduled") return "Information";

            return "None";
        },

        formatDate: function (value) {
            if (!value) return "-";

            const date = new Date(value);

            if (isNaN(date.getTime())) {
                return value;
            }

            return DateFormat.getDateTimeInstance({
                pattern: "dd MMM yyyy, hh:mm a"
            }).format(date);
        },

        formatAmount: function (value) {
            return Number(value || 0).toFixed(2);
        },

        onEditCouponStatusChange: function (event) {
    this.getView()
        .getModel("editCoupon")
        .setProperty(
            "/status",
            event.getParameter("state") ? 1 : 0
        );
},
onEditCouponStatusChange: function (event) {
    this.getView()
        .getModel("editCoupon")
        .setProperty(
            "/status",
            event.getParameter("state") ? 1 : 0
        );
},


    });
});