sap.ui.define([
	"sap/ui/core/UIComponent",
	"./model/models",
	"sap/ui/core/routing/History",
	"sap/ui/Device",
	"sap/ui/model/resource/ResourceModel",
    "sap/ui/model/json/JSONModel"
], function(UIComponent, models, History, Device,ResourceModel,JSONModel) {
	"use strict";

	return UIComponent.extend("vayvaFDMSCustomerUI.Component", {
		metadata: {
			manifest: "json",
			interfaces: ["sap.ui.core.IAsyncContentCreation"]
		},

		init: function () {
			// call the init function of the parent
			UIComponent.prototype.init.apply(this, arguments);

			// set the device model
			this.setModel(models.createDeviceModel(), "device");

			 this.setModel(new JSONModel({
                loggedIn: false,
                user: null,
                cart: []
            }), "app");

            // Global App Model
            const oGlobalModel = new JSONModel({
                verifyPinCode: false,
                verifedPinCode:"",
                userSession: null
            });

            this.setModel(oGlobalModel, "global");
			var oAppState = new sap.ui.model.json.JSONModel({
				isLoggedIn: false
			});

			this.setModel(oAppState, "appState");

			 const globalHomeData = new sap.ui.model.json.JSONModel({
        stores: [],
        pincodes: [],
        settings: [],
        products: []
    });

    this.setModel(globalHomeData, "globalHomeData");


			// create the views based on the url/hash
			this.getRouter().initialize();
		},

		myNavBack: function () {
			var oHistory = History.getInstance();
			var oPrevHash = oHistory.getPreviousHash();
			if (oPrevHash !== undefined) {
				window.history.go(-1);
			} else {
				this.getRouter().navTo("masterSettings", {}, true);
			}
		},

		getContentDensityClass: function () {
			if (!this._sContentDensityClass) {
				if (!Device.support.touch){
					this._sContentDensityClass = "sapUiSizeCompact";
				} else {
					this._sContentDensityClass = "sapUiSizeCozy";
				}
			}
			return this._sContentDensityClass;
		}
	});
});