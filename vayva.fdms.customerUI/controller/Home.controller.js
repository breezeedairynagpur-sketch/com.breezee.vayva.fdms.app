sap.ui.define([
	'./BaseController',
	'sap/ui/Device',
	"sap/m/MessageToast",
	"sap/m/MessageBox",
	"sap/ui/model/json/JSONModel",
	"vayvaFDMSCustomerUI/service/PublicHomeService",
	"vayvaFDMSCustomerUI/service/PublicProductService",
	"vayvaFDMSCustomerUI/util/Util",
	"vayvaFDMSCustomerUI/util/PublicDetailsUtil",
	"vayvaFDMSCustomerUI/model/formatter"
], function (BaseController, Device,
	MessageToast,
	MessageBox,
	JSONModel,
	PublicHomeService,
	PublicProductService,
	Util,
	PublicDetailsUtil, formatter
) {
	"use strict";

	var CART_STORAGE_KEY = "vayva_fdms_public_cart";

	return BaseController.extend("vayvaFDMSCustomerUI.controller.Home", {
		formatter: formatter,
		_removeBatchAutoFocus: function () {
			var oInput = this.byId("batchInput");

			if (oInput) {
				oInput.setEnabled(false);

				setTimeout(function () {
					oInput.getDomRef("inner")?.blur();
					oInput.setEnabled(true);
				}, 100);
			}

		},
		onAfterRendering :function(){
			this._initBreezeeScrollAnimations();
		},
		onInit: function () {
			this._removeBatchAutoFocus();

			this.OnInitCall();

			// Router pattern matched
			var oRouter = this.getOwnerComponent().getRouter();
			oRouter.getRoute("home").attachPatternMatched(this._onRouteMatched, this);

			var oViewModel = new JSONModel({
				isPhone: Device.system.phone
			});
			this.setModel(oViewModel, "view");

			Device.media.attachHandler(function (oDevice) {
				this.getModel("view").setProperty("/isPhone", oDevice.name === "Phone");
			}.bind(this));

			var oEventBus = sap.ui.getCore().getEventBus();

			oEventBus.subscribe(
				"CustomerChannel",
				"onOpenCart",
				this._onOpenCart,
				this
			);


			oEventBus.subscribe(
				"CustomerChannel",
				"OpenCustomerProfile",
				this._onOpenCustomerProfileEvent,
				this
			);

		},
		_onOpenCart: function (sChannel, sEvent, oData) {
			this.onOpenCart(oData.source);
		},
		_onOpenCustomerProfileEvent: function (sChannel, sEvent, oData) {
			this.onOpenCustomerProfile(oData.source);
		},
		onExit: function () {

			sap.ui.getCore().getEventBus().unsubscribe(
				"CustomerChannel",
				"onOpenCart",
				this._onOpenCart,
				this
			);
			sap.ui.getCore().getEventBus().unsubscribe(
				"CustomerChannel",
				"OpenCustomerProfile",
				this._onOpenCustomerProfileEvent,
				this
			);

		},


		_updateLoginUI: function (bLoggedIn) {

			var oAppState = this.getOwnerComponent()
				.getModel("appState");

			if (oAppState) {
				oAppState.setProperty("/isLoggedIn", bLoggedIn);
			}
			oAppState.refresh()

		},


		OnInitCall: async function () {



			this.getView().setModel(
				new JSONModel({
					stores: [],
					pincodes: [],
					settings: {}
				}),
				"home"
			);

			this.getView().setModel(
				new JSONModel(PublicDetailsUtil.getDefaults()),
				"publicDetails"
			);

			this.getView().setModel(
				new JSONModel({
					products: []
				}),
				"products"
			);

			this.getView().setModel(
				new JSONModel({
					items: [],
					totalQuantity: 0,
					total: 0,
					totalText: "₹0.00"
				}),
				"cart"
			);

			this._cart = this._loadCart();

			this.getView().setModel(
				new JSONModel([]),
				"checkoutModelCart"
			);
			sap.ui.getCore().setModel(
				new JSONModel([]),
				"checkOutCart"
			);

			this.oSessionUser = this.getSession()?.user;

			// =========================================
			// SHOW GLOBAL LOADING SCREEN
			// =========================================

			var oLoadingModel = this.getOwnerComponent().getModel("loading");

			if (oLoadingModel) {
				oLoadingModel.setProperty("/visible", true);
				oLoadingModel.setProperty("/text", "Loading homepage...");
			}

			try {

				await this._loadHome();

			} finally {

				// HIDE LOADING SCREEN AFTER SUCCESS OR FAILURE
				if (oLoadingModel) {
					oLoadingModel.setProperty("/visible", false);
				}

			}


			this.checkDefaultPincodetoOpenDialog();
			this.fnResetButtons()

			if (new Date().getFullYear() === 2028) {
				MessageToast.show(
					"Your application license has expired. Please contact your administrator to renew the license and restore access."
				);
			}

		},
		checkDefaultPincodetoOpenDialog: function () {
			// Reuse already verified pincode

			console.log("Default Pincode: " + this.oSessionUser?.default_pincode);
			var bDefaultPincodeVerified = this.checkDefaultPincode(
				this.oSessionUser?.default_pincode
			);

			console.log("Default Pincode: Status" + bDefaultPincodeVerified);
			if (!bDefaultPincodeVerified) {

				if (!this.getGlobalData("/verifyPinCode")) {

					// No valid default pincode, ask customer to verify manually
					// this._openPincodeDialog();

				}

			}
		},
		_onRouteMatched: function (oEvent) {

			// Your logic when Login route is matched

			//Check if any cart			
			this._cart = this._loadCart();

			this.fnResetButtons()

		},
		fnResetButtons: function () {
			if (this.getSession()) {
				this._updateLoginUI(true);
				return;
			}
			else {
				this._updateLoginUI(false);
			}
		},

		checkDefaultPincode: function (sDefaultPincode) {

			if (!sDefaultPincode) {
				return false;
			}

			var sPincode = String(sDefaultPincode).trim();

			if (!/^\d{6}$/.test(sPincode)) {
				return false;
			}

			var aPincodes = this.getView()
				.getModel("home")
				.getProperty("/pincodes") || [];

			var oPincode = aPincodes.find(function (item) {
				return String(item.pincode).trim() === sPincode;
			});

			if (!oPincode) {
				return false;
			}

			if (Number(oPincode.delivery_available) !== 1) {
				return false;
			}

			// Default pincode successfully verified
			this._verifiedPincode = sPincode;
			this._verifiedPincodeDetails = oPincode;

			this.setGlobalData("/verifyPinCode", true);
			this.setGlobalData("/verifedPinCode", oPincode);

			return true;
		},


		// ====================================
		// HOME API
		// ====================================
		_loadHome: async function () {
			var view = this.getView();

			try {
				var data = await PublicHomeService.getHome();
				data = data || {};

				var settings = data.settings || {};

				view.getModel("publicDetails").setData(
					PublicDetailsUtil.getDetails(settings)
				);

				var stores = (data.stores || []).map(function (store) {
					return Object.assign({}, store, {
						is_default: Util.settingEnabled(store.is_default)
					});
				});

				var pincodes = (data.pincodes || []).map(function (pincode) {
					return Object.assign({}, pincode, {
						delivery_available: Util.settingEnabled(
							pincode.delivery_available
						)
					});
				});

				view.getModel("home").setProperty("/stores", stores);
				view.getModel("home").setProperty("/pincodes", pincodes);
				view.getModel("home").setProperty("/settings", settings);
				const aPreparedProducts = this._prepareProducts(data.products);

view.getModel("home").setProperty("/products", aPreparedProducts);
				// view.getModel("home").setProperty("/products", data.products);

				const oGlobalModel = this.getOwnerComponent().getModel("globalHomeData");
				oGlobalModel.setProperty("/stores", stores);
				oGlobalModel.setProperty("/pincodes", pincodes);
				oGlobalModel.setProperty("/settings", settings);
 
oGlobalModel.setProperty("/products", aPreparedProducts);
				// oGlobalModel.setProperty("/products", data.products);


				this._loadProducts();


				// this._applySettings(settings);

				this.checkDefaultPincodetoOpenDialog();

				// view.byId("homeError").setVisible(false);

			} catch (error) {
				// view.byId("homeError").setText(
				// 	error.message || "Failed to load homepage data."
				// );
				// view.byId("homeError").setVisible(true);
				console.error("Home API Error:", error);

				MessageBox.error(
					error.message || "Unable to load Breezee Dairy Farms homepage. Please check your internet connection or try again.",
					{
						title: "Unable to Load Homepage"
					}
				);
			}
		},

		// ====================================
		// ORDER SETTINGS
		// ====================================
		_applySettings: function (settings) {
			var view = this.getView();


			var paymentMethods = [];

			if (Util.settingEnabled(settings.allow_cod)) {
				paymentMethods.push("Cash on Delivery");
			}

			if (Util.settingEnabled(settings.allow_online_payment)) {
				paymentMethods.push("Online Payment");
			}




		},

		// ====================================
		// LOAD PRODUCTS
		// ====================================
		_loadProducts: async function () {
			var view = this.getView();


			try {
				var data = view.getModel("home").getProperty("/products");

				var products = (data || []).map(function (product) {

					var sellingPrice = Number(product.selling_price || 0);
					var mrp = Number(product.mrp || sellingPrice);

					var discount = mrp > sellingPrice
						? Math.round((mrp - sellingPrice) / mrp * 100)
						: 0;

					var cartItem = this._cart.find(function (item) {
						return Number(item.product_id) === Number(product.id);
					});

					var image = product.primary_image ||
						(product.images && product.images.length
							? product.images[0].image_path
							: "");

					return Object.assign({}, product, {

						imageUrl: PublicProductService.getImageUrl(image),

						selling_price: sellingPrice,
						mrp: mrp,

						selling_priceText: this._currency(sellingPrice),
						mrpText: this._currency(mrp),

						hasDiscount: discount > 0,
						discountText: discount > 0
							? discount + "% OFF"
							: "",

						is_offer: Util.settingEnabled(product.is_offer),
						is_featured: Util.settingEnabled(product.is_featured),

						cartQuantity: cartItem ? cartItem.quantity : 0

					});

				}.bind(this));

				view.getModel("products").setProperty(
					"/products",
					products
				);





			} catch (error) {




			} finally {

			}
		},


		// ====================================
		// CART STORAGE
		// ====================================
		_loadCart: function () {
			var oCartModel = sap.ui.getCore().getModel("checkOutCart");

			if (oCartModel) {
				this._saveHomeCarts()
				return oCartModel.getData() || [];
			}


			return [];
			try {
				var stored = localStorage.getItem(CART_STORAGE_KEY);
				return stored ? JSON.parse(stored) : [];
			} catch (e) {
				return [];
			}
		},

		_updateCheckoutModelCart: function () {
			var oHomeModel = this.getView().getModel("home");

			if (!oHomeModel) {
				return;
			}

			var aProducts = oHomeModel.getProperty("/products") || [];
			var oCheckoutModel = this.getView().getModel("checkoutModelCart");



			if (!oCheckoutModel) {
				oCheckoutModel = new JSONModel([]);
				this.getView().setModel(oCheckoutModel, "checkoutModelCart");
			}

			var aCheckoutCart = [];

			this._cart.forEach(function (oCartItem) {

				var oProduct = aProducts.find(function (oProduct) {
					return Number(oProduct.id) === Number(oCartItem.product_id);
				});

				if (oProduct) {
					aCheckoutCart.push({
						...oProduct,
						price: Number(oProduct.selling_price),
						quantity: Number(oCartItem.quantity)
					});
				}

			});

			oCheckoutModel.setData(aCheckoutCart);
			oCheckoutModel.refresh(true);
		},



		// ====================================
		// CART MODEL
		// ====================================
		_refreshCartModel: function () {
			var items = this._cart.map(function (item) {
				return Object.assign({}, item, {
					priceText: this._currency(item.price),
					subtotalText: this._currency(
						item.price * item.quantity
					)
				});
			}, this);

			var totalQuantity = this._cart.reduce(function (sum, item) {
				return sum + Number(item.quantity);
			}, 0);

			var total = this._cart.reduce(function (sum, item) {
				return sum + Number(item.price) * Number(item.quantity);
			}, 0);

			this.getView().getModel("cart").setData({
				items: items,
				totalQuantity: totalQuantity,
				total: total,
				totalText: this._currency(total)
			});
		},

		// ====================================
		// CART DIALOG
		// ====================================
		onOpenCart: async function () {
			this._refreshCartModel();

			if (!this._cartDialog) {
				this._cartDialog = await this.loadFragment({
					name: "vayvaFDMSCustomerUI.view.fragment.Cart"
				});
			}

			this._cartDialog.open();
		},

		onCloseCart: function () {
			if (this._cartDialog) {
				this._cartDialog.close();
			}
		},


		// ====================================
		// CHECKOUT
		// ====================================
		onCheckout: function () {
			if (!this._cart.length) {
				MessageToast.show("Your cart is empty.");
				return;
			}

			if (this._cartDialog) {
				this._cartDialog.close();
			}
			const oSession = this.getSession();
			if (!oSession) {
				MessageBox.information(
					"Please login before proceeding to checkout.",
					{
						title: "Login Required",
						onClose: () => {
							setTimeout(() => {
								this.getOwnerComponent()
									.getRouter()
									.navTo("login");
							}, 1000);
						}
					}
				);
				return;
			}

			// Get public settings
			var oPublicDetails = this.getView().getModel("home").getProperty("/settings");
			sap.ui.getCore().setModel(
				this.getView().getModel("home").getData(),
				"home"
			);

			var minAmount = Number(oPublicDetails.minimum_order_amount || 0);
			var maxAmount = Number(oPublicDetails.maximum_order_amount || 0);

			// Calculate cart total
			var totalAmount = this._cart.reduce(function (total, item) {
				return total + (
					Number(item.price || 0) * Number(item.quantity || 0)
				);
			}, 0);

			// Minimum order validation
			if (totalAmount < minAmount) {
				MessageBox.warning(
					"Minimum order amount is ₹" + minAmount.toFixed(2) +
					". Please add more items to your cart."
				);
				return;
			}

			// Maximum order validation
			if (maxAmount > 0 && totalAmount > maxAmount) {
				MessageBox.warning(
					"Maximum order amount is ₹" + maxAmount.toFixed(2) +
					". Please remove some items from your cart."
				);
				return;
			}

			if (this._cartDialog) {
				this._cartDialog.close();
			}



			/*
			 * Pass cart to your existing checkout flow.
			 * We don't invent a checkout route here.
			 *
			 * When your checkout route/model is ready,
			 * this is where we can navigate to customerCheckout.
			 */

			// MessageToast.show(
			// 	"Cart ready. Connect this action to your checkout page."
			// );

			// Logged in - proceed to checkout
			const oCartModel = this.getView().getModel("checkoutModelCart");

			if (oCartModel && oCartModel.getData()) {
				const oCartData = oCartModel.getData();

				if (oCartData.length > 0) {

					sap.ui.getCore().setModel(
						new sap.ui.model.json.JSONModel(oCartData),
						"checkOutCart"
					);
					this.getOwnerComponent().getRouter().navTo("customerCheckout");

				} else {
					MessageBox.warning("Your cart has no items.");
				}

			} else {
				MessageBox.warning("Cart data is not available.");
			}



		},



		// ====================================
		// CURRENCY
		// ====================================
		_currency: function (value) {
			return Number(value || 0).toLocaleString("en-IN", {
				style: "currency",
				currency: "INR",
				minimumFractionDigits: 2,
				maximumFractionDigits: 2
			});
		},

		// ====================================
		// BATCH SEARCH
		// ====================================
		onBatchSearch: function () {
			var batch = this.byId("batchInput").getValue().trim();

			if (!batch) {
				MessageToast.show(
					"Enter a batch number or manufacturer details."
				);
				return;
			}

			MessageBox.information(
				"Batch verification API is not yet connected."
			);
		},

		// ====================================
		// LOGIN
		// ====================================

		onLogout: async function () {
			if (this._oProfilePopover) {
				this._oProfilePopover.close();
			}

			const response = await this._call("LOGOUT", {});

			if (!response.success) {
				this._showResult(response);
				return;
			}



			sessionStorage.removeItem("VAYVA_USER");
			sessionStorage.removeItem("VAYVA_USER_SESSION");

			this.fnResetButtons()
		},

		_call: async function (api, params) {
			try {
				const response = await this.execute(api, params);

				if (!response || typeof response.success !== "boolean") {
					throw new Error("Invalid server response");
				}

				return response;

			} catch (error) {
				console.error("Authentication Error:", error);

				return {
					success: false,
					message: error.message || "Server connection failed"
				};
			}
		},
		execute: async function (api, params) {
			const endpoint = "/logout";
			const BASE_URL = "/api/auth";

			if (!endpoint) {
				return {
					success: false,
					message: "Invalid authentication API: " + api
				};
			}

			try {
				const response = await fetch(BASE_URL + endpoint, {
					method: "POST",
					credentials: "include",
					headers: {
						"Content-Type": "application/json"
					},
					body: JSON.stringify(params || {})
				});

				const result = await response.json();

				if (!response.ok) {
					return {
						success: false,
						message: result.message || "Request failed",
						errors: result.errors || []
					};
				}

				return result;

			} catch (error) {
				console.error("Authentication API Error:", error);

				return {
					success: false,
					message: "Unable to connect to the server. Please try again."
				};
			}
		},





		_openPincodeDialog: async function () {

			if (!this._pincodeDialog) {

				this._pincodeDialog = await sap.ui.core.Fragment.load({
					id: this.getView().getId(),
					name: "vayvaFDMSCustomerUI.view.fragment.DeliveryPincode",
					controller: this
				});

				this.getView().addDependent(this._pincodeDialog);
			}

			this._pincodeDialog.open();
		},

		onCancelPincode: function () {

			this._pendingCartProduct = null;

			this._pincodeDialog.close();
		},

		onPincodeInputChange: function (oEvent) {

			var sValue = oEvent.getParameter("value");

			sValue = sValue.replace(/\D/g, "").slice(0, 6);

			oEvent.getSource().setValue(sValue);
			this.onVerifyPincode()
		},
		checkPincodeAvailable: function (sPincode) {

			sPincode = String(sPincode || "").trim();

			// Validate 6-digit pincode
			if (!/^\d{6}$/.test(sPincode)) {
				return false;
			}

			var aPincodes = this.getView()
				.getModel("home")
				.getProperty("/pincodes") || [];

			var oPincode = aPincodes.find(function (item) {
				return String(item.pincode).trim() === sPincode;
			});

			// Check pincode and delivery availability
			if (!oPincode || Number(oPincode.delivery_available) !== 1) {
				return false;
			}

			return true;
		},
		onVerifyPincode: function () {

			var oInput = this.byId("deliveryPincodeInput");
			var oMessage = this.byId("deliveryPincodeMessage");
			var oVerifyBtn = this.byId("idCheckDeliveryPincodeVerifyButton");

			var sPincode = oInput.getValue().trim();

			oMessage.setVisible(false);
			oVerifyBtn.setVisible(false);

			if (!/^\d{6}$/.test(sPincode)) {

				oMessage.setText("Please enter a valid 6-digit pincode.");
				oMessage.setVisible(true);
				oVerifyBtn.setVisible(false);

				return;
			}

			var aPincodes = this.getView()
				.getModel("home")
				.getProperty("/pincodes") || [];

			var oPincode = aPincodes.find(function (item) {
				return String(item.pincode).trim() === sPincode;
			});

			// Pincode not found
			if (!oPincode) {

				oMessage.setText(
					"Sorry! We currently do not deliver to pincode " +
					sPincode + "."
				);

				oMessage.setVisible(true);
				oVerifyBtn.setVisible(false);

				return;
			}

			// Delivery disabled for this pincode
			if (Number(oPincode.delivery_available) !== 1) {

				oMessage.setText(
					"Delivery is currently unavailable in " +
					(oPincode.area_name || sPincode) + "."
				);

				oMessage.setVisible(true);
				oVerifyBtn.setVisible(false);

				return;
			}

			oVerifyBtn.setVisible(true);
			// Pincode successfully verified
			this._verifiedPincode = sPincode;
			this._verifiedPincodeDetails = oPincode;
			this.setGlobalData("/verifyPinCode", true);
			this.setGlobalData("/verifedPinCode", oPincode);

			sap.m.MessageToast.show(
				"Delivery available in " + (oPincode.area_name || sPincode)
			);

			if (this._pendingCartProduct) {
				this._addHomeProductToCarts(this._pendingCartProduct)
				this._pendingCartProduct = null;
			}
			// this.byId("idDeliveryPincodeCheckmapColor").setColor("#008000")

			setTimeout(() => {
				this._pincodeDialog.close();
			}, 1000);

			// Add the product only after verification
			if (this._pendingCartProduct) {

				this._addProductToCart(this._pendingCartProduct);

				this._pendingCartProduct = null;
			}
		},
           
			onDetectPincode: function () {

    var that = this;
    var oMessage = this.byId("deliveryPincodeMessage");

    oMessage.setText("Detecting your location...");
    oMessage.setVisible(true);

    if (!navigator.geolocation) {

        oMessage.setText(
            "Location is not supported by your browser. Please enter your pincode manually."
        );

        return;
    }

    navigator.geolocation.getCurrentPosition(

        async function (oPosition) {

            var fLat = oPosition.coords.latitude;
            var fLng = oPosition.coords.longitude;

            try {

                var sUrl =
                    "https://nominatim.openstreetmap.org/reverse" +
                    "?format=jsonv2" +
                    "&lat=" + fLat +
                    "&lon=" + fLng;

                var oResponse = await fetch(sUrl);

                if (!oResponse.ok) {
                    throw new Error("Location lookup failed.");
                }

                var oResult = await oResponse.json();

                var sPincode =
                    oResult.address &&
                    oResult.address.postcode;

                if (!sPincode || !/^\d{6}$/.test(String(sPincode).trim())) {

                    oMessage.setText(
                        "Unable to detect your pincode. Please enter it manually."
                    );

                    oMessage.setVisible(true);
                    return;
                }

                that.byId("deliveryPincodeInput")
                    .setValue(String(sPincode).trim());

                // Verify detected pincode
                that.onVerifyPincode();

            } catch (error) {

                console.error("Pincode detection error:", error);

                oMessage.setText(
                    "Unable to retrieve your pincode. Please enter it manually."
                );

                oMessage.setVisible(true);
            }

        },

        function (oError) {

            console.warn("Location permission error:", oError);

            var sMessage = "Unable to detect your location. Please enter your pincode manually.";

            if (oError.code === 1) {
                sMessage = "Location permission denied. Please enable location access or enter your pincode manually.";
            } else if (oError.code === 2) {
                sMessage = "Your location is unavailable. Please enter your pincode manually.";
            } else if (oError.code === 3) {
                sMessage = "Location detection timed out. Please try again or enter your pincode manually.";
            }

            oMessage.setText(sMessage);
            oMessage.setVisible(true);

        },

        {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 60000
        }
    );
},

		onDetectPincode1: function () {

			var oMessage = this.byId("deliveryPincodeMessage");

			oMessage.setText("Detecting your location...");
			oMessage.setVisible(true);

			if (!navigator.geolocation) {

				oMessage.setText(
					"Location is not supported by your browser. Please enter your pincode manually."
				);

				return;
			}

			navigator.geolocation.getCurrentPosition(

				async function (oPosition) {

					var fLat = oPosition.coords.latitude;
					var fLng = oPosition.coords.longitude;

					try {

						var sUrl =
							"https://nominatim.openstreetmap.org/reverse" +
							"?format=jsonv2" +
							"&lat=" + fLat +
							"&lon=" + fLng;

						var oResponse = await fetch(sUrl);

						if (!oResponse.ok) {
							throw new Error("Location lookup failed.");
						}

						var oResult = await oResponse.json();

						var sPincode =
							oResult.address &&
							oResult.address.postcode;

						if (!sPincode) {

							oMessage.setText(
								"Unable to detect pincode from your location. Please enter it manually."
							);

							return;
						}

						this.byId("deliveryPincodeInput")
							.setValue(String(sPincode));

						// Verify automatically after detecting pincode
						this.onVerifyPincode();

					} catch (error) {

						oMessage.setText(
							"Unable to retrieve your pincode. Please enter it manually."
						);

						oMessage.setVisible(true);

					}

				}.bind(this),

				function () {

					oMessage.setText(
						"Location permission denied or unavailable. Please enter your pincode manually."
					);

					oMessage.setVisible(true);

				},

				{
					enableHighAccuracy: true,
					timeout: 15000,
					maximumAge: 60000
				}
			);
		},


		onOpenCustomerProfile: function (oSource) {
			var oView = this.getView();

			// Get user session
			var sUserData = this.getSession();

			if (!sUserData) {
				sap.m.MessageToast.show("User session not found");
				return;
			}

			var oUser;

			try {
				// Support both { user: {...} } and direct user objects
				oUser = sUserData.user || sUserData;

				if (!oUser || typeof oUser !== "object" || Array.isArray(oUser)) {
					sap.m.MessageToast.show("Invalid user session");
					return;
				}

			} catch (e) {
				sap.m.MessageToast.show("Invalid user session");
				return;
			}

			var oModel = new sap.ui.model.json.JSONModel(oUser);

			if (!this._oProfilePopover) {

				this._oProfilePopover = new sap.m.ResponsivePopover({
					title: "My Account",
					placement: sap.m.PlacementType.Bottom,
					contentWidth: "340px",
					showHeader: true,
					horizontalScrolling: false,
					verticalScrolling: true,

					content: [

						// PROFILE HEADER
						new sap.m.VBox({
							alignItems: "Center",
							items: [

								// new sap.m.Avatar({
								//     displaySize: "S",
								//     displayShape: "Circle",
								//     icon: "sap-icon://person-placeholder"
								// }).addStyleClass("vayvaProfileAvatar sapUiSmallMarginTop"),

								new sap.m.Title({
									text: "{/full_name}",
									level: "H3"
								}).addStyleClass("vayvaProfileName sapUiSmallMarginTop"),

								new sap.m.Text({
									text: "{/role}"
								}).addStyleClass("vayvaProfileRole")
							]
						}).addStyleClass("vayvaProfileHeader"),

						// CUSTOMER INFORMATION
						new sap.m.VBox({
							items: [

								new sap.m.Label({
									text: "EMAIL ADDRESS"
								}).addStyleClass("vayvaProfileLabel"),

								new sap.m.Text({
									text: "{/email}",
									wrapping: true
								}).addStyleClass("vayvaProfileValue"),

								new sap.m.Label({
									text: "MOBILE NUMBER"
								}).addStyleClass("vayvaProfileLabel"),

								new sap.m.Text({
									text: "{/mobile}"
								}).addStyleClass("vayvaProfileValue"),

								new sap.m.Label({
									text: "CUSTOMER ID"
								}).addStyleClass("vayvaProfileLabel"),

								new sap.m.Text({
									text: "{/user_code}"
								}).addStyleClass("vayvaProfileValue")

							]
						}).addStyleClass("vayvaProfileDetails"),

						// PROFILE ACTIONS
						new sap.m.VBox({
							items: [

								new sap.m.Button({
									text: "Update Address",
									icon: "sap-icon://addresses",
									type: "Default",
									width: "100%",
									press: this.onOpenAddress.bind(this)
								}).addStyleClass("vayvaProfileAction"),

								new sap.m.Button({
									text: "Change Password",
									icon: "sap-icon://key",
									type: "Default",
									width: "100%",
									press: this.onChangePassword.bind(this)
								}).addStyleClass("vayvaProfileAction"),

								new sap.m.Button({
									text: "Logout",
									icon: "sap-icon://log",
									type: "Reject",
									width: "100%",
									press: this.onLogout.bind(this)
								}).addStyleClass("vayvaProfileLogout")

							]
						}).addStyleClass("vayvaProfileActions")

					]

				}).addStyleClass("vayvaCustomerProfilePopover");

				this._oProfilePopover.setModel(oModel);
				oView.addDependent(this._oProfilePopover);

			} else {

				this._oProfilePopover.setModel(oModel);

			}

			// OPEN POPOVER
			if (this._oProfilePopover && oSource) {
				this._oProfilePopover.openBy(oSource);
			}
		},


		// change password

		// ==========================================
		// CHANGE PASSWORD DIALOG
		// ==========================================

		onChangePassword: async function () {
			if (this._oProfilePopover) {
				this._oProfilePopover.close();
			}

			if (!this._changePasswordDialog) {
				this._changePasswordDialog = await this.loadFragment({
					name: "vayvaFDMSCustomerUI.view.fragment.ChangePassword"
				});
			}

			this._clearChangePasswordFields();
			this._changePasswordDialog.open();
		},

		// ==========================================
		// CLOSE CHANGE PASSWORD DIALOG
		// ==========================================

		onCloseChangePassword: function () {
			if (this._changePasswordDialog) {
				this._changePasswordDialog.close();
			}

			this._clearChangePasswordFields();
		},

		// ==========================================
		// CLEAR PASSWORD FIELDS
		// ==========================================

		_clearChangePasswordFields: function () {
			if (this.byId("currentPassword")) {
				this.byId("currentPassword").setValue("");
			}

			if (this.byId("newPassword")) {
				this.byId("newPassword").setValue("");
			}

			if (this.byId("confirmPassword")) {
				this.byId("confirmPassword").setValue("");
			}
		},

		// ==========================================
		// SAVE / UPDATE PASSWORD
		// ==========================================

		onSaveChangePassword: async function () {

			var oCurrentInput = this.byId("currentPassword");
			var oNewInput = this.byId("newPassword");
			var oConfirmInput = this.byId("confirmPassword");

			var sCurrentPassword = oCurrentInput.getValue();
			var sNewPassword = oNewInput.getValue();
			var sConfirmPassword = oConfirmInput.getValue();

			// Required validation
			if (!sCurrentPassword || !sNewPassword || !sConfirmPassword) {
				sap.m.MessageBox.warning(
					"Please fill all password fields."
				);
				return;
			}

			// Minimum length
			if (sNewPassword.length < 8) {
				sap.m.MessageBox.warning(
					"New password must contain at least 8 characters."
				);
				return;
			}

			// Uppercase validation
			if (!/[A-Z]/.test(sNewPassword)) {
				sap.m.MessageBox.warning(
					"New password must contain at least one uppercase letter."
				);
				return;
			}

			// Lowercase validation
			if (!/[a-z]/.test(sNewPassword)) {
				sap.m.MessageBox.warning(
					"New password must contain at least one lowercase letter."
				);
				return;
			}

			// Number validation
			if (!/[0-9]/.test(sNewPassword)) {
				sap.m.MessageBox.warning(
					"New password must contain at least one number."
				);
				return;
			}

			// Special character validation
			if (!/[^A-Za-z0-9]/.test(sNewPassword)) {
				sap.m.MessageBox.warning(
					"New password must contain at least one special character."
				);
				return;
			}

			// Confirm password
			if (sNewPassword !== sConfirmPassword) {
				sap.m.MessageBox.error(
					"New password and confirm password do not match."
				);
				return;
			}

			// Same password validation
			if (sCurrentPassword === sNewPassword) {
				sap.m.MessageBox.warning(
					"Your new password must be different from your current password."
				);
				return;
			}

			try {

				sap.ui.core.BusyIndicator.show(0);

				var oResponse = await fetch("/api/auth/change-password", {
					method: "POST",
					credentials: "include",
					headers: {
						"Content-Type": "application/json"
					},
					body: JSON.stringify({
						current_password: sCurrentPassword,
						new_password: sNewPassword
					})
				});

				var oResult = await oResponse.json();

				if (!oResponse.ok || !oResult.success) {
					throw new Error(
						oResult.message || "Unable to change password."
					);
				}

				sap.m.MessageBox.success(
					oResult.message || "Password changed successfully!",
					{
						title: "Password Updated",
						onClose: function () {
							this._changePasswordDialog.close();
							this._clearChangePasswordFields();
						}.bind(this)
					}
				);

			} catch (error) {

				sap.m.MessageBox.error(
					error.message || "Failed to change password."
				);

			} finally {

				sap.ui.core.BusyIndicator.hide();

			}
		},


		// end change apswrod

		onCustomerLogout: function () {
			this._oProfilePopover.close();

			sessionStorage.clear();
			localStorage.removeItem("user");

			this.onLogout()
		},



		// Address Start

		onOpenAddress: function () {
			if (this._oProfilePopover) {
				this._oProfilePopover.close();
			}

			this.getUserAddresses();
		},

		_getAddressApiUrl: function (sPath) {

			const oCustomer = this.getSession()?.user;

			if (!oCustomer?.id) {
				throw new Error("Customer session not found");
			}

			return `/api/customers/${oCustomer.id}/addresses${sPath || ""}`;
		},

		_callAddressApi: async function (sUrl, sMethod = "GET", oData = null) {

			const oOptions = {
				method: sMethod,
				headers: {
					"Content-Type": "application/json"
				}
			};

			if (oData) {
				oOptions.body = JSON.stringify(oData);
			}

			const oResponse = await fetch(sUrl, oOptions);

			const oResult = await oResponse.json();

			if (!oResponse.ok || !oResult.success) {
				throw new Error(oResult.message || "Address API failed");
			}

			return oResult;
		},
		getUserAddresses: async function () {

			try {

				sap.ui.core.BusyIndicator.show(0);

				const oResult = await this._callAddressApi(
					this._getAddressApiUrl(""),
					"GET"
				);

				const oAddressModel = new sap.ui.model.json.JSONModel({
					addresses: oResult.data || []
				});

				this.getView().setModel(
					oAddressModel,
					"addressModel"
				);

				await this.onOpenAddressFragment();

			} catch (error) {

				sap.m.MessageBox.error(error.message);

			} finally {

				sap.ui.core.BusyIndicator.hide();

			}
		},

		onOpenAddressFragment: async function () {

			const oView = this.getView();

			if (!this._oAddressDialog) {

				this._oAddressDialog = await sap.ui.core.Fragment.load({
					id: oView.getId(),
					name: "vayvaFDMSCustomerUI.view.fragment.AddressManagement",
					controller: this
				});

				oView.addDependent(this._oAddressDialog);
			}

			this.byId("addressListView").setVisible(true);
			this.byId("addressFormView").setVisible(false);

			this._oAddressDialog.open();
		},




		onSaveAddresses: async function () {

			try {

				sap.ui.core.BusyIndicator.show(0);

				await this._loadCustomerAddresses();

				this._oAddressDialog.close();

				sap.m.MessageToast.show("Addresses saved successfully");

			} catch (error) {

				sap.m.MessageBox.error(error.message);

			} finally {
				sap.ui.core.BusyIndicator.hide();
			}

		},



		onGetCurrentLocation: function () {

			if (!navigator.geolocation) {

				sap.m.MessageBox.error(
					"Geolocation is not supported by your browser"
				);

				return;
			}

			const that = this;

			sap.ui.core.BusyIndicator.show(0);

			navigator.geolocation.getCurrentPosition(

				function (oPosition) {

					const oCoords = oPosition.coords;

					const sLat = oCoords.latitude.toFixed(7);
					const sLng = oCoords.longitude.toFixed(7);

					that.byId("latitude").setValue(sLat);
					that.byId("longitude").setValue(sLng);

					that._locationAccuracy = oCoords.accuracy;
					that._locationCapturedAt = new Date().toISOString();
					that._locationSource = "gps";

					that.byId("locationAccuracy").setText(
						"GPS accuracy: " +
						Math.round(oCoords.accuracy) +
						" meters"
					);

					that._updateAddressMap(sLat, sLng);

					sap.ui.core.BusyIndicator.hide();

					sap.m.MessageToast.show(
						"Current location captured"
					);

				},

				function (oError) {

					sap.ui.core.BusyIndicator.hide();

					sap.m.MessageBox.error(
						"Unable to get location: " + oError.message
					);

				},

				{
					enableHighAccuracy: true,
					timeout: 15000,
					maximumAge: 0
				}
			);
		},

		_updateAddressMap: function (sLat, sLng) {

			const oMapContainer = document.getElementById(
				this.getView().getId() + "--addressMap"
			);

			if (!oMapContainer) {
				return;
			}

			if (!sLat || !sLng) {

				oMapContainer.innerHTML =
					"<div style='padding:35px;text-align:center;color:#777'>" +
					"Capture your location to view the map" +
					"</div>";

				return;
			}

			const fLat = Number(sLat);
			const fLng = Number(sLng);

			if (
				!Number.isFinite(fLat) ||
				!Number.isFinite(fLng) ||
				fLat < -90 || fLat > 90 ||
				fLng < -180 || fLng > 180
			) {
				return;
			}

			const sUrl =
				"https://www.openstreetmap.org/export/embed.html?" +
				"bbox=" +
				(fLng - 0.005) + "%2C" +
				(fLat - 0.005) + "%2C" +
				(fLng + 0.005) + "%2C" +
				(fLat + 0.005) +
				"&layer=mapnik&marker=" +
				fLat + "%2C" + fLng;

			oMapContainer.innerHTML = "";

			const oIframe = document.createElement("iframe");

			oIframe.src = sUrl;
			oIframe.width = "100%";
			oIframe.height = "280";
			oIframe.style.border = "0";
			oIframe.loading = "lazy";
			oIframe.referrerPolicy = "no-referrer";

			oMapContainer.appendChild(oIframe);
		},

		onOpenGoogleMaps: function () {

			const sLat = this.byId("latitude").getValue();
			const sLng = this.byId("longitude").getValue();

			if (!sLat || !sLng) {

				sap.m.MessageToast.show(
					"Please capture your location first"
				);

				return;
			}

			const sUrl =
				"https://www.google.com/maps?q=" +
				encodeURIComponent(sLat + "," + sLng);

			window.open(sUrl, "_blank", "noopener,noreferrer");
		},
		// ==========================================
		// SAVE ADDRESSES
		// ==========================================


		onAddAddress: function () {

			this._isEdit = false;
			this._editAddressId = null;

			this._clearAddressForm();

			this.byId("addressListView").setVisible(false);
			this.byId("addressFormView").setVisible(true);

			this.byId("addressFormTitle").setText("Add New Address");
			this.byId("submitAddressButton").setText("Save Address");
		},

		onEditAddress: function (oEvent) {

			const oContext = oEvent.getSource()
				.getBindingContext("addressModel");

			const oAddress = oContext.getObject();

			this._isEdit = true;
			this._editAddressId = oAddress.id;

			this._clearAddressForm();

			this.byId("addressType").setSelectedKey(
				oAddress.address_type || "home"
			);

			this.byId("firstName").setValue(oAddress.first_name || "");
			this.byId("lastName").setValue(oAddress.last_name || "");
			this.byId("contactName").setValue(oAddress.contact_name || "");
			this.byId("contactMobile").setValue(oAddress.contact_mobile || "");
			this.byId("alternativeMobile").setValue(oAddress.alternative_mobile || "");

			this.byId("addressLine1").setValue(oAddress.address_line1 || "");
			this.byId("addressLine2").setValue(oAddress.address_line2 || "");
			this.byId("landmark").setValue(oAddress.landmark || "");

			this.byId("city").setValue(oAddress.city || "");
			this.byId("state").setValue(oAddress.state || "");
			this.byId("country").setValue(oAddress.country || "India");
			this.byId("pincode").setValue(oAddress.pincode || "");

			this.byId("deliveryInstructions").setValue(
				oAddress.delivery_instructions || ""
			);

			this.byId("latitude").setValue(oAddress.latitude || "");
			this.byId("longitude").setValue(oAddress.longitude || "");

			this.byId("makeDefault").setSelected(!!oAddress.is_default);

			this._locationAccuracy = oAddress.location_accuracy_meters;
			this._locationCapturedAt = oAddress.location_captured_at;
			this._locationSource = oAddress.location_source || "manual";

			this.byId("addressListView").setVisible(false);
			this.byId("addressFormView").setVisible(true);

			this.byId("addressFormTitle").setText("Edit Address");
			this.byId("submitAddressButton").setText("Update Address");

			this._updateAddressMap(
				oAddress.latitude,
				oAddress.longitude
			);
		},

		onBackToAddressList: function () {

			this.byId("addressFormView").setVisible(false);
			this.byId("addressListView").setVisible(true);

		},

		onCancelAddress: function () {

			this._clearAddressForm();

			this.byId("addressFormView").setVisible(false);
			this.byId("addressListView").setVisible(true);

			this._isEdit = false;
			this._editAddressId = null;
		},










		_clearAddressForm: function () {

			[
				"firstName",
				"lastName",
				"contactName",
				"contactMobile",
				"alternativeMobile",
				"addressLine1",
				"addressLine2",
				"landmark",
				"city",
				"state",
				"pincode",
				"latitude",
				"longitude",
				"deliveryInstructions"
			].forEach(function (sId) {

				this.byId(sId).setValue("");

			}, this);

			this.byId("addressType").setSelectedKey("home");

			this.byId("country").setValue("India");

			this.byId("makeDefault").setSelected(false);

			this.byId("locationAccuracy").setText(
				"Location accuracy not available"
			);

			this._locationAccuracy = null;
			this._locationCapturedAt = null;
			this._locationSource = "manual";

			this._updateAddressMap(null, null);
		},



		_getAddressApiUrl: function (sPath) {

			const oCustomer = this.getSession()?.user;

			if (!oCustomer?.id) {
				throw new Error("Customer session not found");
			}

			return `/api/customers/${oCustomer.id}/addresses${sPath || ""}`;
		},

		_callAddressApi: async function (sUrl, sMethod = "GET", oData = null) {

			const oOptions = {
				method: sMethod,
				headers: {
					"Content-Type": "application/json"
				}
			};

			if (oData) {
				oOptions.body = JSON.stringify(oData);
			}

			const oResponse = await fetch(sUrl, oOptions);

			const oResult = await oResponse.json();

			if (!oResponse.ok || !oResult.success) {
				throw new Error(oResult.message || "Address API failed");
			}

			return oResult;
		},


		onSubmitAddress: async function () {

			const that = this;

			const oAddress = {
				address_type: this.byId("addressType").getSelectedKey(),
				first_name: this.byId("firstName").getValue().trim(),
				last_name: this.byId("lastName").getValue().trim(),
				contact_name: this.byId("contactName").getValue().trim(),
				contact_mobile: this.byId("contactMobile").getValue().trim(),
				alternative_mobile: this.byId("alternativeMobile").getValue() || null,
				address_line1: this.byId("addressLine1").getValue().trim(),
				address_line2: this.byId("addressLine2").getValue() || null,
				landmark: this.byId("landmark").getValue() || null,
				city: this.byId("city").getValue().trim(),
				state: this.byId("state").getValue().trim(),
				country: this.byId("country").getValue() || "India",
				pincode: this.byId("pincode").getValue().trim(),
				latitude: this.byId("latitude").getValue() || null,
				longitude: this.byId("longitude").getValue() || null,

				map_location_url: null,
				location_accuracy_meters: this._locationAccuracy || null,
				location_captured_at: this._locationCapturedAt || null,
				location_source: this._locationSource || "manual",

				delivery_instructions:
					this.byId("deliveryInstructions").getValue() || null,

				is_default: this.byId("makeDefault").getSelected(),
				is_verified: false,
				status: true
			};

			if (!oAddress.first_name ||
				!oAddress.contact_mobile ||
				!oAddress.address_line1 ||
				!oAddress.city ||
				!oAddress.state ||
				!oAddress.pincode) {

				sap.m.MessageBox.warning("Please fill all required fields");
				return;
			}
			var bAvailable = this.checkPincodeAvailable(oAddress.pincode);
			if (!bAvailable) {
				sap.m.MessageBox.warning("Delivery service is currently unavailable at this pincode. Please check our available delivery areas and try another pincode.");
				return;
			}

			if (oAddress.latitude && oAddress.longitude) {
				oAddress.map_location_url =
					`https://www.google.com/maps?q=${oAddress.latitude},${oAddress.longitude}`;
			}

			try {

				sap.ui.core.BusyIndicator.show(0);

				let oResult;

				if (this._isEdit && this._editAddressId) {

					const sUrl = this._getAddressApiUrl(
						"/" + this._editAddressId
					);

					oResult = await this._callAddressApi(
						sUrl,
						"PUT",
						oAddress
					);

					sap.m.MessageToast.show("Address updated successfully");

				} else {

					oResult = await this._callAddressApi(
						this._getAddressApiUrl(""),
						"POST",
						oAddress
					);

					sap.m.MessageToast.show("Address added successfully");
				}

				await this._loadCustomerAddresses();

				this.byId("addressFormView").setVisible(false);
				this.onCloseAddressDialog();

				this._isEdit = false;
				this._editAddressId = null;

			} catch (error) {

				sap.m.MessageBox.error(error.message);

			} finally {
				sap.ui.core.BusyIndicator.hide();
			}
		},


		onDeleteAddress: function (oEvent) {

			const oContext = oEvent.getSource()
				.getBindingContext("addressModel");

			const oAddress = oContext.getObject();

			sap.m.MessageBox.confirm(
				"Are you sure you want to delete this address?",
				{
					actions: [
						sap.m.MessageBox.Action.DELETE,
						sap.m.MessageBox.Action.CANCEL
					],

					emphasizedAction: sap.m.MessageBox.Action.DELETE,

					onClose: async function (sAction) {

						if (sAction !== sap.m.MessageBox.Action.DELETE) {
							return;
						}

						try {

							sap.ui.core.BusyIndicator.show(0);

							await this._callAddressApi(
								this._getAddressApiUrl("/" + oAddress.id),
								"DELETE"
							);

							await this._loadCustomerAddresses();

							sap.m.MessageToast.show(
								"Address deleted successfully"
							);

						} catch (error) {

							sap.m.MessageBox.error(error.message);

						} finally {

							sap.ui.core.BusyIndicator.hide();

						}

					}.bind(this)
				}
			);
		},

		onCloseAddressDialog: function () {

			this._oAddressDialog.close();

		}
		,



		onSelectDefaultAddress: async function (oEvent) {

			const oContext = oEvent.getSource()
				.getBindingContext("addressModel");

			const oAddress = oContext.getObject();

			if (!oEvent.getParameter("selected")) {
				return;
			}

			try {

				sap.ui.core.BusyIndicator.show(0);

				await this._callAddressApi(
					this._getAddressApiUrl(
						"/" + oAddress.id + "/default"
					),
					"PATCH"
				);

				await this._loadCustomerAddresses();

				sap.m.MessageToast.show("Default address updated");

			} catch (error) {

				sap.m.MessageBox.error(error.message);
				await this._loadCustomerAddresses();

			} finally {
				sap.ui.core.BusyIndicator.hide();
			}
		},




		_loadCustomerAddresses: async function () {

			const oResult = await this._callAddressApi(
				this._getAddressApiUrl(""),
				"GET"
			);

			const oModel = this.getView().getModel("addressModel");

			oModel.setProperty("/addresses", oResult.data || []);
			oModel.refresh(true);

		},

		// Address End



		onSearchBatchReport: async function () {

			const oInput = this.byId("batchInput");
			const sNumber = oInput.getValue().trim();

			if (!sNumber) {
				sap.m.MessageToast.show(
					"Please enter batch number or manufacturing number"
				);
				return;
			}

			try {

				sap.ui.core.BusyIndicator.show(0);

				const response = await fetch(
					"/api/batch-number-reports?search=" +
					encodeURIComponent(sNumber) +
					"&status=active",
					{
						credentials: "same-origin"
					}
				);

				const result = await response.json();

				if (!response.ok || !result.success) {
					throw new Error(result.message || "Search failed");
				}

				const aReports = result.data || [];

				if (!aReports.length) {
					sap.m.MessageBox.information(
						"No active batch report found."
					);
					return;
				}

				if (aReports.length > 1) {
					sap.m.MessageBox.information(
						"Multiple reports found. Please refine your search."
					);
					return;
				}

				const oReport = aReports[0];

				const sBaseUrl = window.location.origin;

				const sBatchUrl =
					sBaseUrl + "/" + oReport.batch_report_pdf_path;

				const sManufacturingUrl =
					oReport.manufacturing_details_pdf_path
						? sBaseUrl + "/" + oReport.manufacturing_details_pdf_path
						: "";

				const oReportModel = new sap.ui.model.json.JSONModel({

					...oReport,

					includes_manufacturing_details:
						Boolean(Number(oReport.includes_manufacturing_details)),

					batchReportPdfUrl: sBatchUrl,

					manufacturingDetailsPdfUrl: sManufacturingUrl,

					batchReportPreviewHtml:
						'<iframe src="' + sBatchUrl +
						'" width="100%" height="420px" ' +
						'style="border:1px solid #ddd;border-radius:9px;" ' +
						'type="application/pdf"></iframe>',

					manufacturingPreviewHtml:
						sManufacturingUrl
							? '<iframe src="' + sManufacturingUrl +
							'" width="100%" height="420px" ' +
							'style="border:1px solid #ddd;border-radius:9px;" ' +
							'type="application/pdf"></iframe>'
							: ""

				});

				if (!this._oBatchReportDialog) {

					this._oBatchReportDialog =
						await sap.ui.core.Fragment.load({
							id: this.getView().getId(),
							name: "vayvaFDMSCustomerUI.view.fragment.BatchReportDialog",
							controller: this
						});

					this.getView().addDependent(
						this._oBatchReportDialog
					);
				}

				this._oBatchReportDialog.setModel(
					oReportModel,
					"batchReport"
				);

				this._oBatchReportDialog.open();

			} catch (error) {

				sap.m.MessageBox.error(
					error.message || "Unable to retrieve report"
				);

			} finally {

				sap.ui.core.BusyIndicator.hide();

			}
		},
		onCloseBatchReportDialog: function () {

			if (this._oBatchReportDialog) {
				this._oBatchReportDialog.close();
			}

		},
		onOpenBatchReportPDF: function () {

			const oReport = this._oBatchReportDialog
				.getModel("batchReport")
				.getData();

			window.open(
				oReport.batchReportPdfUrl,
				"_blank",
				"noopener"
			);

		},

		onOpenManufacturingPDF: function () {

			const oReport = this._oBatchReportDialog
				.getModel("batchReport")
				.getData();

			if (!oReport.manufacturingDetailsPdfUrl) {
				sap.m.MessageToast.show("PDF not available");
				return;
			}

			window.open(
				oReport.manufacturingDetailsPdfUrl,
				"_blank",
				"noopener"
			);

		},
















		// ============================================
		// NEW HOMEPAGE PRODUCT CART FUNCTIONS
		// MODEL: home
		// ============================================


		// ADD TO CART BUTTON
		onHomeAddProduct: function (oEvent) {

			var oContext = oEvent.getSource()
				.getBindingContext("home");

			if (!oContext) {
				MessageToast.show("Product not available");
				return;
			}

			var oProduct = oContext.getObject();

			// Save product for pincode verification
			this._pendingCartProduct = oProduct;

			// Ask for delivery pincode
			// Already verified
			if (!this._verifiedPincode) {
				this._openPincodeDialog();
				return;
			}



			this._addHomeProductToCarts(oProduct);

			this._pendingCartProduct = null;

			MessageToast.show(
				oProduct.product_name + " added to cart"
			);





		},


		// INCREASE QUANTITY BUTTON
		onIncreaseHomeProduct: function (oEvent) {

			var oContext = oEvent.getSource()
				.getBindingContext("home");

			if (!oContext) {
				return;
			}

			var oProduct = oContext.getObject();

			this._addHomeProductToCarts(oProduct);
		},


		// DECREASE QUANTITY BUTTON
		onDecreaseHomeProduct: function (oEvent) {

			var oContext = oEvent.getSource()
				.getBindingContext("home");

			if (!oContext) {
				return;
			}

			var oProduct = oContext.getObject();

			this._decreaseHomeProductQuantity(oProduct.id);
		},


		// ============================================
		// ADD PRODUCT TO CART
		// ============================================

		_addHomeProductToCarts: function (oProduct) {

			if (!oProduct || !oProduct.id) {
				return;
			}

			var oExisting = this._cart.find(function (oItem) {
				return Number(oItem.product_id) === Number(oProduct.id);
			});

			if (oExisting) {

				oExisting.quantity += 1;

			} else {

				this._cart.push({
					product_id: oProduct.id,
					product_name: oProduct.product_name,
					product_code: oProduct.product_code,
					price: Number(oProduct.selling_price || 0),
					mrp: Number(oProduct.mrp || oProduct.selling_price || 0),
					quantity: 1,
					imageUrl: oProduct.imageUrl || ""
				});

			}

			this._saveHomeCarts();
		},


		// ============================================
		// DECREASE PRODUCT QUANTITY
		// ============================================

		_decreaseHomeProductQuantity: function (iProductId) {

			var oExisting = this._cart.find(function (oItem) {
				return Number(oItem.product_id) === Number(iProductId);
			});

			if (!oExisting) {
				return;
			}

			oExisting.quantity -= 1;

			if (oExisting.quantity <= 0) {

				this._cart = this._cart.filter(function (oItem) {
					return Number(oItem.product_id) !== Number(iProductId);
				});

			}

			this._saveHomeCarts();
		},


		// ============================================
		// SAVE CART AND REFRESH ALL MODELS
		// ============================================

		_saveHomeCarts: function () {

			try {

				localStorage.setItem(
					CART_STORAGE_KEY,
					JSON.stringify(this._cart)
				);

			} catch (error) {

				console.warn("Unable to save cart:", error);

			}

			this._refreshHomeProductQuantities();

			this._refreshCartModel();

			this._updateCheckoutModelCart();
		},


		// ============================================
		// REFRESH NEW HOME PRODUCT GRID
		// ============================================

		_refreshHomeProductQuantities: function () {

			var oHomeModel = this.getView().getModel("home");

			if (!oHomeModel) {
				return;
			}

			var aProducts = oHomeModel.getProperty("/products") || [];

			aProducts.forEach(function (oProduct) {

				var oCartItem = this._cart.find(function (oItem) {

					return Number(oItem.product_id) === Number(oProduct.id);

				});

				oProduct.cartQuantity = oCartItem
					? Number(oCartItem.quantity)
					: 0;

			}, this);
			const aPreparedProducts = this._prepareProducts(aProducts);

oHomeModel.setProperty("/products", aPreparedProducts);

			// oHomeModel.setProperty("/products", aProducts);

			oHomeModel.refresh(true);
		},


		// ============================================
		// INCREASE CART ITEM QUANTITY
		// ============================================

		onIncreaseCartItem: function (oEvent) {

			var oContext = oEvent.getSource().getBindingContext("cart");

			if (!oContext) {
				return;
			}

			var oItem = oContext.getObject();

			var oCartItem = this._cart.find(function (oItemInCart) {
				return Number(oItemInCart.product_id) === Number(oItem.product_id);
			});

			if (!oCartItem) {
				return;
			}

			oCartItem.quantity += 1;

			this._saveHomeCarts();
		},


		// ============================================
		// DECREASE CART ITEM QUANTITY
		// ============================================

		onDecreaseCartItem: function (oEvent) {

			var oContext = oEvent.getSource().getBindingContext("cart");

			if (!oContext) {
				return;
			}

			var oItem = oContext.getObject();

			var oCartItem = this._cart.find(function (oItemInCart) {
				return Number(oItemInCart.product_id) === Number(oItem.product_id);
			});

			if (!oCartItem) {
				return;
			}

			oCartItem.quantity -= 1;

			// Remove automatically when quantity reaches zero
			if (oCartItem.quantity <= 0) {
				this._cart = this._cart.filter(function (oItemInCart) {
					return Number(oItemInCart.product_id) !== Number(oItem.product_id);
				});
			}

			this._saveHomeCarts();
		},


		// ============================================
		// REMOVE CART ITEM COMPLETELY
		// ============================================

		onRemoveCartItem: function (oEvent) {

			var oContext = oEvent.getSource().getBindingContext("cart");

			if (!oContext) {
				return;
			}

			var oItem = oContext.getObject();

			this._cart = this._cart.filter(function (oItemInCart) {
				return Number(oItemInCart.product_id) !== Number(oItem.product_id);
			});

			this._saveHomeCarts();

			MessageToast.show(
				oItem.product_name + " removed from cart"
			);
		},
		onVayvaLogoPress: function () {
			window.open("https://vayvatechnologies.github.io/","_blank");
		}
,
_prepareProducts: function (aProducts) {

    return (aProducts || []).map(function (oProduct) {

        const mrp = Number(oProduct.mrp) || 0;
        const sellingPrice = Number(oProduct.selling_price) || 0;

        const hasDiscount =
            mrp > 0 && sellingPrice >= 0 && mrp > sellingPrice;

        const savings = hasDiscount ? mrp - sellingPrice : 0;

        const discountPercentage = hasDiscount
            ? Math.round((savings / mrp) * 100)
            : 0;

        const formatPrice = function (value) {
            return "₹" + value.toLocaleString("en-IN", {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2
            });
        };

        return {
            ...oProduct,

            displaySellingPrice: formatPrice(sellingPrice),
            displayMrp: formatPrice(mrp),

            hasDiscount: hasDiscount,

            discountLabel: discountPercentage + "% OFF",

            savingsLabel: "Save " + formatPrice(savings),

            displayMrpVisible: hasDiscount
        };

    });
},









/* =========================================================
   BREEZEE SCROLL REVEAL
   Independent controller methods
========================================================= */

_initBreezeeScrollAnimations: function () {

    var oPage = document.querySelector(".breezeeHomePage");

    if (!oPage) {
        return;
    }

    // Disconnect previous observer if already initialized
    if (this._breezeeScrollObserver) {
        this._breezeeScrollObserver.disconnect();
    }

    var aElements = oPage.querySelectorAll(
        ".breezeeScrollReveal"
    );

    if (!aElements.length) {
        return;
    }

    // Accessibility: show all content without animation
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        aElements.forEach(function (oElement) {
            oElement.classList.add("breezeeScrollVisible");
        });
        return;
    }

    // Browser fallback
    if (!("IntersectionObserver" in window)) {
        aElements.forEach(function (oElement) {
            oElement.classList.add("breezeeScrollVisible");
        });
        return;
    }

    var that = this;

    // Only prepare elements that have not already been revealed
    aElements.forEach(function (oElement) {
        if (!oElement.classList.contains("breezeeScrollVisible")) {
            oElement.classList.remove("breezeeScrollVisible");
        }
    });

    // Enable animation after elements are prepared
    oPage.classList.add("breezeeScrollAnimationEnabled");

    this._breezeeScrollObserver = new IntersectionObserver(
        function (aEntries, oObserver) {

            aEntries.forEach(function (oEntry) {

                if (oEntry.isIntersecting) {

                    oEntry.target.classList.add(
                        "breezeeScrollVisible"
                    );

                    // Animate only once
                    oObserver.unobserve(oEntry.target);
                }

            });

        },
        {
            root: null,
            threshold: 0.12,
            rootMargin: "0px 0px -40px 0px"
        }
    );

    aElements.forEach(function (oElement) {

        if (!oElement.classList.contains("breezeeScrollVisible")) {
            that._breezeeScrollObserver.observe(oElement);
        }

    });
},

/* Call this after dynamically loaded content is rendered */
_refreshBreezeeScrollAnimations: function () {

    this._initBreezeeScrollAnimations();

},

/* Cleanup when leaving the controller */
_destroyBreezeeScrollAnimations: function () {

    if (this._breezeeScrollObserver) {
        this._breezeeScrollObserver.disconnect();
        this._breezeeScrollObserver = null;
    }

}



	});
});