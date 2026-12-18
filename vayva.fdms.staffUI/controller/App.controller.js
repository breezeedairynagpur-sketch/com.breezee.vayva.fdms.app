sap.ui.define([
	'./BaseController',
	'sap/m/ResponsivePopover',
	'sap/m/MessagePopover',
	'sap/m/ActionSheet',
	'sap/m/Button',
	'sap/m/Link',
	'sap/m/NotificationListItem',
	'sap/m/MessageItem',
	'sap/ui/core/CustomData',
	'sap/m/MessageToast',
	'sap/ui/Device',
	'sap/ui/core/syncStyleClass',
	'sap/m/library',
	"sap/ui/core/EventBus",

	"sap/m/Popover",
"sap/m/VBox",
"sap/m/Text",
"sap/ui/core/Icon"
], function (
	BaseController,
	ResponsivePopover,
	MessagePopover,
	ActionSheet,
	Button,
	Link,
	NotificationListItem,
	MessageItem,
	CustomData,
	MessageToast,
	Device,
	syncStyleClass,
	mobileLibrary, EventBus,Popover,VBox,Text,Icon
) {
	"use strict";

	// shortcut for sap.m.PlacementType
	var PlacementType = mobileLibrary.PlacementType;

	// shortcut for sap.m.VerticalPlacementType
	var VerticalPlacementType = mobileLibrary.VerticalPlacementType;

	// shortcut for sap.m.ButtonType
	var ButtonType = mobileLibrary.ButtonType;

	return BaseController.extend("vayvaFDMSStaffUI.controller.App", {

		_bExpanded: true,

		onInit: function () {
			this.getView().addStyleClass(this.getOwnerComponent().getContentDensityClass());

			Device.media.attachHandler(this._handleWindowResize, this);
			this.getRouter().attachRouteMatched(this.onRouteChange.bind(this));



		},

		_handleWindowResize: function (oDevice) {
			if ((oDevice.name === "Tablet" && this._bExpanded) || oDevice.name === "Desktop") {
				this.onToggleSideNavigation();
				// set the _bExpanded to false on tablet devices
				// extending and collapsing of side navigation should be done when resizing from
				// desktop to tablet screen sizes)
				this._bExpanded = (oDevice.name === "Desktop");
			}
		},
		onToggleSideNavigation: function () {
    var oToolPage = this.byId("app");

    if (!oToolPage) {
        return;
    }

    oToolPage.setSideExpanded(!oToolPage.getSideExpanded());
},
 

		onExit: function () {
			Device.media.detachHandler(this._handleWindowResize, this);
		},

		onRouteChange: function (oEvent) {
			if (Device.system.phone) {
				//  this.onToggleSideNavigation();
			}
		},
onOpenBatchNumberReports: function () {
    this.getOwnerComponent()
        .getRouter()
        .navTo("manageBatchNumberReports");
},



onOpenCustomerProfile: function (oEvent) {
    var oView = this.getView();

    var sUserData = this.getSession();

    if (!sUserData) {
        sap.m.MessageToast.show("User session not found");
        return;
    }

    var oUser;

    try {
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

                        new sap.m.Avatar({
                            displaySize: "S",
                            displayShape: "Circle",
                            icon: "sap-icon://person-placeholder"
                        }).addStyleClass("vayvaProfileAvatar sapUiSmallMarginTop"),

                        new sap.m.Title({
                            text: "{/full_name}",
                            level: "H3"
                        }).addStyleClass("vayvaProfileName sapUiSmallMarginTop"),

                        new sap.m.Text({
                            text: "{/role}"
                        }).addStyleClass("vayvaProfileRole")

                    ]
                }).addStyleClass("vayvaProfileHeader"),

                // EMPLOYEE INFORMATION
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
                            text: "EMPLOYEE ID"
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

    this._oProfilePopover.openBy(oEvent.getSource());
},

		// ==========================================
		// CHANGE PASSWORD DIALOG
		// ==========================================

		onChangePassword: async function () {
			if (this._oProfilePopover) {
				this._oProfilePopover.close();
			}

			if (!this._changePasswordDialog) {
				this._changePasswordDialog = await this.loadFragment({
					name: "vayvaFDMSStaffUI.view.fragment.ChangePassword"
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
		onLogout: async function () {
			sessionStorage.removeItem("VAYVA_STAFF_USER_SESSION");
					this._updateLoginUI(false);
			 
                this.getOwnerComponent().getRouter().navTo("home");
			const response = await this._call("LOGOUT", {});

			if (!response.success) {
				this._showResult(response);
				return;
			}

			
				

			  
		},
		
        _updateLoginUI: function (bLoggedIn) {

            var ovayvaStaffAddState = this.getOwnerComponent().getModel("vayvaStaffAddState");

            if (ovayvaStaffAddState) {
                ovayvaStaffAddState.setProperty("/isLoggedIn", bLoggedIn);
                ovayvaStaffAddState.setProperty("/role", "");
            }
            ovayvaStaffAddState.refresh()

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



			onNotificationPress: function (oEvent) {

    if (!this._oNotificationPopover) {

        this._oNotificationPopover = new sap.m.Popover({
            title: "Notifications",
            placement: "Bottom",
            contentWidth: "280px",
            contentHeight: "150px",
            content: [
                new sap.m.VBox({
                    alignItems: "Center",
                    justifyContent: "Center",
                    height: "120px",
                    items: [
                        new sap.ui.core.Icon({
                            src: "sap-icon://bell",
                            size: "2rem",
                            color: "#8993A4"
                        }),
                        new sap.m.Text({
                            text: "No notifications right now"
                        }).addStyleClass("sapUiSmallMarginTop")
                    ]
                })
            ]
        });

        this.getView().addDependent(this._oNotificationPopover);
    }

    this._oNotificationPopover.openBy(oEvent.getSource());

},


		onMenuSelect: function (oEvent) {
			var sKey = oEvent.getParameter("item").getKey();
			if (sKey === "MyAssignedOrders") {
				this.getOwnerComponent().getRouter().navTo("MyAssignedOrders", {
					"?query": {
						filter: "ALL"
					}
				});
				return;
			}

			this.getOwnerComponent().getRouter().navTo(sKey);
			 // Close navigation drawer on mobile
    if (sap.ui.Device.system.phone) {
        this.byId("app").setSideExpanded(false);
    }
		},
	
		onAdmin:function(){
			this.getOwnerComponent().getRouter().navTo("admin");
		},
		onManager:function(){
			this.getOwnerComponent().getRouter().navTo("manager");
		},
		onDelivery:function(){
			this.getOwnerComponent().getRouter().navTo("delivery");
		},
		onDeliveryMyAssignedOrders:function(){
			this.getOwnerComponent().getRouter().navTo("MyAssignedOrders");
		},
		onDeliveryCashManagement:function(){
			this.getOwnerComponent().getRouter().navTo("deliveryCashManagement");
		}





	});
});