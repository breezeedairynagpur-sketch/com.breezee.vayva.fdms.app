sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/core/routing/History",
    'sap/ui/core/BusyIndicator'
], function (
    BaseController,
    Controller,
    JSONModel,
    MessageBox,
    MessageToast,
    History,BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.AdminViewDeliveryPersons",
        {

            onInit: function () {

               
           let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("AdminViewDeliveryPersons").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                } 
                
                this.getView().setModel(
                    new JSONModel({
                        items: []
                    }),
                    "deliveryPersons"
                );

                this.loadDeliveryPersons();
            },

            _api: function (path) {
                return "/api/manage-order-cash" + path;
            },

            _request: async function (url, options) {
BusyIndicator.show(1)
                options = options || {};

                const response = await fetch(url, {
                    ...options,
                    headers: {
                        "Content-Type": "application/json",
                        ...(options.headers || {})
                    }
                });

                const result = await response.json();
                BusyIndicator.hide()
                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message || "Request failed"
                    );
                }

                return result;
            },

            loadDeliveryPersons: async function (
                searchValue
            ) {

                try {

                    const result = await this._request(
                        this._api("/admin/delivery-persons")
                    );

                    const data = result.data || result;

                    let items = Array.isArray(data)
                        ? data
                        : data.items || [];

                    items = items.map(function (person) {

                        const fullName = [
                            person.first_name,
                            person.last_name
                        ]
                            .filter(Boolean)
                            .join(" ");

                        const status = person.status || "Unknown";

                        return {
                            ...person,
                            fullName: fullName || "Delivery Person",
                            status: status,
                            statusState:
                                String(status).toLowerCase() === "active"
                                    ? "Success"
                                    : "Warning"
                        };
                    });

                    if (searchValue) {

                        const search = searchValue.toLowerCase();

                        items = items.filter(function (person) {

                            return (
                                String(person.fullName || "")
                                    .toLowerCase()
                                    .includes(search) ||

                                String(person.mobile || "")
                                    .toLowerCase()
                                    .includes(search) ||

                                String(person.id || "")
                                    .includes(search)
                            );
                        });
                    }

                    this.getView()
                        .getModel("deliveryPersons")
                        .setData({
                            items: items
                        });

                } catch (error) {

                    console.error(error);

                    MessageBox.error(
                        error.message ||
                        "Failed to load delivery persons"
                    );
                }
            },

            onSearch: function (event) {

                const value = event.getParameter("newValue");

                this.loadDeliveryPersons(value);
            },

            onRefresh: function () {

                this.loadDeliveryPersons();

                MessageToast.show(
                    "Delivery persons refreshed"
                );
            },

            onViewPerson: function (event) {

                const context =
                    event.getSource().getBindingContext(
                        "deliveryPersons"
                    );

                if (!context) {
                    return;
                }

                const person = context.getObject();

                this.getOwnerComponent()
                    .getRouter()
                    .navTo(
                        "AdminDeliveryPersonDetails",
                        {
                            id: person.id
                        }
                    );
            },

            onNavBack: function () {

                const history = History.getInstance();

                if (history.getPreviousHash() !== undefined) {
                    window.history.go(-1);
                } else {
                    this.getOwnerComponent()
                        .getRouter()
                        .navTo("RouteDashboard", {}, true);
                }
            }

        }
    );
});