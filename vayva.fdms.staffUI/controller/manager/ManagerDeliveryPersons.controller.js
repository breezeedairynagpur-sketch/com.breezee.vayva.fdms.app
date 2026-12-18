sap.ui.define([
    "../BaseController",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/core/Fragment",
    'sap/ui/core/BusyIndicator'
], function (
    BaseController,
    JSONModel,
    MessageBox,
    MessageToast,
    Fragment,
    BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.manager.ManagerDeliveryPersons",
        {

            onInit: function () {
                
             let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("ManagerDeliveryPersons").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                this.getView().setModel(
                    new JSONModel({
                        deliveryPersons: [],
                        period: "today",
                        loading: false
                    }),
                    "delivery"
                );

                this._loadDeliveryPersons();
            },

            _getUser: function () {
                return this.getSession()?.user || {};
            },

            _request: async function (url) {
                const response = await fetch(url, {
                    method: "GET",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    credentials: "same-origin"
                });

                const result = await response.json();

                if (!response.ok || !result.success) {
                    throw new Error(
                        result.message || "Request failed"
                    );
                }

                return result;
            },

            _loadDeliveryPersons: async function () {
                BusyIndicator.show()
    const oModel = this.getView().getModel("delivery");
    const oUser = this._getUser();

    if (!oUser.id) {
        MessageBox.error("Manager session not found.");
        return;
    }

    const period = oModel.getProperty("/period");

    oModel.setProperty("/loading", true);

    try {
        const url =
            "/api/manage-order-cash/delivery-persons" +
            "?id=" + encodeURIComponent(oUser.id) +
            "&role=" + encodeURIComponent(oUser.role) +
            "&period=" + encodeURIComponent(period);

        const result = await this._request(url);

        // Correct response mapping
        oModel.setProperty(
            "/deliveryPersons",
            result.data.deliveryPersons || []
        );
        BusyIndicator.hide()
        MessageToast.show("Delivery Person Details loaded Successfully!.")

    } catch (error) {
        BusyIndicator.hide()
        console.error(error);
        MessageBox.error(
            error.message || "Unable to load delivery persons"
        );
    } finally {
        BusyIndicator.hide()
        oModel.setProperty("/loading", false);
    }
},

            onDeliveryPeriodChange: function (oEvent) {
                const key = oEvent.getSource().getSelectedKey();

                this.getView()
                    .getModel("delivery")
                    .setProperty("/period", key);
                    BusyIndicator.show(1)

                this._loadDeliveryPersons();
            },

            onRefreshDeliveryPersons: function () {
                  BusyIndicator.show(1)
                this._loadDeliveryPersons();
            },

           onOpenDeliveryPersonDetail: async function (oEvent) {
            
        BusyIndicator.show()
    const oContext = oEvent.getSource()
        .getBindingContext("delivery");

    if (!oContext) {
        MessageBox.error("Delivery person not found.");
        return;
    }

    const oPerson = oContext.getObject();
    const oUser = this._getUser();

    const period = this.getView()
        .getModel("delivery")
        .getProperty("/period");

    try {
        const url =
            "/api/manage-order-cash/delivery-persons/" +
            encodeURIComponent(oPerson.id) +
            "/details?id=" +
            encodeURIComponent(oUser.id) +
            "&role=" +
            encodeURIComponent(oUser.role) +
            "&period=" +
            encodeURIComponent(period);

        const result = await this._request(url);

        if (!this._oDeliveryDetailDialog) {
            this._oDeliveryDetailDialog = await Fragment.load({
                id: this.getView().getId(),
                name: "vayvaFDMSStaffUI.view.manager.fragment.DeliveryPersonDetail",
                controller: this
            });

            this.getView().addDependent(
                this._oDeliveryDetailDialog
            );
        }

        // API response data
        this._oDeliveryDetailDialog.setModel(
            new JSONModel(result.data),
            "deliveryDetail"
        );

        this._oDeliveryDetailDialog.open();
        
        BusyIndicator.hide()

    } catch (error) {
        
        BusyIndicator.hide()
        console.error(error);

        MessageBox.error(
            error.message || "Unable to load delivery person details"
        );
    }
},

onCloseDeliveryPersonDetail: function () {
    if (this._oDeliveryDetailDialog) {
        this._oDeliveryDetailDialog.close();
    }
},

            onCloseDeliveryPersonDetail: function () {
                if (this._oDeliveryDetailDialog) {
                    this._oDeliveryDetailDialog.close();
                }
            },

            formatDeliveryState: function (status) {
                switch (status) {
                    case "delivered":
                        return "Success";

                    case "failed":
                    case "returned":
                        return "Error";

                    case "accepted":
                        return "Information";

                    case "out_for_delivery":
                        return "Warning";

                    default:
                        return "None";
                }
            },

            formatActiveState: function (status) {
                return status === "active" ? "Success" : "None";
            },

            formatActiveText: function (status) {
                return status === "active" ? "Active" : "Inactive";
            }

        }
    );
});