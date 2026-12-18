
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/Fragment",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "./formatter/formatter", 
    'sap/ui/core/BusyIndicator'
], function (BaseController, Controller, JSONModel, Fragment, MessageToast, MessageBox,formatter,BusyIndicator) {
    "use strict";

    return BaseController.extend("vayvaFDMSStaffUI.controller.admin.ManageCustomers", {
        formatter:formatter,
        API_URL: "/api/admin-customers",

        onInit: function () {
            
        let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();		
                oRouter.getRoute("manageCustomers").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched:function(){
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                this._page = 1;
            this._limit = 20;
            this._search = "";
            this._filterStatus = "";
            this._fragmentCache = {};

            this.getView().setModel(new JSONModel({
                items: [],
                page: 1,
                total: 0,
                hasPrevious: false,
                hasNext: false,
                paginationText: "",
                filterStatus: ""
            }), "customers");

            this.getView().setModel(new JSONModel([]), "addresses");
            this.getView().setModel(new JSONModel({}), "customerDetail");
            this.getView().setModel(new JSONModel({}), "addressForm");

            this._loadCustomers();
            },

        _request: async function (url, options) {
            options = options || {};

            var headers = Object.assign({}, options.headers || {});
            if (!(options.body instanceof FormData)) {
                headers["Content-Type"] = "application/json";
            }

            var token =
                localStorage.getItem("token") ||
                localStorage.getItem("accessToken") ||
                localStorage.getItem("jwt");

            if (token) {
                headers.Authorization = "Bearer " + token;
            }

            var response = await fetch(url, Object.assign({}, options, {
                headers: headers,
                credentials: "same-origin"
            }));

            var result = await response.json().catch(function () {
                return {};
            });

            if (!response.ok) {
                throw new Error(result.message || "Request failed");
            }

            return result;
        },

        _openFragment: async function (name) {
            if (!this._fragmentCache[name]) {
                this._fragmentCache[name] = await Fragment.load({
                    name: "vayvaFDMSStaffUI.view.admin.fragment.Customer" + name,
                    controller: this
                });

                this.getView().addDependent(this._fragmentCache[name]);
            }

            return this._fragmentCache[name];
        },

        onCloseDialog: function () {
            var source = this.getView();

            Object.keys(this._fragmentCache).forEach(function (key) {
                this._fragmentCache[key].close();
            }.bind(this));
        },

        _loadCustomers: async function () {
            BusyIndicator.show(1)
            try {
                var query = new URLSearchParams({
                    search: this._search,
                    status: this._filterStatus,
                    page: this._page,
                    limit: this._limit
                });

                var result = await this._request(
                    this.API_URL + "?" + query.toString()
                );

                var data = result.data || [];
                data.forEach(function (item) {
                    item.statusState =
                        item.status === "active" ? "Success" :
                        item.status === "blocked" ? "Error" : "Warning";
                });

                var pagination = result.pagination || {};
                var total = Number(pagination.total || 0);
                var totalPages = Math.max(1, Math.ceil(total / this._limit));

                this.getView().getModel("customers").setData({
                    items: data,
                    page: this._page,
                    total: total,
                    filterStatus: this._filterStatus,
                    hasPrevious: this._page > 1,
                    hasNext: this._page < totalPages,
                    paginationText: "Page " + this._page + " of " +
                        totalPages + " | Total customers: " + total
                });
                BusyIndicator.hide()

            } catch (error) {
                 BusyIndicator.hide()
                MessageBox.error("Unable to load customers: " + error.message);
            }
        },

        onRefresh: function () {
            this._loadCustomers();
        },

        onSearch: function (event) {
            this._search = event.getParameter("query") ||
                event.getParameter("newValue") || "";
            this._page = 1;
            this._loadCustomers();
        },

        onFilterChange: function (event) {
            this._filterStatus = event.getParameter("selectedItem").getKey();
            this._page = 1;
            this._loadCustomers();
        },

        onPreviousPage: function () {
            if (this._page > 1) {
                this._page--;
                this._loadCustomers();
            }
        },

        onNextPage: function () {
            this._page++;
            this._loadCustomers();
        },

        _getSelectedCustomer: function (event) {
            return event.getSource()
                .getBindingContext("customers")
                .getObject();
        },

        onViewCustomer: async function (event) {
            try {
                var customer = this._getSelectedCustomer(event);
                 BusyIndicator.show()
                var result = await this._request(
                    this.API_URL + "/" + customer.id
                );

                const oData = result.data;

// Convert customer verification flags
oData.email_verified = Boolean(Number(oData.email_verified));
oData.mobile_verified = Boolean(Number(oData.mobile_verified));

// Convert address flags
oData.addresses.forEach(function (address) {
    address.is_default = Boolean(Number(address.is_default));
    address.is_verified = Boolean(Number(address.is_verified));
});

// Set model
this.getView().setModel(
    new sap.ui.model.json.JSONModel(oData),
    "customerDetail"
);

 

                var dialog = await this._openFragment("View");
                dialog.open();
                 BusyIndicator.hide()

            } catch (error) {
                 BusyIndicator.hide()
                MessageBox.error("Unable to view customer: " + error.message);
            }
        },

       

        
onChangeStatus: function (oEvent) {
    const oButton = oEvent.getSource();
    const oContext = oButton.getBindingContext("customers");
    const oData = oContext.getObject();

    if (!this._statusPopover) {
        this._statusPopover = new sap.m.Popover({
            title: "Change Customer Status",
            placement: sap.m.PlacementType.Bottom,
            contentWidth: "300px",

            content: [
                new sap.m.VBox({
                    width: "100%",
                    items: [
                        

                        new sap.m.Label({
                            text: "Select New Status",
                            labelFor: "statusSelect"
                        }).addStyleClass("vayvaStatusLabel"),

                        new sap.m.Select("statusSelect", {
                            width: "100%",
                            items: [
                                new sap.ui.core.Item({
                                    key: "active",
                                    text: "Active"
                                }),
                                new sap.ui.core.Item({
                                    key: "inactive",
                                    text: "Inactive"
                                }),
                                new sap.ui.core.Item({
                                    key: "blocked",
                                    text: "Blocked"
                                })
                            ]
                        }).addStyleClass("vayvaStatusSelect")
                    ]
                }).addStyleClass("vayvaStatusContent")
            ],

            footer: new sap.m.Toolbar({
                content: [
                    new sap.m.ToolbarSpacer(),

                    new sap.m.Button({
                        text: "Cancel",
                        press: function () {
                            this._statusPopover.close();
                        }.bind(this)
                    }).addStyleClass("vayvaStatusCancelButton"),

                    new sap.m.Button({
                        text: "Save Status",
                        icon: "sap-icon://accept",
                        type: "Emphasized",
                        press: this.onSaveStatus.bind(this)
                    }).addStyleClass("vayvaStatusSaveButton")
                ]
            }).addStyleClass("vayvaStatusFooter")
        }).addStyleClass("vayvaCustomerStatusPopover");

        this.getView().addDependent(this._statusPopover);
    }

    this._selectedStatusRecord = oData;
    this._selectedStatusId = oData.id;

    sap.ui.core.Element.getElementById("statusSelect")
        .setSelectedKey(oData.status || "active");

    this._statusPopover.openBy(oButton);
},
     

       onSaveStatus: async function () {
    const oSelect = sap.ui.core.Element.getElementById("statusSelect");
    const sStatus = oSelect.getSelectedKey();
    const id = this._selectedStatusId;

    try {
         BusyIndicator.show()
        const response = await fetch(
            `/api/admin-customers/${id}/status`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    status: sStatus
                })
            }
        );

        const result = await response.json();
         BusyIndicator.hide()

        if (!response.ok || !result.success) {
            throw new Error(result.message || "Status update failed");
        }

        sap.m.MessageToast.show("Status updated successfully");

        this._statusPopover.close();

        this.onRefresh();

    } catch (error) {
         BusyIndicator.hide()
        sap.m.MessageBox.error(error.message);
    }
},

        

        onCloseCustomerView: function () {
            if (this._fragmentCache.View) {
                this._fragmentCache.View.close();
            }
        },

 
onManageAddresses: async function (event) {
    try {
        this._selectedCustomer = this._getSelectedCustomer(event);

        await this._reloadAddresses();

        var dialog = await this._openFragment("Address");
        dialog.open();
 BusyIndicator.hide()
    } catch (error) {
         BusyIndicator.hide()
        sap.m.MessageBox.error(
            "Unable to load addresses: " + error.message
        );
    }
},

_reloadAddresses: async function () {
     BusyIndicator.show()
    var result = await this._request(
        this.API_URL + "/" + this._selectedCustomer.id + "/addresses"
    );
 BusyIndicator.hide()
    this.getView().getModel("addresses").setData(result.data || []);
},

onAddAddress: async function () {
    var dialog = await this._openFragment("AddressForm");

    this.getView().getModel("addressForm").setData({
        dialogTitle: "Add Address",
        id: null,
        address_type: "home",
        first_name: this._selectedCustomer.full_name || "",
        last_name: "",
        contact_name: this._selectedCustomer.full_name || "",
        contact_mobile: this._selectedCustomer.mobile || "",
        alternative_mobile: "",
        address_line1: "",
        address_line2: "",
        landmark: "",
        city: "",
        state: "",
        country: "India",
        pincode: "",
        latitude: null,
        longitude: null,
        map_location_url: "",
        location_accuracy_meters: null,
        location_captured_at: null,
        location_source: "manual",
        delivery_instructions: "",
        is_default: false,
        is_verified: false,
        status: 1
    });

    dialog.open();
},

onEditAddress: async function (event) {
    try {
        var address = event.getSource()
            .getBindingContext("addresses")
            .getObject();

        var dialog = await this._openFragment("AddressForm");

        var data = Object.assign({}, address, {
            dialogTitle: "Edit Address",
            is_default: !!address.is_default
        });

        this.getView().getModel("addressForm").setData(data);
        dialog.open();

    } catch (error) {
        sap.m.MessageBox.error(
            "Unable to edit address: " + error.message
        );
    }
},

onSaveAddressForm: async function () {
    try {
        var model = this.getView().getModel("addressForm");
        var data = model.getData();

        if (!data.contact_name ||
            !data.contact_mobile ||
            !data.address_line1 ||
            !data.city ||
            !data.state ||
            !data.pincode) {

            sap.m.MessageBox.error(
                "Please fill all required address fields."
            );
            return;
        }

        var payload = {
            address_type: data.address_type || "home",
            first_name: data.first_name || data.contact_name,
            last_name: data.last_name || "",
            contact_name: data.contact_name,
            contact_mobile: data.contact_mobile,
            alternative_mobile: data.alternative_mobile || "",
            address_line1: data.address_line1,
            address_line2: data.address_line2 || "",
            landmark: data.landmark || "",
            city: data.city,
            state: data.state,
            country: data.country || "India",
            pincode: data.pincode,
            latitude: data.latitude || null,
            longitude: data.longitude || null,
            map_location_url: data.map_location_url || "",
            location_accuracy_meters: data.location_accuracy_meters || null,
            location_captured_at: data.location_captured_at || null,
            location_source: data.location_source || "manual",
            delivery_instructions: data.delivery_instructions || "",
            is_default: data.is_default ? 1 : 0,
            is_verified: data.is_verified ? 1 : 0,
            status: data.status === undefined ? 1 : data.status
        };

        var customerId = this._selectedCustomer.id;

        if (data.id) {
            await this._request(
                this.API_URL + "/" + customerId +
                "/addresses/" + data.id,
                {
                    method: "PUT",
                    body: JSON.stringify(payload)
                }
            );
        } else {
            await this._request(
                this.API_URL + "/" + customerId + "/addresses",
                {
                    method: "POST",
                    body: JSON.stringify(payload)
                }
            );
        }

        // Reload addresses from database.
        await this._reloadAddresses();

        // Ensure the selected default address is persisted.
        if (data.is_default) {
            var savedAddresses = this.getView()
                .getModel("addresses")
                .getData();

            var defaultAddress = savedAddresses.find(function (address) {
                return Number(address.is_default) === 1;
            });

            if (defaultAddress) {
                await this._request(
                    this.API_URL + "/" + customerId +
                    "/addresses/" + defaultAddress.id + "/default",
                    { method: "PATCH" }
                );
            }
        }

        sap.m.MessageToast.show("Address saved successfully");

        if (this._fragmentCache.AddressForm) {
            this._fragmentCache.AddressForm.close();
        }

    } catch (error) {
        sap.m.MessageBox.error(
            "Unable to save address: " + error.message
        );
    }
},

onCloseAddressForm: function () {
    if (this._fragmentCache.AddressForm) {
        this._fragmentCache.AddressForm.close();
    }
},

onCloseAddress: function () {
    if (this._fragmentCache.Address) {
        this._fragmentCache.Address.close();
    }
},

onSetDefaultAddress: async function (event) {
    try {
        var address = event.getSource()
            .getBindingContext("addresses")
            .getObject();

        await this._request(
            this.API_URL + "/" + this._selectedCustomer.id +
            "/addresses/" + address.id + "/default",
            { method: "PATCH" }
        );

        await this._reloadAddresses();

        sap.m.MessageToast.show("Default address updated");

    } catch (error) {
        sap.m.MessageBox.error(
            "Unable to set default address: " + error.message
        );
    }
},

onDisableAddress: async function (event) {
    try {
        var address = event.getSource()
            .getBindingContext("addresses")
            .getObject();

        await this._request(
            this.API_URL + "/" + this._selectedCustomer.id +
            "/addresses/" + address.id,
            { method: "DELETE" }
        );

        await this._reloadAddresses();

        sap.m.MessageToast.show("Address disabled");

    } catch (error) {
        sap.m.MessageBox.error(
            "Unable to disable address: " + error.message
        );
    }
},

onCaptureAddressLocation: function () {
    var model = this.getView().getModel("addressForm");

    if (!navigator.geolocation) {
        sap.m.MessageBox.error(
            "Geolocation is not supported by this browser."
        );
        return;
    }

    sap.m.MessageToast.show("Requesting location permission...");

    navigator.geolocation.getCurrentPosition(
        function (position) {
            var coords = position.coords;

            model.setProperty("/latitude", coords.latitude);
            model.setProperty("/longitude", coords.longitude);
            model.setProperty(
                "/location_accuracy_meters",
                coords.accuracy
            );
            model.setProperty(
                "/location_captured_at",
                new Date(position.timestamp).toISOString()
            );
            model.setProperty("/location_source", "gps");

            model.setProperty(
                "/map_location_url",
                "https://www.google.com/maps?q=" +
                coords.latitude + "," + coords.longitude
            );

            sap.m.MessageToast.show("Location captured");

        },
        function (error) {
            sap.m.MessageBox.error(
                "Unable to get location: " + error.message
            );
        },
        {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 0
        }
    );
},

onPreviewAddressMap: function () {
    var data = this.getView()
        .getModel("addressForm")
        .getData();

    if (data.latitude && data.longitude) {
        window.open(
            "https://www.google.com/maps?q=" +
            encodeURIComponent(data.latitude + "," + data.longitude),
            "_blank"
        );
    }
},

onOpenAddressMap: function (event) {
    var address = event.getSource()
        .getBindingContext("addresses")
        .getObject();

    if (address.latitude && address.longitude) {
        window.open(
            "https://www.google.com/maps?q=" +
            encodeURIComponent(address.latitude + "," + address.longitude),
            "_blank"
        );
    } else {
        sap.m.MessageToast.show("GPS location not available");
    }
},



    });
});
