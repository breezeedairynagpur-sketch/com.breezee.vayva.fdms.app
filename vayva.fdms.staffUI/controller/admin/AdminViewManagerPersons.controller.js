sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageBox",
    "sap/m/MessageToast",
    "sap/ui/core/routing/History"
], function (
    BaseController,
    Controller,
    JSONModel,
    MessageBox,
    MessageToast,
    History
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.AdminViewManagerPersons",
        {

            onInit: function () {

                this.getView().setModel(
                    new JSONModel({
                        items: []
                    }),
                    "managerPersons"
                );

                this.loadManagers();
            let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("AdminViewManagerPersons").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
            },

            _api: function (path) {
                return "/api/manage-order-cash" + path;
            },

            _request: async function (url, options) {

                options = options || {};

                const response = await fetch(url, {
                    ...options,
                    headers: {
                        "Content-Type": "application/json",
                        ...(options.headers || {})
                    }
                });

                const result = await response.json();

                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message || "Request failed"
                    );
                }

                return result;
            },

            loadManagers: async function (searchValue) {

                try {

                    const result = await this._request(
                        this._api("/admin/manager-persons")
                    );

                    const data = result.data || result;

                    let items = Array.isArray(data)
                        ? data
                        : data.items || [];

                    items = items.map(function (manager) {

                        const status =
                            manager.status || "Unknown";

                        return {
                            ...manager,
                            fullName:
                                manager.full_name ||
                                "Manager",
                            status: status,
                            statusState:
                                String(status).toLowerCase() === "active"
                                    ? "Success"
                                    : "Warning"
                        };
                    });

                    if (searchValue) {

                        const search =
                            searchValue.toLowerCase();

                        items = items.filter(function (manager) {

                            return (
                                String(manager.fullName || "")
                                    .toLowerCase()
                                    .includes(search) ||

                                String(manager.mobile || "")
                                    .toLowerCase()
                                    .includes(search) ||

                                String(manager.id || "")
                                    .includes(search)
                            );
                        });
                    }

                    this.getView()
                        .getModel("managerPersons")
                        .setData({
                            items: items
                        });

                } catch (error) {

                    console.error(error);

                    MessageBox.error(
                        error.message ||
                        "Failed to load managers"
                    );
                }
            },

            onSearch: function (event) {

                this.loadManagers(
                    event.getParameter("newValue")
                );
            },

            onRefresh: function () {

                this.loadManagers();

                MessageToast.show(
                    "Managers refreshed"
                );
            },

            onViewManager: function (event) {

                const context =
                    event.getSource().getBindingContext(
                        "managerPersons"
                    );

                if (!context) {
                    return;
                }

                const manager = context.getObject();

                this.getOwnerComponent()
                    .getRouter()
                    .navTo(
                        "AdminManagerPersonDetails",
                        {
                            id: manager.id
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