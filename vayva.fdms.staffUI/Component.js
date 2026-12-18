sap.ui.define([
	"sap/ui/core/UIComponent",
	"./model/models",
	"sap/ui/core/routing/History",
	"sap/ui/Device",
	"sap/ui/model/resource/ResourceModel",
    "sap/ui/model/json/JSONModel"
], function(UIComponent, models, History, Device,ResourceModel,JSONModel) {
	"use strict";

	return UIComponent.extend("vayvaFDMSStaffUI.Component", {
		metadata: {
			manifest: "json",
			interfaces: ["sap.ui.core.IAsyncContentCreation"]
		},

		init: function () {
			// call the init function of the parent
			UIComponent.prototype.init.apply(this, arguments);
 
             
			var ovayvaStaffAddState = new sap.ui.model.json.JSONModel({
				isLoggedIn: false,
				role: ""
			});

			this.setModel(ovayvaStaffAddState, "vayvaStaffAddState");


			// create the views based on the url/hash
			this.getRouter().initialize();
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