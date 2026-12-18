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
	"sap/ui/core/EventBus","sap/ui/model/json/JSONModel"
], function(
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
	mobileLibrary,EventBus,JSONModel
) {
	"use strict";

	// shortcut for sap.m.PlacementType
	var PlacementType = mobileLibrary.PlacementType;

	// shortcut for sap.m.VerticalPlacementType
	var VerticalPlacementType = mobileLibrary.VerticalPlacementType;

	// shortcut for sap.m.ButtonType
	var ButtonType = mobileLibrary.ButtonType;

	return BaseController.extend("vayvaFDMSCustomerUI.controller.App", {

		_bExpanded: true,

		onInit: function() {
			this.getView().addStyleClass(this.getOwnerComponent().getContentDensityClass());
			// GLOBAL LOADING MODEL
    var oLoadingModel = this.getOwnerComponent().getModel("loading");

    if (!oLoadingModel) {
        oLoadingModel = new JSONModel({
            visible: false,
            text: "Loading, please wait..."
        });

        this.getOwnerComponent().setModel(oLoadingModel, "loading");
    }
  
			Device.media.attachHandler(this._handleWindowResize, this);
			this.getRouter().attachRouteMatched(this.onRouteChange.bind(this));

		 

		},
		
		_handleWindowResize: function (oDevice) {
			if ((oDevice.name === "Tablet" && this._bExpanded) || oDevice.name === "Desktop") {
				// this.onSideNavButtonPress();
				// set the _bExpanded to false on tablet devices
				// extending and collapsing of side navigation should be done when resizing from
				// desktop to tablet screen sizes)
				this._bExpanded = (oDevice.name === "Desktop");
			}
		},

		onExit: function() {
			Device.media.detachHandler(this._handleWindowResize, this);
		},

		onRouteChange: function (oEvent) {
			// this.getModel('side').setProperty('/selectedKey', oEvent.getParameter('name'));

			if (Device.system.phone) {
				// this.onSideNavButtonPress();
			}
		},
	 



		onCustomerHome: function () {
			this.getRouter().navTo("home", {}, true);	
		},
		onCustomerOrders: function () {
			this.getOwnerComponent().getRouter().navTo("customerOrders");
		},
		onLogin: async function () {
			const oSession = this.getSession();
			if (!oSession) {
				this.getOwnerComponent().getRouter().navTo("login");
				return
			}
		},
		onOpenCustomerProfile: function (oEvent) {

    var oEventBus = sap.ui.getCore().getEventBus();

    oEventBus.publish(
        "CustomerChannel",
        "OpenCustomerProfile",
        {
            source: oEvent.getSource()
        }
    );

},

	 	onOpenCart: function (oEvent) {

    var oEventBus = sap.ui.getCore().getEventBus();

    oEventBus.publish(
        "CustomerChannel",
        "onOpenCart",
        {
            source: oEvent.getSource()
        }
    );

}
	 

		


	});
});