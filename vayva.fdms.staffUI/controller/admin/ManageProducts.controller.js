
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/Fragment",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "vayvaFDMSStaffUI/model/formatter",
    'sap/ui/core/BusyIndicator'
], function (BaseController, Controller, JSONModel, Fragment, MessageToast, MessageBox, formatter, BusyIndicator) {
    "use strict";

    return BaseController.extend("vayvaFDMSStaffUI.controller.admin.ManageProducts", {
        formatter: formatter,
        API_URL: "/api/products",

        onInit: function () {

            let bLoggedIn = this.setUpdateLoginUIFlag();
            if (!bLoggedIn) {
                this.getOwnerComponent().getRouter().navTo("home");
            }
            var oRouter = this.getOwnerComponent().getRouter();
            oRouter.getRoute("ManageProducts").attachPatternMatched(this._onRouteMatched, this);
        },
        _onRouteMatched: function () {
            let bLoggedIn = this.setUpdateLoginUIFlag();
            if (!bLoggedIn) {
                this.getOwnerComponent().getRouter().navTo("home");
            }
            this._page = 1;
            this._limit = 50;
            this._dialog = null;
            this._fragmentCache = {};
            this._selectedProductId = null;
            this._selectedImages = [];

            var productsModel = new JSONModel({
                items: [],
                page: 1,
                total: 0,
                totalPages: 0,
                statusFilter: "",
                paginationText: "",
                hasPrevious: false,
                hasNext: false,
                loading: false,
                dialogTitle: "",
                selectedImagesText: "No images selected",
                deleteProductName: ""
            });

            productsModel.setSizeLimit(500);
            this.getView().setModel(productsModel, "products");

            var formModel = new JSONModel({});
            formModel.setDefaultBindingMode(
                sap.ui.model.BindingMode.TwoWay
            );

            this.getView().setModel(formModel, "form");

            this.getView().setModel(new JSONModel({}), "detail");

            this._loadProducts();
        },

        // =====================================================
        // API HELPERS
        // =====================================================

        _getToken: function () {
            return localStorage.getItem("token") ||
                localStorage.getItem("accessToken") ||
                localStorage.getItem("jwt") || "";
        },

        _getHeaders: function () {
            var token = this._getToken();

            return token ? {
                Authorization: "Bearer " + token
            } : {};
        },

        _apiRequest: async function (url, options) {
            BusyIndicator.show()
            options = options || {};

            var headers = Object.assign(
                {},
                this._getHeaders(),
                options.headers || {}
            );

            var response = await fetch(url, Object.assign({}, options, {
                headers: headers
            }));

            var result = {};

            try {
                result = await response.json();
                BusyIndicator.hide()
            } catch (e) {
                BusyIndicator.hide()
                result = {};
            }

            if (!response.ok) {
                BusyIndicator.hide()
                throw new Error(
                    result.message ||
                    result.error ||
                    "API request failed (" + response.status + ")"
                );
            }
            BusyIndicator.hide()
            return result;
        },

        _imageUrl: function (path) {
            if (!path) {
                return "";
            }

            if (/^https?:\/\//i.test(path)) {
                return path;
            }

            return "" +
                String(path).replace(/^\/+/, "");
        },

        _normalizeProduct: function (product) {
            if (!product) {
                return product;
            }

            product.is_featured = Boolean(
                Number(product.is_featured)
            );

            product.is_offer = Boolean(
                Number(product.is_offer)
            );

            product.tax_inclusive = Boolean(
                Number(product.tax_inclusive)
            );

            if (product.primary_image) {
                product.primary_image = this._imageUrl(
                    product.primary_image
                );
            }

            if (product.images) {
                product.images.forEach(function (image) {
                    image.image_path = this._imageUrl(
                        image.image_path
                    );
                    image.is_primary = Boolean(
                        Number(image.is_primary)
                    );
                }.bind(this));
            }

            if (typeof product.specifications === "object" &&
                product.specifications !== null) {
                product.specifications = JSON.stringify(
                    product.specifications,
                    null,
                    2
                );
            }

            return product;
        },

        // =====================================================
        // LOAD PRODUCTS
        // =====================================================

        _loadProducts: async function () {
            var model = this.getView().getModel("products");
                model.setProperty("/items", []);

            var searchField = this.byId("productsSearch");
            var search = searchField ? searchField.getValue() : "";

            var status = model.getProperty("/statusFilter") || "";

            model.setProperty("/loading", true);

            try {
                var params = new URLSearchParams();

                params.set("page", String(this._page));
                params.set("limit", String(this._limit));

                if (search.trim()) {
                    params.set("search", search.trim());
                }

                if (status) {
                    params.set("status", status);
                }
                BusyIndicator.show()
                var result = await this._apiRequest(
                    this.API_URL + "?" + params.toString()
                );
                BusyIndicator.hide()

                var items = result.data || [];

                items.forEach(function (product) {
                    this._normalizeProduct(product);
                }.bind(this));

                model.setProperty("/items", items);

                var pagination = result.pagination || {};

                var currentPage = Number(
                    pagination.page || this._page
                );

                var totalPages = Number(
                    pagination.totalPages || 0
                );

                var total = Number(
                    pagination.total || 0
                );

                this._page = currentPage;

                model.setProperty("/page", currentPage);
                model.setProperty("/total", total);
                model.setProperty("/totalPages", totalPages);

                model.setProperty(
                    "/paginationText",
                    "Page " + currentPage +
                    " of " + (totalPages || 1) +
                    " | Total: " + total
                );

                model.setProperty(
                    "/hasPrevious",
                    currentPage > 1
                );

                model.setProperty(
                    "/hasNext",
                    currentPage < totalPages
                );

            } catch (error) {
                MessageBox.error(
                    "Unable to load products: " + error.message
                );
            } finally {
                model.setProperty("/loading", false);
            }
        },

        onSearch: function () {
            this._page = 1;
            this._loadProducts();
        },

        onStatusFilterChange: function (event) {
            var selectedItem = event.getParameter("selectedItem");

            this.getView().getModel("products").setProperty(
                "/statusFilter",
                selectedItem ? selectedItem.getKey() : ""
            );

            this._page = 1;
            this._loadProducts();
        },

        onRefresh: function () {
            this._loadProducts();
        },

        onPreviousPage: function () {
            if (this._page > 1) {
                this._page--;
                this._loadProducts();
            }
        },

        onNextPage: function () {
            var totalPages = this.getView()
                .getModel("products")
                .getProperty("/totalPages");

            if (this._page < totalPages) {
                this._page++;
                this._loadProducts();
            }
        },

        statusState: function (status) {
            switch (String(status || "").toLowerCase()) {
                case "active":
                    return "Success";
                case "inactive":
                    return "Error";
                case "draft":
                    return "Warning";
                default:
                    return "None";
            }
        },

        // =====================================================
        // FRAGMENTS
        // =====================================================

        _openFragment: async function (fragmentName) {
            if (!this._fragmentCache) {
                this._fragmentCache = {};
            }

            if (!this._fragmentCache[fragmentName]) {
                var dialog = await Fragment.load({
                    id: this.getView().getId(),
                    name: "vayvaFDMSStaffUI.view.admin.fragment." + fragmentName,
                    controller: this
                });

                this.getView().addDependent(dialog);

                this._fragmentCache[fragmentName] = dialog;
            }

            this._dialog = this._fragmentCache[fragmentName];

            return this._dialog;
        },

        onCloseDialog: function () {
            if (this._dialog) {
                this._dialog.close();
            }
        },

        // =====================================================
        // CREATE
        // =====================================================

        onCreateProduct: async function () {
         

this.getView()
    .getModel("products")
    .setProperty("/existingImages", []);

            this._selectedProductId = null;
            this._selectedImages = [];

            var defaultData = {
                category_name: "",
                category_slug: "",
                category_code: "",
                product_name: "",
                product_code: "",
                slug: "",
                sku: "",
                brand: "",
                manufacturer: "",
                model_number: "",
                hsn_code: "",
                lab_code: "",
                unit: "piece",
                description: "",
                short_description: "",
                mrp: 0,
                selling_price: 0,
                discount_type: "none",
                discount_value: 0,
                tax_percentage: 0,
                tax_inclusive: true,
                weight: "",
                weight_unit: "",
                specifications: "",
                meta_title: "",
                meta_description: "",
                is_featured: false,
                is_offer: false,
                status: "active"
            };

            this.getView().getModel("form").setData(defaultData);

            var model = this.getView().getModel("products");

            model.setProperty("/dialogTitle", "Create Product");
            model.setProperty(
                "/selectedImagesText",
                "No images selected"
            );

            var dialog = await this._openFragment("ProductForm");

            dialog.open();
        },

        // =====================================================
        // EDIT
        // =====================================================

      onEditProduct: async function (event) {
    var context = event.getSource()
        .getBindingContext("products");

    var row = context.getObject();

    this._selectedProductId = row.id;
    this._selectedImages = [];

    try {
        BusyIndicator.show();

        var result = await this._apiRequest(
            this.API_URL + "/" + row.id
        );

        var product = result.data;

        if (!product) {
            throw new Error("Product not found");
        }

        this._normalizeProduct(product);

        // Existing product images
        var existingImages = Array.isArray(product.images)
            ? product.images
            : [];

        // Form data
        this.getView()
            .getModel("form")
            .setData(product);

        // Dialog model
        var model = this.getView().getModel("products");

        model.setProperty(
            "/existingImages",
            existingImages
        );

        model.setProperty(
            "/dialogTitle",
            "Edit Product"
        );

        model.setProperty(
            "/selectedImagesText",
            "No new images selected"
        );

        var dialog = await this._openFragment("ProductForm");

        BusyIndicator.hide();
        dialog.open();

    } catch (error) {
        BusyIndicator.hide();

        MessageBox.error(
            "Unable to load product: " + error.message
        );
    }
},
// =====================================================
// REMOVE EXISTING PRODUCT IMAGE
// =====================================================

onRemoveProductImage: function (event) {

    var context = event.getSource()
        .getBindingContext("products");

    var image = context.getObject();

    var productId = this._selectedProductId;

    MessageBox.confirm(
        "Are you sure you want to remove this product image?",
        {
            title: "Remove Product Image",

            actions: [
                MessageBox.Action.DELETE,
                MessageBox.Action.CANCEL
            ],

            emphasizedAction: MessageBox.Action.DELETE,

            onClose: async function (action) {

                if (action !== MessageBox.Action.DELETE) {
                    return;
                }

                try {
                    BusyIndicator.show();

                    await this._apiRequest(
                        this.API_URL + "/" +
                        productId +
                        "/images/" +
                        image.id,
                        {
                            method: "DELETE"
                        }
                    );

                    // Reload product images
                    var result = await this._apiRequest(
                        this.API_URL + "/" + productId
                    );

                    var images = result.data.images || [];

                    // Ensure a primary image exists
                    if (
                        images.length &&
                        !images.some(function (item) {
                            return Number(item.is_primary) === 1;
                        })
                    ) {
                        await this._apiRequest(
                            this.API_URL + "/" +
                            productId +
                            "/images/" +
                            images[0].id +
                            "/primary",
                            {
                                method: "PATCH"
                            }
                        );

                        images[0].is_primary = 1;
                    }

                    this.getView()
                        .getModel("products")
                        .setProperty("/existingImages", images);

                    MessageToast.show(
                        "Product image removed successfully"
                    );

                } catch (error) {

                    MessageBox.error(
                        "Unable to remove image: " + error.message
                    );

                } finally {
                    BusyIndicator.hide();
                }

            }.bind(this)
        }
    );
},
// =====================================================
// SET PRIMARY PRODUCT IMAGE
// =====================================================

onSetPrimaryProductImage: async function (event) {

    var image = event.getSource()
        .getBindingContext("products")
        .getObject();

    try {

        BusyIndicator.show();

        await this._apiRequest(
            this.API_URL + "/" +
            this._selectedProductId +
            "/images/" +
            image.id +
            "/primary",
            {
                method: "PATCH"
            }
        );

        var result = await this._apiRequest(
            this.API_URL + "/" + this._selectedProductId
        );

        this.getView()
            .getModel("products")
            .setProperty(
                "/existingImages",
                result.data.images || []
            );

        MessageToast.show(
            "Primary image updated successfully"
        );

    } catch (error) {

        MessageBox.error(
            "Unable to update primary image: " + error.message
        );

    } finally {
        BusyIndicator.hide();
    }
},

        // =====================================================
        // IMAGE SELECTION
        // =====================================================

        onImageSelection: function (event) {
            var files = event.getParameter("files");

            this._selectedImages = files ?
                Array.from(files) : [];

            this.getView().getModel("products").setProperty(
                "/selectedImagesText",
                this._selectedImages.length +
                " image(s) selected"
            );
        },

        // =====================================================
        // SAVE PRODUCT
        // =====================================================

        onSaveProduct: async function () {
            var formData = this.getView()
                .getModel("form")
                .getData();

            var requiredFields = [
                "category_name",
                "category_slug",
                "category_code",
                "product_code",
                "product_name",
                "slug"
            ];

            var missing = requiredFields.filter(function (field) {
                return formData[field] === null ||
                    formData[field] === undefined ||
                    String(formData[field]).trim() === "";
            });

            if (missing.length) {
                MessageBox.warning(
                    "Please fill required fields: " +
                    missing.join(", ")
                );
                return;
            }

            if (Number(formData.selling_price) < 0 ||
                Number(formData.mrp) < 0) {
                MessageBox.warning("Prices cannot be negative.");
                return;
            }

            if (formData.specifications) {
                try {
                    JSON.parse(formData.specifications);
                } catch (e) {
                    MessageBox.error(
                        "Specifications must be valid JSON."
                    );
                    return;
                }
            }

            var data = new FormData();

            Object.keys(formData).forEach(function (key) {
                var value = formData[key];

                if (value === null || value === undefined) {
                    value = "";
                }

                if (typeof value === "boolean") {
                    value = value ? "1" : "0";
                } else if (typeof value === "object") {
                    value = JSON.stringify(value);
                }

                data.append(key, String(value));
            });

            this._selectedImages.forEach(function (file) {
                data.append("images", file);
            });

            try {
                var isEdit = !!this._selectedProductId;

                await this._apiRequest(
                    isEdit ?
                        this.API_URL + "/" +
                        this._selectedProductId :
                        this.API_URL,
                    {
                        method: isEdit ? "PUT" : "POST",
                        body: data
                    }
                );

                MessageToast.show(
                    isEdit ?
                        "Product updated successfully" :
                        "Product created successfully"
                );

                this.onCloseDialog();
                this._selectedImages = [];
                this._loadProducts();

            } catch (error) {
                MessageBox.error(
                    "Save failed: " + error.message
                );
            }
        },

        // =====================================================
        // VIEW PRODUCT
        // =====================================================

        onViewProduct: async function (event) {
            var row = event.getSource()
                .getBindingContext("products")
                .getObject();

            try {
                var result = await this._apiRequest(
                    this.API_URL + "/" + row.id
                );

                var product = result.data;

                if (!product) {
                    throw new Error("Product not found");
                }

                this._normalizeProduct(product);

                this._selectedProductId = product.id;

                this.getView().getModel("detail").setData(product);

                var dialog = await this._openFragment("ProductView");

                dialog.open();

            } catch (error) {
                MessageBox.error(
                    "Unable to view product: " + error.message
                );
            }
        },

        // =====================================================
        // DELETE PRODUCT
        // =====================================================

        onDeleteProduct: async function (event) {
            var row = event.getSource()
                .getBindingContext("products")
                .getObject();

            this._selectedProductId = row.id;

            this.getView().getModel("products").setProperty(
                "/deleteProductName",
                row.product_name
            );

            var dialog = await this._openFragment("ProductDelete");

            dialog.open();
        },

        onConfirmDelete: async function () {
            try {
                await this._apiRequest(
                    this.API_URL + "/" +
                    this._selectedProductId,
                    {
                        method: "DELETE"
                    }
                );

                MessageToast.show(
                    "Product deleted successfully"
                );

                this.onCloseDialog();

                if (this._page > 1 &&
                    this.getView().getModel("products")
                        .getProperty("/items").length === 1) {
                    this._page--;
                }

                this._loadProducts();

            } catch (error) {
                MessageBox.error(
                    "Delete failed: " + error.message
                );
            }
        },

        // =====================================================
        // IMAGE MANAGEMENT
        // =====================================================

        onSetPrimaryImage: async function (event) {
            var image = event.getSource()
                .getBindingContext("detail")
                .getObject();

            var productId = this._selectedProductId;

            try {
                await this._apiRequest(
                    this.API_URL + "/" + productId +
                    "/images/" + image.id + "/primary",
                    {
                        method: "PATCH"
                    }
                );

                MessageToast.show(
                    "Primary image updated"
                );

                await this._reloadProductDetail(productId);

            } catch (error) {
                MessageBox.error(error.message);
            }
        },

        onDeleteImage: function (event) {
            var image = event.getSource()
                .getBindingContext("detail")
                .getObject();

            var productId = this._selectedProductId;

            MessageBox.confirm(
                "Delete this product image?",
                {
                    title: "Delete Image",
                    onClose: async function (action) {
                        if (action !== MessageBox.Action.OK) {
                            return;
                        }

                        try {
                            await this._apiRequest(
                                this.API_URL + "/" +
                                productId + "/images/" +
                                image.id,
                                {
                                    method: "DELETE"
                                }
                            );

                            MessageToast.show(
                                "Image deleted"
                            );

                            await this._reloadProductDetail(
                                productId
                            );

                        } catch (error) {
                            MessageBox.error(error.message);
                        }
                    }.bind(this)
                }
            );
        },

        _reloadProductDetail: async function (productId) {
            var result = await this._apiRequest(
                this.API_URL + "/" + productId
            );

            var product = result.data;

            this._normalizeProduct(product);

            this.getView().getModel("detail").setData(product);

            this._loadProducts();
        }

    });
});
