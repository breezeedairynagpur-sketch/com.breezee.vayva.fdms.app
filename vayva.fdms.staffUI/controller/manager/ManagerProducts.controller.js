
sap.ui.define([
    "../BaseController",
    "sap/ui/core/Fragment",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    'sap/ui/core/BusyIndicator'
], function (
    BaseController,
    Fragment,
    JSONModel,
    MessageToast,
    MessageBox,
    BusyIndicator
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.manager.ManagerProducts",
        {

            onInit: function () {
                this.getView().setModel(
                    new JSONModel({
                        items: [],
                        total: 0
                    }),
                    "products"
                );

                this.getView().setModel(
                    new JSONModel({}),
                    "productDetail"
                );

                this.fnGetProductsList();
              let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("managerProducts").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }


                 this.getView().setModel(
                    new JSONModel({
                        items: [],
                        total: 0
                    }),
                    "products"
                );

                this.getView().setModel(
                    new JSONModel({}),
                    "productDetail"
                );

                this.fnGetProductsList();
            },

            // =====================================
            // GET PRODUCTS
            // =====================================

            fnGetProductsList: async function (searchValue) {
                BusyIndicator.show(1)
                const oView = this.getView();

                try {
                    oView.setBusy(true);

                    const sSearch = String(searchValue || "").trim();

                    const sUrl =
                        "/api/products?limit=100&page=1&search=" +
                        encodeURIComponent(sSearch);

                    const response = await fetch(sUrl, {
                        method: "GET",
                        credentials: "same-origin"
                    });

                    if (!response.ok) {
                        throw new Error("Failed to load products");
                    }

                    const oResult = await response.json();

                    const aProducts = oResult.data || [];

                    oView.getModel("products").setData({
                        items: aProducts,
                        total: oResult.pagination?.total || aProducts.length
                    });
                    BusyIndicator.hide()

                } catch (error) {
                    console.error("Products loading error:", error);
                     BusyIndicator.hide()
                    MessageBox.error(
                        "Unable to load products. Please try again."
                    );

                } finally {
                    oView.setBusy(false);
                     BusyIndicator.hide()
                }
            },

            // =====================================
            // SEARCH PRODUCTS
            // =====================================

            onSearchProducts: function (oEvent) {
                const sValue = oEvent.getParameter("newValue");

                this.fnGetProductsList(sValue);
            },

            // =====================================
            // VIEW PRODUCT DETAILS
            // =====================================

            onViewProduct: async function (oEvent) {
                 BusyIndicator.show()
                const oContext = oEvent.getSource()
                    .getBindingContext("products");

                if (!oContext) {
                    return;
                }

                const oProduct = oContext.getObject();

                const oView = this.getView();

                try {
                    oView.setBusy(true);

                    const response = await fetch(
                        "/api/products/" + encodeURIComponent(oProduct.id),
                        {
                            method: "GET",
                            credentials: "same-origin"
                        }
                    );

                    if (!response.ok) {
                        throw new Error("Failed to load product details");
                    }

                    const oResult = await response.json();

                    if (!oResult.success || !oResult.data) {
                        throw new Error("Product details not found");
                    }

                    const oDetail = oResult.data;

                    // Convert specifications object to readable JSON
                    if (
                        oDetail.specifications &&
                        typeof oDetail.specifications === "object"
                    ) {
                        oDetail.specifications = JSON.stringify(
                            oDetail.specifications,
                            null,
                            2
                        );
                    }

                    oView.getModel("productDetail").setData(oDetail);

                    if (!this._oProductDetailsDialog) {
                        this._oProductDetailsDialog = await Fragment.load({
                            id: oView.getId(),
                            name: "vayvaFDMSStaffUI.view.manager.fragment.ProductDetails",
                            controller: this
                        });

                        oView.addDependent(
                            this._oProductDetailsDialog
                        );
                    }

                    this._oProductDetailsDialog.open();
                     BusyIndicator.hide()

                } catch (error) {
                     BusyIndicator.hide()
                    console.error("Product details error:", error);

                    MessageBox.error(
                        "Unable to load product details."
                    );

                } finally {
                     BusyIndicator.hide()
                    oView.setBusy(false);
                }
            },

            // =====================================
            // CLOSE DETAILS
            // =====================================

            onCloseProductDetails: function () {
                if (this._oProductDetailsDialog) {
                    this._oProductDetailsDialog.close();
                }
            },

            // =====================================
            // ACTIVE / INACTIVE PRODUCT
            // =====================================

            onProductStatusChange: async function (oEvent) {
                 BusyIndicator.show()
                const oSwitch = oEvent.getSource();

                const oContext = oSwitch.getBindingContext("products");

                if (!oContext) {
                    return;
                }

                const oProduct = oContext.getObject();

                const sNewStatus = oEvent.getParameter("state")
                    ? "active"
                    : "inactive";

                const sOldStatus = oProduct.status;

                if (sNewStatus === sOldStatus) {
                    return;
                }

                oSwitch.setEnabled(false);

                try {
                    const response = await fetch(
                        "/api/products/" +
                        encodeURIComponent(oProduct.id) +
                        "/status",
                        {
                            method: "PATCH",
                            credentials: "same-origin",
                            headers: {
                                "Content-Type": "application/json"
                            },
                            body: JSON.stringify({
                                status: sNewStatus
                            })
                        }
                    );

                    const oResult = await response.json();

                    if (!response.ok || !oResult.success) {
                        throw new Error(
                            oResult.message || "Status update failed"
                        );
                    }

                    // Update local table model
                    oContext.getModel().setProperty(
                        oContext.getPath() + "/status",
                        sNewStatus
                    );

                    MessageToast.show(
                        "Product " +
                        (sNewStatus === "active"
                            ? "activated"
                            : "deactivated") +
                        " successfully"
                    );
                     BusyIndicator.hide()

                } catch (error) {
                     BusyIndicator.hide()
                    console.error("Status update error:", error);

                    // Restore previous status
                    oContext.getModel().setProperty(
                        oContext.getPath() + "/status",
                        sOldStatus
                    );

                    MessageBox.error(
                        error.message || "Unable to update product status"
                    );

                } finally {
                     BusyIndicator.hide()
                    oSwitch.setEnabled(true);
                }
            },

            // =====================================
            // NAVIGATION
            // =====================================

            onNavBack: function () {
                const oHistory = sap.ui.core.routing.History.getInstance();

                const sPreviousHash = oHistory.getPreviousHash();

                if (sPreviousHash !== undefined) {
                    window.history.go(-1);
                } else {
                    this.getOwnerComponent()
                        .getRouter()
                        .navTo("RouteManagerOrders", {}, true);
                }
            },

            onExit: function () {
                if (this._oProductDetailsDialog) {
                    this._oProductDetailsDialog.destroy();
                    this._oProductDetailsDialog = null;
                }
            }

        }
    );
});
