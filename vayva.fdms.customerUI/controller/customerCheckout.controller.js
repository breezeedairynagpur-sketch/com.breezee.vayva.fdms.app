
sap.ui.define([
    "./BaseController",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "vayvaFDMSCustomerUI/util/MapHelper",
    'sap/ui/core/BusyIndicator'
], function (BaseController, JSONModel, MessageToast, MessageBox, MapHelper,BusyIndicator) {
    "use strict";

    return BaseController.extend("vayvaFDMSCustomerUI.controller.customerCheckout", {

        // =========================================================
        // INITIALIZATION
        // =========================================================

        onInit: function () {

            this._bSubmittingOrder = false;
            this._bVerifyingPayment = false;
            this._bRefreshingCheckout = false;
            this._bOrderCreated = false;

            this._iCheckoutRequest = 0;

            this.getView()
                .byId("idCustomerCheckoutContainer")
                .setVisible(false);

            this._customer = this.getSession()?.user;

            var oRoute = this.getOwnerComponent()
                .getRouter()
                .getRoute("customerCheckout");

            oRoute.attachPatternMatched(
                this._onRouteMatched,
                this
            );
        },


        // =========================================================
        // ROUTE MATCHED
        // =========================================================

        _onRouteMatched: async function () {

            var oSessionUser = this.getSession()?.user;

            this._customer = oSessionUser;

            if (!oSessionUser || !oSessionUser.id) {

                this.getOwnerComponent()
                    .getRouter()
                    .navTo("home", {}, true);

                return;
            }

            var bLoggedIn = this.setUpdateLoginUIFlag();

            if (!bLoggedIn) {

                this.getOwnerComponent()
                    .getRouter()
                    .navTo("home", {}, true);

                return;
            }

            var aCart = this.getCustomerCart();

            if (!aCart || !aCart.length) {

                this.getView()
                    .byId("idCustomerCheckoutContainer")
                    .setVisible(false);

                this.getOwnerComponent()
                    .getRouter()
                    .navTo("home", {}, true);

                return;
            }

            this.getView()
                .byId("idCustomerCheckoutContainer")
                .setVisible(true);

            // Do not reset an active payment/order lock here.
            // A controller may be reused when navigating back.

            await this._setModels();
        },


        // =========================================================
        // INITIALIZE CHECKOUT MODELS
        // =========================================================

        _setModels: async function () {

            var oAddress = await this.getAddress();

            var oCheckoutModel = new JSONModel({

                step: 1,

                couponCode: "",
                couponDiscount: 0,

                subtotal: 0,
                deliveryCharge: 0,
                codCharge: 0,
                total: 0,

                freeDeliveryApplied: false,
                minimumOrderAmount: 0,
                maximumOrderAmount: null,

                estimated_delivery_date: "",

                availablePaymentMethods: {
                    cod: true,
                    online: true
                },

                makeDefaultAddress: false,

                paymentIndex: 0,
                paymentMethod: "cod",

                address: oAddress,

                order: {
                    order_id: "",
                    order_number: "",
                    order_status: "",
                    payment_status: "",
                    payment_method: "",
                    payment_transaction_id: "",
                    grand_total: 0,
                    paid_amount: 0,
                    payment_due_amount: 0,
                    razorpay: null
                }

            });

            this.getView().setModel(
                oCheckoutModel,
                "checkout"
            );

            this.getView().setModel(
                new JSONModel([]),
                "cart"
            );

            await this._refreshCheckoutSummary("");
        },


        // =========================================================
        // CHECKOUT SUMMARY
        // =========================================================

        _refreshCheckoutSummary: function (sCouponCode) {

            var iRequestId = ++this._iCheckoutRequest;

            var that = this;

            var aCart = this.getCustomerCart();

            var oCheckoutModel = this.getView()
                .getModel("checkout");

            if (!oCheckoutModel) {
                return Promise.resolve(null);
            }

            var sPaymentMethod = oCheckoutModel.getProperty(
                "/paymentMethod"
            ) || "online";

            var aItems = aCart.map(function (oItem) {

                return {
                    product_id: Number(
                        oItem.product_id || oItem.id
                    ),
                    qty: Number(
                        oItem.qty || oItem.quantity
                    )
                };

            });

            var sPinCode = oCheckoutModel.getProperty(
                "/address/pincode"
            );

            var oPayload = {

                user_id: Number(this._customer.id),

                items: aItems,

                coupon_code: sCouponCode || "",

                payment_method: sPaymentMethod,

                pincode: sPinCode

            };
            var that = this

            return new Promise(function (resolve, reject) {
                BusyIndicator.show()
                $.ajax({

                    url: "/api/customers/checkout/getCheckoutItems",

                    type: "POST",

                    contentType: "application/json",

                    dataType: "json",

                    data: JSON.stringify(oPayload),

                    success: function (oResponse) {
                        BusyIndicator.hide()

                        // Ignore outdated requests first.
                        if (iRequestId !== that._iCheckoutRequest) {
                            resolve(null);
                            return;
                        }

                        if (!oResponse || !oResponse.success) {

                            MessageBox.error(
                                oResponse?.message ||
                                "Something went wrong.",
                                {
                                    title: "Error",
                                    actions: [
                                        MessageBox.Action.CLOSE,
                                        "Go Back"
                                    ],
                                    emphasizedAction: "Go Back",

                                    onClose: function (sAction) {

                                        if (sAction === "Go Back") {

                                            that.getOwnerComponent()
                                                .getRouter()
                                                .navTo("home", {}, true);
                                        }
                                    }
                                }
                            );

                            reject(
                                oResponse?.message ||
                                "Unable to calculate checkout summary"
                            );

                            return;
                        }

                        var oData = oResponse.data || {};
                        that._setPlaceOrderButtonEnabled(true)

                        var oCartModel = that.getView()
                            .getModel("cart");

                        oCartModel.setData(
                            oData.items || []
                        );

                        var sDeliveryDate = oData.estimated_delivery_date;

                        if (!sDeliveryDate) {

                            var oTomorrow = new Date();

                            oTomorrow.setDate(
                                oTomorrow.getDate() + 1
                            );

                            sDeliveryDate =
                                oTomorrow.getFullYear() + "-" +
                                String(oTomorrow.getMonth() + 1).padStart(2, "0") + "-" +
                                String(oTomorrow.getDate()).padStart(2, "0");
                        }

                        oCheckoutModel.setProperty(
                            "/estimated_delivery_date",
                            sDeliveryDate
                        );

                        oCheckoutModel.setProperty(
                            "/subtotal",
                            Number(oData.subtotal || 0)
                        );

                        oCheckoutModel.setProperty(
                            "/deliveryCharge",
                            Number(oData.delivery_charge || 0)
                        );

                        oCheckoutModel.setProperty(
                            "/codCharge",
                            Number(oData.cod_charge || 0)
                        );

                        oCheckoutModel.setProperty(
                            "/couponDiscount",
                            Number(oData.discount || 0)
                        );

                        oCheckoutModel.setProperty(
                            "/couponCode",
                            oData.coupon_code || sCouponCode || ""
                        );

                        oCheckoutModel.setProperty(
                            "/total",
                            Number(oData.total || 0)
                        );

                        oCheckoutModel.setProperty(
                            "/freeDeliveryApplied",
                            Boolean(oData.free_delivery_applied)
                        );

                        oCheckoutModel.setProperty(
                            "/minimumOrderAmount",
                            Number(oData.minimum_order_amount || 0)
                        );

                        oCheckoutModel.setProperty(
                            "/maximumOrderAmount",
                            oData.maximum_order_amount == null
                                ? null
                                : Number(oData.maximum_order_amount)
                        );

                        oCheckoutModel.setProperty(
                            "/availablePaymentMethods",
                            oData.available_payment_methods || {
                                cod: true,
                                online: true
                            }
                        );

                        resolve(oData);
                    },

                    error: function (xhr) {
                        BusyIndicator.hide()

                        if (iRequestId !== that._iCheckoutRequest) {
                            resolve(null);
                            return;
                        }

                        var sMessage =
                            xhr.responseJSON?.message ||
                            "Unable to calculate checkout summary";

                        MessageBox.error(
                            sMessage,
                            {
                                title: "Error",
                                actions: [
                                    MessageBox.Action.CLOSE,
                                    "Go Back"
                                ],
                                emphasizedAction: "Go Back",

                                onClose: function (sAction) {

                                    if (sAction === "Go Back") {

                                        that.getOwnerComponent()
                                            .getRouter()
                                            .navTo("home", {}, true);
                                    }
                                }
                            }
                        );

                        reject(sMessage);
                    }

                });

            });
        },


        // =========================================================
        // GET DEFAULT ADDRESS
        // =========================================================

        getAddress: function () {

            return new Promise(function (resolve) {

                $.ajax({

                    url: "/api/customers/" +
                        this._customer.id +
                        "/default-address",

                    type: "GET",

                    dataType: "json",

                    success: function (oData) {

                        resolve(oData.data || {});
                    },

                    error: function (oError) {

                        console.error(
                            "Failed to load default address:",
                            oError
                        );

                        resolve({});
                    }

                });

            }.bind(this));
        },


        // =========================================================
        // GET CUSTOMER CART
        // =========================================================

        getCustomerCart: function () {

            var oCart = sap.ui.getCore()
                .getModel("checkOutCart");

            if (oCart instanceof JSONModel) {
                return oCart.getData() || [];
            }

            return Array.isArray(oCart) ? oCart : [];
        },


        // =========================================================
        // CLEAR CART
        // =========================================================

        _clearCustomerCart: function () {

            sap.ui.getCore().setModel(
                new JSONModel([]),
                "checkOutCart"
            );

            var oCartModel = this.getView().getModel("cart");

            if (oCartModel) {
                oCartModel.setData([]);
            }
        },


        // =========================================================
        // PLACE ORDER BUTTON
        // =========================================================

        _setPlaceOrderButtonEnabled: function (bEnabled) {

            var oButton = this.byId("placeOrderButton");

            if (oButton) {
                oButton.setEnabled(bEnabled);
            }
        },


        // =========================================================
        // BACK BUTTON
        // =========================================================

        onBack: function () {

            var oModel = this.getView()
                .getModel("checkout");

            var iStep = oModel.getProperty("/step");

            if (iStep > 1) {

                oModel.setProperty(
                    "/step",
                    iStep - 1
                );

            } else {

                window.history.back();
            }
        },


        // =========================================================
        // SELECT DELIVERY LOCATION
        // =========================================================

        // =========================================================
// SELECT DELIVERY LOCATION
// =========================================================

onSelectDeliveryLocation: function () {

    var that = this;

    if (!navigator.geolocation) {
        MessageBox.error(
            "Location services are not supported by your browser."
        );
        return;
    }

    BusyIndicator.show(0);

    MapHelper.getCurrentLocation(

        // SUCCESS: Current location received
        function (oLocation) {

            BusyIndicator.hide();

            that._openDeliveryMap(
                oLocation.latitude,
                oLocation.longitude,
                oLocation.accuracy,
                oLocation.source
            );
        },

        // ERROR: Permission denied or location unavailable
        function (oError) {

            BusyIndicator.hide();

            console.error("Location error:", oError);

            if (oError && oError.code === 1) {

                MessageBox.warning(
    "Selecting your delivery location on the map is mandatory to place an order. You have blocked location access for Breezee Dairy Farms. Please enable Location permission in your browser settings and try again.",
    {
        title: "Delivery Location Required"
    }
);

                return;
            }

            if (oError && oError.code === 3) {

                MessageBox.warning(
                    "Location request timed out. Please check your device location settings and try again."
                );

                return;
            }

            if (oError && oError.code === 2) {

                MessageBox.warning(
                    "Your current location is unavailable. Please enable your device location services and try again."
                );

                return;
            }

            MessageBox.error(
                "Unable to detect your current location. Please try again."
            );
        }
    );
},
getCurrentLocation: function (fnSuccess, fnError) {

    if (!navigator.geolocation) {

        if (fnError) {
            fnError({
                code: 0,
                message: "Geolocation not supported"
            });
        }

        return;
    }

    navigator.geolocation.getCurrentPosition(

        function (position) {

            fnSuccess({

                latitude: position.coords.latitude,

                longitude: position.coords.longitude,

                accuracy: position.coords.accuracy,

                source: "gps"

            });
        },

        function (error) {

            if (fnError) {
                fnError(error);
            }
        },

        {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 0
        }
    );
},
        onSelectDeliveryLocationBK: function () {

            var that = this;

            MapHelper.getCurrentLocation(

                function (oLocation) {

                    that._openDeliveryMap(
                        oLocation.latitude,
                        oLocation.longitude,
                        oLocation.accuracy,
                        oLocation.source
                    );
                },

                function () {

                    var oAddress = that.getView()
                        .getModel("checkout")
                        .getProperty("/address") || {};

                    var fLatitude = Number(oAddress.latitude);
                    var fLongitude = Number(oAddress.longitude);

                    var bValidLocation =
                        oAddress.latitude !== null &&
                        oAddress.latitude !== undefined &&
                        oAddress.latitude !== "" &&
                        oAddress.longitude !== null &&
                        oAddress.longitude !== undefined &&
                        oAddress.longitude !== "" &&
                        Number.isFinite(fLatitude) &&
                        Number.isFinite(fLongitude) &&
                        fLatitude >= -90 &&
                        fLatitude <= 90 &&
                        fLongitude >= -180 &&
                        fLongitude <= 180;

                    if (bValidLocation) {

                        that._openDeliveryMap(
                            fLatitude,
                            fLongitude,
                            Number(oAddress.location_accuracy_meters) || 0,
                            oAddress.location_source || "saved"
                        );

                        MessageToast.show(
                            "Using previously saved location"
                        );

                    } else {

                        MessageBox.error(
                            "Unable to detect your location."
                        );
                    }
                }
            );
        },


        // =========================================================
        // OPEN DELIVERY MAP
        // =========================================================

        _openDeliveryMap: function (
            fLatitude,
            fLongitude,
            fAccuracy,
            sSource
        ) {

            var that = this;

            MapHelper.openDeliveryMap(

                fLatitude,
                fLongitude,
                fAccuracy,
                sSource,

                function (oSelectedLocation) {

                    that._confirmDeliveryLocation(
                        oSelectedLocation
                    );
                }
            );
        },


        // =========================================================
        // CONFIRM DELIVERY LOCATION
        // =========================================================

        _confirmDeliveryLocation: async function (oSelectedLocation) {

            var oModel = this.getView()
                .getModel("checkout");

            MessageToast.show(
                "Getting selected address..."
            );

            var oLocationData = MapHelper.getLocationData(

                oSelectedLocation.latitude,

                oSelectedLocation.longitude,

                oSelectedLocation.accuracy,

                oSelectedLocation.source
            );

            Object.keys(oLocationData).forEach(function (sKey) {

                oModel.setProperty(
                    "/address/" + sKey,
                    oLocationData[sKey]
                );
            });

            try {

                var oResult = await MapHelper.reverseGeocode(

                    oSelectedLocation.latitude,

                    oSelectedLocation.longitude
                );

                var oAddress = MapHelper.formatAddress(oResult);

                Object.keys(oAddress).forEach(function (sKey) {

                    oModel.setProperty(
                        "/address/" + sKey,
                        oAddress[sKey]
                    );
                });

                oModel.refresh(true);

                MessageToast.show(
                    "Delivery location selected successfully!"
                );

                MapHelper.closeMap();

            } catch (oError) {

                console.error(
                    "Reverse geocoding error:",
                    oError
                );

                MessageBox.warning(
                    "Coordinates saved, but address lookup failed. Please enter the address manually."
                );
            }
        },


        // =========================================================
        // APPLY COUPON
        // =========================================================

       
 validateCoupon: async function (payload) {
 var oModel = this.getView().getModel("checkout");
    const response = await fetch(
        "api/public/coupons/validate",
        {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(payload),

            credentials: "include"
        }
    );

    const result = await response.json();
    if(!response.ok || !result.success){
        oModel.setProperty("/couponCode","");
        // await this._refreshCheckoutSummary("");
        MessageBox.warning( result.message || "Invalid Coupon Code!.");
 
        // throw new Error(
        //     result.message || "Unable to validate coupon"
        // );
    }

    return result.data;
},

        onApplyCoupon: async function () {

            var oModel = this.getView()
                .getModel("checkout");

            var sCouponCode = oModel.getProperty(
                "/couponCode"
            );

            sCouponCode = (sCouponCode || "")
                .trim()
                .toUpperCase();

            if (!sCouponCode) {

                MessageToast.show(
                    "Please enter coupon code"
                );

                return;
            }

            try {

                // STEP 1: VALIDATE COUPON
               let fOrderAmount=  oModel.getProperty("/total");
        var oValidation = await this.validateCoupon({
            coupon_code: sCouponCode,
            order_amount: fOrderAmount
        });

        if (!oValidation.valid) {
              oModel.setProperty(
                "/couponCode",""
            );
            // throw new Error("Invalid coupon");
        }

        // STEP 2: USE YOUR EXISTING METHOD 
                var oResult = await this._refreshCheckoutSummary(
                    sCouponCode
                );

                if (!oResult) {
                    return;
                }

                MessageToast.show(
                    "Coupon applied successfully!"
                );

            } catch (error) {
                 oModel.setProperty(
                "/couponCode",""
            );
            
        oModel.setProperty("/couponCode","");
        await this._refreshCheckoutSummary("");

                MessageToast.show(
                    typeof error === "string"
                        ? error
                        : "Unable to apply coupon"
                );
            }
        },


        // =========================================================
        // VALIDATE ADDRESS
        // =========================================================

        _validateAddress: function () {

            var oModel = this.getView().getModel("checkout");

            var oAddress = oModel.getProperty("/address") || {};

            var aRequiredFields = [
                "address_line1",
                "city",
                "pincode"
            ];

            for (var i = 0; i < aRequiredFields.length; i++) {

                var sField = aRequiredFields[i];

                if (
                    !oAddress[sField] ||
                    !String(oAddress[sField]).trim()
                ) {

                    MessageBox.warning(
                        "Please enter " +
                        sField.replace(/_/g, " ")
                    );

                    return false;
                }
            }

            if (
                !oAddress.contact_mobile ||
                !/^[0-9]{10}$/.test(
                    String(oAddress.contact_mobile)
                )
            ) {

                MessageBox.warning(
                    "Please enter a valid 10 digit mobile number"
                );

                return false;
            }
            var fLatitude = Number(oAddress.latitude);
            var fLongitude = Number(oAddress.longitude);

            if (

                oAddress.latitude === null ||
                oAddress.latitude === undefined ||
                oAddress.latitude === "" ||

                oAddress.longitude === null ||
                oAddress.longitude === undefined ||
                oAddress.longitude === "" ||

                !Number.isFinite(fLatitude) ||
                !Number.isFinite(fLongitude) ||

                fLatitude < -90 ||
                fLatitude > 90 ||

                fLongitude < -180 ||
                fLongitude > 180

            ) {

                MessageBox.warning(
                    "Please select a valid delivery location on the map"
                );

                return false;
            }


            if (
                !/^[0-9]{6}$/.test(
                    String(oAddress.pincode)
                )
            ) {

                MessageBox.warning(
                    "Please enter a valid 6 digit pincode"
                );

                return false;
            }

            

            return true;
        },


        // =========================================================
        // CONTINUE TO PAYMENT
        // =========================================================

        onContinueToPayment: function () {

            if (!this._validateAddress()) {
                return;
            }

            var oModel = this.getView()
                .getModel("checkout");

            oModel.setProperty("/step", 2);

            MessageToast.show(
                "Proceeding to payment"
            );
        },


        // =========================================================
        // EDIT ADDRESS
        // =========================================================

        onEditAddress: function () {

            this.getView()
                .getModel("checkout")
                .setProperty("/step", 1);
        },


        // =========================================================
        // PAYMENT SELECTION
        // =========================================================

        onPaymentSelection: function (oEvent) {

            var iIndex = oEvent.getParameter(
                "selectedIndex"
            );

            var oModel = this.getView()
                .getModel("checkout");

            var sPreviousMethod = oModel.getProperty(
                "/paymentMethod"
            ) || "cod";

            var iPreviousIndex =
                sPreviousMethod === "cod" ? 0 : 1;

            var sPaymentMethod =
                iIndex === 0 ? "cod" : "online";

            var oAvailable = oModel.getProperty(
                "/availablePaymentMethods"
            ) || {};

            if (
                sPaymentMethod === "cod" &&
                !oAvailable.cod
            ) {

                oModel.setProperty(
                    "/paymentIndex",
                    iPreviousIndex
                );

                MessageBox.warning(
                    "Cash on Delivery is currently unavailable"
                );

                return;
            }

            if (
                sPaymentMethod === "online" &&
                !oAvailable.online
            ) {

                oModel.setProperty(
                    "/paymentIndex",
                    iPreviousIndex
                );

                MessageBox.warning(
                    "Online payment is currently unavailable"
                );

                return;
            }

            oModel.setProperty(
                "/paymentIndex",
                iIndex
            );

            oModel.setProperty(
                "/paymentMethod",
                sPaymentMethod
            );

            this._refreshCheckoutSummary(
                oModel.getProperty("/couponCode") || ""
            ).catch(function (error) {

                MessageBox.error(
                    typeof error === "string"
                        ? error
                        : "Unable to update payment calculation"
                );
            });
        },


        // =========================================================
        // BACK TO DELIVERY
        // =========================================================

        onBackToDelivery: function () {

            this.getView()
                .getModel("checkout")
                .setProperty("/step", 1);
        },


        // =========================================================
        // VIEW MY ORDERS
        // =========================================================

        onViewOrders: function () {

            this.getOwnerComponent()
                .getRouter()
                .navTo("customerOrders");
        },


        // =========================================================
        // PLACE ORDER API
        // =========================================================

        _callPlaceOrderAPI: function (sPaymentType) {

            var that = this;

            if (this._bSubmittingOrder) {
                return;
            }

            // An online order already exists.
            // Never create another order just because payment was dismissed.
            if (this._bOrderCreated) {

                MessageBox.warning(
                    "An order has already been created. Please check My Orders for its payment status."
                );

                return;
            }

            this._bSubmittingOrder = true;

            var oModel = this.getView()
                .getModel("checkout");

            var oAddress = oModel.getProperty("/address") || {};

            var aCart = this.getCustomerCart();

            this._setPlaceOrderButtonEnabled(false);

            if (!aCart || !aCart.length) {

                this._bSubmittingOrder = false;

                this._setPlaceOrderButtonEnabled(true);

                MessageBox.warning(
                    "Your cart is empty"
                );

                return;
            }

            // Prepare final address.
            // Use ?? so valid zero coordinates are preserved.

            var oFinalAddress = {

                address_type: oAddress.address_type || "home",

                first_name: oAddress.first_name || "",

                last_name: oAddress.last_name || "",

                contact_name: oAddress.contact_name || "",

                contact_mobile: oAddress.contact_mobile || "",

                alternative_mobile: oAddress.alternative_mobile || null,

                address_line1: oAddress.address_line1 || "",

                address_line2: oAddress.address_line2 || null,

                landmark: oAddress.landmark || null,

                city: oAddress.city || "",

                state: oAddress.state || "",

                country: oAddress.country || "India",

                pincode: oAddress.pincode || "",

                latitude: oAddress.latitude ?? null,

                longitude: oAddress.longitude ?? null,

                map_location_url: oAddress.map_location_url || null,

                location_accuracy_meters:
                    oAddress.location_accuracy_meters ?? null,

                location_captured_at:
                    oAddress.location_captured_at || null,

                location_source:
                    oAddress.location_source || null,

                delivery_instructions:
                    oAddress.delivery_instructions || null
            };

            // Prepare order items.

            var aItems = aCart.map(function (oItem) {

                return {

                    product_id: Number(
                        oItem.product_id || oItem.id
                    ),

                    qty: Number(
                        oItem.qty || oItem.quantity
                    )
                };

            });

            var bInvalidItems = aItems.some(function (oItem) {

                return (
                    !Number.isInteger(oItem.product_id) ||
                    oItem.product_id <= 0 ||
                    !Number.isInteger(oItem.qty) ||
                    oItem.qty <= 0
                );

            });

            if (bInvalidItems) {

                this._bSubmittingOrder = false;

                this._setPlaceOrderButtonEnabled(true);

                MessageBox.error(
                    "Your cart contains an invalid product or quantity. Please refresh your cart."
                );

                return;
            }

            var oPayload = {

                user_id: Number(this._customer.id),

                payment_type: sPaymentType,

                coupon_code:
                    oModel.getProperty("/couponCode") || null,

                address: oFinalAddress,

                items: aItems
            };

            MessageToast.show(
                "Placing your order..."
            );

            $.ajax({

                url: "/api/orders/placeOrder",

                type: "POST",

                contentType: "application/json",

                dataType: "json",

                data: JSON.stringify(oPayload),

                success: function (oResponse) {
                    sap.ui.getCore().setModel([],"checkOutCart");

                    if (!oResponse || !oResponse.success || !oResponse.data) {

                        that._bSubmittingOrder = false;

                        that._setPlaceOrderButtonEnabled(true);

                        MessageBox.error(
                            oResponse?.message ||
                            "Unable to place order"
                        );

                        return;
                    }

                    var oOrder = oResponse.data;

                    // An order now exists in the backend.
                    that._bOrderCreated = true;

                    oModel.setProperty(
                        "/step",
                        2
                    );

                    oModel.setProperty("/order", {

                        order_id: oOrder.order_id,

                        order_number: oOrder.order_number,

                        order_status: oOrder.order_status,

                        payment_status: oOrder.payment_status,

                        payment_method:
                            oOrder.payment_type || sPaymentType,

                        payment_transaction_id:
                            oOrder.payment_transaction_id,

                        grand_total: oOrder.grand_total,

                        paid_amount: oOrder.paid_amount || 0,

                        payment_due_amount:
                            oOrder.payment_due_amount || oOrder.grand_total,

                        razorpay: oOrder.razorpay || null
                    });

                    // COD ORDER
                    if (sPaymentType === "cod") {

                        that._bSubmittingOrder = false;

                        that._clearCustomerCart();

                        MessageToast.show(
                            "Order placed successfully!"
                        );

                        MessageBox.success(
                            "Your order has been placed successfully.",
                            {
                                title: "Order Successful"
                            }
                        );

                        return;
                    }

                    // ONLINE ORDER
                    if (sPaymentType === "online") {

                        if (!oOrder.razorpay) {

                            that._bSubmittingOrder = false;

                            // Do not clear cart.
                            // Do not create another order.
                            that._setPlaceOrderButtonEnabled(false);

                            MessageBox.error(
                                "Your order was created, but Razorpay payment details were not received. Please check My Orders before trying again."
                            );

                            return;
                        }

                        oModel.setProperty(
                            "/order/razorpay",
                            oOrder.razorpay
                        );

                        that._openRazorpayCheckout(
                            oOrder.razorpay
                        );

                        return;
                    }

                    that._bSubmittingOrder = false;

                    that._setPlaceOrderButtonEnabled(false);

                    MessageBox.error(
                        "The order was created, but the payment type response is unexpected. Please check My Orders."
                    );
                },

                error: function (xhr) {
                    sap.ui.getCore().setModel([],"checkOutCart");

                    that._bSubmittingOrder = false;

                    that._setPlaceOrderButtonEnabled(true);

                    MessageBox.error(
                        xhr.responseJSON?.message ||
                        "Failed to place order. Please check My Orders before submitting again."
                    );
                }

                // Do not re-enable the button in complete().
                // Online Razorpay payment may still be in progress.

            });
        },


        // =========================================================
        // OPEN RAZORPAY CHECKOUT
        // =========================================================

        _openRazorpayCheckout: function (oRazorpay) {

            var that = this;

            var oModel = this.getView()
                .getModel("checkout");

            var oOrder = oModel.getProperty("/order");

            if (!window.Razorpay) {

                this._bSubmittingOrder = false;

                this._setPlaceOrderButtonEnabled(false);

                MessageBox.error(
                    "Razorpay Checkout could not be loaded. Your order is saved and awaiting payment. Please check My Orders."
                );

                return;
            }

            var oOptions = {

                key: oRazorpay.key,

                amount: oRazorpay.amount,

                currency: oRazorpay.currency,

                name: "Breezee Dairy Farms",

                description:
                    "Order Payment - " + oOrder.order_number,

                order_id: oRazorpay.razorpay_order_id,

                prefill: {

                    name: [

                        oModel.getProperty("/address/first_name") || "",

                        oModel.getProperty("/address/last_name") || ""

                    ].join(" ").trim(),

                    contact:
                        oModel.getProperty("/address/contact_mobile") || "",

                    email:
                        this._customer.email || ""
                },

                notes: {

                    order_id: String(oOrder.order_id),

                    order_number: String(oOrder.order_number)
                },

                theme: {
                    color: "#103B70"
                },

                handler: function (oPaymentResponse) {

                    that._verifyRazorpayPayment(
                        oPaymentResponse
                    );
                },

                modal: {

                    ondismiss: function () {

                        that._bSubmittingOrder = false;

                        // Keep cart and existing order.
                        // Do not permit a second placeOrder request.

                        that._setPlaceOrderButtonEnabled(false);

                        oModel.setProperty(
                            "/step",
                            2
                        );
                        that._showPaymentPendingMessage()
                        // MessageBox.warning(
                        //     "Payment was not completed. Your order is still awaiting payment. Please check My Orders to retry payment."
                        // );
                    }
                }
            };

            try {

                var oRazorpayCheckout =
                    new window.Razorpay(oOptions);

                oRazorpayCheckout.on(
                    "payment.failed",
                    function (oResponse) {

                        console.error(
                            "Razorpay payment failed:",
                            oResponse.error
                        );

                        that._bSubmittingOrder = false;

                        // Do not clear cart.
                        // Do not create another order.

                        that._setPlaceOrderButtonEnabled(false);

                        oModel.setProperty(
                            "/step",
                            2
                        );

                        // MessageBox.error(
                        //     oResponse.error?.description ||
                        //     "Payment failed. Your order is still available in My Orders."
                        // );
                        MessageToast.show( oResponse.error?.description ||"Payment failed. Your order is still available in My Orders.")
                         that._showPaymentPendingMessage()
                    }
                );

                oRazorpayCheckout.open();

            } catch (oError) {

                console.error(
                    "Unable to open Razorpay:",
                    oError
                );

                this._bSubmittingOrder = false;

                this._setPlaceOrderButtonEnabled(false);

                // MessageBox.error(
                //     "Unable to open Razorpay Checkout. Your order is saved. Please check My Orders."
                // );
                that._showPaymentPendingMessage()
            }
        },


        // =========================================================
        // VERIFY RAZORPAY PAYMENT
        // =========================================================

        _verifyRazorpayPayment: function (oPaymentResponse) {

            if (this._bVerifyingPayment) {
                return;
            }

            this._bVerifyingPayment = true;

            var that = this;

            var oModel = this.getView()
                .getModel("checkout");

            var oOrder = oModel.getProperty("/order");

            var oPayload = {

                user_id: Number(this._customer.id),

                order_id: Number(oOrder.order_id),

                transaction_id: Number(
                    oOrder.payment_transaction_id
                ),

                razorpay_order_id:
                    oPaymentResponse.razorpay_order_id,

                razorpay_payment_id:
                    oPaymentResponse.razorpay_payment_id,

                razorpay_signature:
                    oPaymentResponse.razorpay_signature
            };

            MessageToast.show(
                "Verifying your payment..."
            );

            $.ajax({

                url: "/api/orders/verifyPayment",

                type: "POST",

                contentType: "application/json",

                dataType: "json",

                data: JSON.stringify(oPayload),

                success: function (oResponse) {

                    if (
                        !oResponse ||
                        !oResponse.success ||
                        !oResponse.data
                    ) {

                        that._bVerifyingPayment = false;

                        that._bSubmittingOrder = false;

                        MessageBox.error(
                            oResponse?.message ||
                            "Payment verification failed. Please check My Orders."
                        );

                        return;
                    }

                    var oVerifiedOrder = oResponse.data;

                    if (
                        oVerifiedOrder.payment_status !== "paid"
                    ) {

                        that._bVerifyingPayment = false;

                        that._bSubmittingOrder = false;

                        MessageBox.error(
                            "Payment is not yet confirmed. If money was deducted, please contact support before making another payment."
                        );

                        return;
                    }

                    oModel.setProperty(
                        "/order/order_status",
                        oVerifiedOrder.order_status
                    );

                    oModel.setProperty(
                        "/order/payment_status",
                        oVerifiedOrder.payment_status
                    );

                    oModel.setProperty(
                        "/order/paid_amount",
                        oVerifiedOrder.paid_amount
                    );

                    oModel.setProperty(
                        "/order/payment_due_amount",
                        oVerifiedOrder.payment_due_amount || 0
                    );

                    oModel.setProperty(
                        "/order/payment_transaction_id",
                        oVerifiedOrder.payment_transaction_id ||
                        oOrder.payment_transaction_id
                    );

                    // Only verified payment clears the cart.
                    that._clearCustomerCart();

                    that._bSubmittingOrder = false;

                    that._bVerifyingPayment = false;

                    oModel.setProperty(
                        "/step",
                        2
                    );

                    that._setPlaceOrderButtonEnabled(false);

                    MessageBox.success(
                        "Online Payment Successful!\nYour order has been placed successfully.",
                        {
                            title: "Payment Successful"
                        }
                    );
                },

                error: function (xhr) {

                    console.error(
                        "Payment verification error:",
                        xhr.responseJSON || xhr
                    );

                    that._bVerifyingPayment = false;

                    that._bSubmittingOrder = false;

                    // Do not clear cart.
                    // Payment may have succeeded at Razorpay.
                    // Backend verification must be checked before retrying.

                    MessageBox.error(
                        xhr.responseJSON?.message ||
                        "Payment verification could not be completed. If money was deducted, please contact support before retrying."
                    );
                    that._showPaymentPendingMessage();
                }
            });
        },


        // =========================================================
        // SUBMIT ORDER
        // =========================================================

        onSubmitOrder: function () {

            var oModel = this.getView()
                .getModel("checkout");

            var aCart = this.getView()
                .getModel("cart")
                .getData();

            if (!aCart || !aCart.length) {

                MessageBox.warning(
                    "Your cart is empty"
                );

                return;
            }

            if (!this._validateAddress()) {
                return;
            }

            var sPaymentType = oModel.getProperty(
                "/paymentMethod"
            );

            if (
                sPaymentType !== "cod" &&
                sPaymentType !== "online"
            ) {

                MessageBox.warning(
                    "Please select a payment method"
                );

                return;
            }

            this._callPlaceOrderAPI(
                sPaymentType
            );
        },


        // =========================================================
        // GET ORDER DETAILS
        // =========================================================

        onGetOrderDetails: function (iOrderId) {

            var that = this;

            $.ajax({

                url: "/api/orders/getOrderDetails",

                type: "POST",

                contentType: "application/json",

                dataType: "json",

                data: JSON.stringify({

                    user_id: Number(this._customer.id),

                    order_id: Number(iOrderId)
                }),

                success: function (oResponse) {

                    if (!oResponse.success) {

                        MessageBox.error(
                            oResponse.message
                        );

                        return;
                    }

                    var oOrderDetails = oResponse.data;

                    that.getView().setModel(
                        new JSONModel(oOrderDetails),
                        "orderDetails"
                    );

                    console.log(
                        "Complete Order Details:",
                        oOrderDetails
                    );
                },

                error: function (xhr) {

                    MessageBox.error(
                        xhr.responseJSON?.message ||
                        "Unable to fetch order details"
                    );
                }
            });
        },


        // =========================================================
        // CUSTOMER DASHBOARD
        // =========================================================

        onProceedToCustomerDashboard: function () {

            this.getOwnerComponent()
                .getRouter()
                .navTo("home");
        },
        _showPaymentPendingMessage: function (sMessage) {

    this._bSubmittingOrder = false;
    this._bVerifyingPayment = false;

    this._setPlaceOrderButtonEnabled(false);

    MessageBox.warning(
        sMessage ||
        "Your payment is not confirmed yet. Please visit My Orders to retry payment or check your payment status.",
        {
            title: "Payment Not Confirmed",
            actions: [
                "Go to My Orders",
                MessageBox.Action.CLOSE
            ],
            emphasizedAction: "Go to My Orders",

            onClose: function (sAction) {

                if (sAction === "Go to My Orders") {
                    this.getOwnerComponent()
                        .getRouter()
                        .navTo("customerOrders");
                }

            }.bind(this)
        }
    );
},
    });

});
