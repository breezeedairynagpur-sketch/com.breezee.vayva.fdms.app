sap.ui.define([
	"sap/ui/core/mvc/Controller",
	"sap/ui/core/UIComponent",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
     "sap/ui/model/json/JSONModel"
], function(Controller, UIComponent,
    MessageToast,
    MessageBox,JSONModel) {
	"use strict";

	return Controller.extend("vayvaFDMSStaffUI.controller.BaseController", {

		/**
		 * Convenience method for accessing the router.
		 * @public
		 * @returns {sap.ui.core.routing.Router} the router for this component
		 */
		getRouter : function () {
			return UIComponent.getRouterFor(this);
		},

		/**
		 * Convenience method for getting the view model by name.
		 * @public
		 * @param {string} [sName] the model name
		 * @returns {sap.ui.model.Model} the model instance
		 */
		getModel : function (sName) {
			return this.getView().getModel(sName);
		},

		/**
		 * Convenience method for setting the view model.
		 * @public
		 * @param {sap.ui.model.Model} oModel the model instance
		 * @param {string} sName the model name
		 * @returns {sap.ui.core.mvc.View} the view instance
		 */
		setModel : function (oModel, sName) {
			return this.getView().setModel(oModel, sName);
		},

		/**
		 * Returns a promises which resolves with the resource bundle value of the given key <code>sI18nKey</code>
		 *
		 * @public
		 * @param {string} sI18nKey The key
		 * @param {sap.ui.core.model.ResourceModel} oResourceModel The resource model
		 * @param {string[]} [aPlaceholderValues] The values which will repalce the placeholders in the i18n value
		 * @returns {Promise<string>} The promise
		 */
		getBundleTextByModel: function(sI18nKey, oResourceModel, aPlaceholderValues){
			return oResourceModel.getResourceBundle().then(function(oBundle){
				return oBundle.getText(sI18nKey, aPlaceholderValues);
			});
		},




        setUpdateLoginUIFlag: function () {

            let userData = this.getSession();
            let bLoggedIn = false;
            let role = "";
            if(userData && userData.user && userData.user.role){
                bLoggedIn = true;
                role = userData.user.role;
            }

var ovayvaStaffAddState = this.getOwnerComponent()
                .getModel("vayvaStaffAddState");

            if (ovayvaStaffAddState) {
                ovayvaStaffAddState.setProperty("/isLoggedIn", bLoggedIn);
                ovayvaStaffAddState.setProperty("/role", role || "");
            }
            ovayvaStaffAddState.refresh()

            return bLoggedIn;

        },









		
            // COMMON SESSION HELPERS
            // Demo session only; replace with server-issued sessions.

            setSession: function (user) {
                 
                sessionStorage.setItem(
                    "VAYVA_STAFF_USER_SESSION",
                    JSON.stringify(user)
                );
                let userdata = user.user;
                 const oGlobalUser = new JSONModel({
       userdata
    });

    this.getOwnerComponent().setModel(oGlobalUser, "globalUser");

            },

            getSession: function () {
                const session = sessionStorage.getItem(
                    "VAYVA_STAFF_USER_SESSION"
                );

                return session ? JSON.parse(session) : null;
            },

            clearSession: function () {
                sessionStorage.removeItem("VAYVA_STAFF_USER_SESSION");
            },

            getGlobalModel: function () {
    return this.getOwnerComponent().getModel("global");
},

setGlobalData: function (sPath, value) {
    this.getGlobalModel().setProperty(sPath, value);
},

getGlobalData: function (sPath) {
    return this.getGlobalModel().getProperty(sPath);
},


            // COMMON UI METHODS

            showSuccess: function (message) {
                MessageToast.show(message);
            },

            showError: function (message) {
                MessageBox.error(message);
            },

            showInfo: function (message) {
                MessageBox.information(message);
            },

            handleError: function (error) {
                this.showError(
                    error && error.message
                        ? error.message
                        : "Something went wrong"
                );
            },

            getInputValue: function (id) {
                return this.byId(id).getValue().trim();
            },

            clearInputs: function (ids) {
                ids.forEach(function (id) {
                    const control = this.byId(id);

                    if (control) {
                        control.setValue("");
                    }
                }.bind(this));
            },

            // NAVIGATION

            navigateTo: function (route, parameters) {
                this.getOwnerComponent()
                    .getRouter()
                    .navTo(route, parameters || {});
            }













	});

});