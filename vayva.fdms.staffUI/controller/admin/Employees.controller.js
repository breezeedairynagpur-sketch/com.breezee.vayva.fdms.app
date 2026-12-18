
sap.ui.define([
    "../BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/core/Fragment",

    'sap/ui/core/BusyIndicator',
    
    "./formatter/formatter"
], function (BaseController,
    Controller,
    JSONModel,
    MessageToast,
    MessageBox,
    Fragment,
    BusyIndicator,formatter
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.admin.Employees",
        {
            API: "/api/admin/employees",
            formatter:formatter,
            onInit: function () {

                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("Employees").attachPatternMatched(this._onRouteMatched, this);
            },
            _onRouteMatched: function () {
                let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }

                this.getView().setModel(
                    new JSONModel({
                        kpi: {},
                        employees: [],
                        filters: {
                            role: "all",
                            status: "all",
                            search: ""
                        },
                        selectedEmployee: {},
                        form: {},
                        password: {}
                    }),
                    "employee"
                );

                this.onRefresh();
            },

            // =========================================
            // API REQUEST
            // =========================================

            _request: async function (url, options = {}) {
                BusyIndicator.show(1)
                const response = await fetch(url, {
                    credentials: "include",
                    headers: {
                        "Content-Type": "application/json",
                        ...(options.headers || {})
                    },
                    ...options
                });

                const result = await response.json();
                BusyIndicator.hide(1)
                if (!response.ok || result.success === false) {
                    throw new Error(
                        result.message || "Request failed"
                    );
                }

                return result;
            },

            // =========================================
            // LIST
            // =========================================

            onRefresh: async function () {
                try {
                    const model = this.getView().getModel("employee");
                    const filters = model.getProperty("/filters");

                    const params = new URLSearchParams();

                    if (filters.role !== "all") {
                        params.set("role", filters.role);
                    }

                    if (filters.status !== "all") {
                        params.set("status", filters.status);
                    }

                    if (filters.search) {
                        params.set("search", filters.search);
                    }

                    const result = await this._request(
                        this.API + "?" + params.toString()
                    );

                    const employees =
                        result.data.employees || [];

                    employees.forEach(function (employee) {
                        const status = employee.user_status === "blocked"
                            ? "blocked"
                            : employee.employment_status;

                        employee.display_status = status;

                        employee.status_state =
                            status === "active" ? "Success" :
                                status === "blocked" ? "Error" :
                                    status === "terminated" ? "Warning" :
                                        "None";
                    });

                    model.setProperty(
                        "/kpi",
                        result.data.kpi || {}
                    );

                    model.setProperty(
                        "/employees",
                        employees
                    );

                } catch (error) {
                    MessageBox.error(error.message);
                }
            },

            onFilterChange: function () {
                this.onRefresh();
            },

            onSearch: function (event) {
                const model = this.getView().getModel("employee");

                model.setProperty(
                    "/filters/search",
                    event.getParameter("newValue") || ""
                );

                this.onRefresh();
            },

            // =========================================
            // NAVIGATION
            // =========================================

            onNavBack: function () {
                const history = sap.ui.core.routing.History
                    .getInstance();

                const previous = history.getPreviousHash();

                if (previous !== undefined) {
                    window.history.go(-1);
                } else {
                    this.getOwnerComponent()
                        .getRouter()
                        .navTo("RouteDashboard", {}, true);
                }
            },

            // =========================================
            // CREATE
            // =========================================

            onCreateEmployee: async function () {
                this.getView().getModel("employee")
                    .setProperty("/form", {
                        first_name: "",
                        last_name: "",
                        mobile: "",
                        email: "",
                        employee_role: "staff",
                        designation: "",
                        department: "",
                        joining_date: "",
                        alternate_mobile: "",
                        address: "",
                        salary: "",
                        password: ""
                    });

                this._editingId = null;

                await this._openEditDialog();
            },

            // =========================================
            // EDIT
            // =========================================

            onEditEmployee: async function (event) {

                const employee = event.getSource()
                    .getBindingContext("employee")
                    .getObject();

                this._editingId = employee.id;

                const result = await this._request(
                    this.API + "/" + employee.id
                );

                const data = result.data;

                this.getView().getModel("employee")
                    .setProperty("/form", {
                        first_name: data.first_name,
                        last_name: data.last_name,
                        mobile: data.mobile,
                        email: data.email,
                        employee_role: data.employee_role,
                        designation: data.designation || "",
                        department: data.department || "",
                        joining_date: data.joining_date
                            ? String(data.joining_date).substring(0, 10)
                            : "",
                        alternate_mobile: data.alternate_mobile || "",
                        address: data.address || "",
                        salary: data.salary || ""
                    });

                await this._openEditDialog();

            },

            _openEditDialog: async function () {
                if (!this._editDialog) {
                    this._editDialog = await Fragment.load({
                        name: "vayvaFDMSStaffUI.view.admin.fragment.EmployeeEditDialog",
                        controller: this
                    });

                    this.getView().addDependent(
                        this._editDialog
                    );
                }

                this._editDialog.open();
            },

            onSaveEmployee: async function () {
                const model = this.getView()
                    .getModel("employee");

                const data = model.getProperty("/form");

                if (
                    !data.first_name ||
                    !data.mobile ||
                    !data.employee_role
                ) {
                    MessageBox.warning(
                        "First name, mobile and role are required."
                    );
                    return;
                }

                try {
                    let result;

                    if (this._editingId) {
                        result = await this._request(
                            this.API + "/" + this._editingId,
                            {
                                method: "PUT",
                                body: JSON.stringify(data)
                            }
                        );

                        MessageToast.show(
                            "Employee updated successfully"
                        );
                    } else {
                        result = await this._request(
                            this.API,
                            {
                                method: "POST",
                                body: JSON.stringify(data)
                            }
                        );

                        MessageToast.show(
                            "Employee created successfully"
                        );

                        if (result.data.temporary_password) {
                            this._showTemporaryPassword(
                                result.data.temporary_password
                            );
                        }
                    }

                    this._editDialog.close();
                    await this.onRefresh();

                } catch (error) {
                    MessageBox.error(error.message);
                }
            },

            onCancelEdit: function () {
                this._editDialog.close();
            },

            // =========================================
            // VIEW DETAILS
            // =========================================

            onViewEmployee: async function (event) {
                const employee = event.getSource()
                    .getBindingContext("employee")
                    .getObject();

                try {
                    const result = await this._request(
                        this.API + "/" + employee.id
                    );

                    const data = result.data;

                    data.display_status =
                        data.user_status === "blocked"
                            ? "blocked"
                            : data.employment_status;

                    this.getView().getModel("employee")
                        .setProperty("/selectedEmployee", data);

                    if (!this._detailsDialog) {
                        this._detailsDialog = await Fragment.load({
                            name: "vayvaFDMSStaffUI.view.admin.fragment.EmployeeDetailsDialog",
                            controller: this
                        });

                        this.getView().addDependent(
                            this._detailsDialog
                        );
                    }

                    this._detailsDialog.open();

                } catch (error) {
                    MessageBox.error(error.message);
                }
            },

            onCloseDetails: function () {
                this._detailsDialog.close();
            },

            // =========================================
            // PASSWORD RESET
            // =========================================

            onResetPassword: async function (event) {
                const employee = event.getSource()
                    .getBindingContext("employee")
                    .getObject();

                this._passwordEmployeeId = employee.id;

                this.getView().getModel("employee")
                    .setProperty("/password", {
                        password: "",
                        generate: true
                    });

                if (!this._passwordDialog) {
                    this._passwordDialog = await Fragment.load({
                        name: "vayvaFDMSStaffUI.view.admin.fragment.EmployeePasswordDialog",
                        controller: this
                    });

                    this.getView().addDependent(
                        this._passwordDialog
                    );
                }

                this._passwordDialog.open();
            },

            onConfirmResetPassword: async function () {
                const model = this.getView()
                    .getModel("employee");

                const data = model.getProperty("/password");

                try {
                    const payload = data.generate
                        ? {}
                        : { password: data.password };

                    const result = await this._request(
                        this.API + "/" +
                        this._passwordEmployeeId +
                        "/reset-password",
                        {
                            method: "PATCH",
                            body: JSON.stringify(payload)
                        }
                    );

                    this._passwordDialog.close();

                    this._showTemporaryPassword(
                        result.data.temporary_password
                    );

                } catch (error) {
                    MessageBox.error(error.message);
                }
            },

            onCancelPassword: function () {
                this._passwordDialog.close();
            },

            _showTemporaryPassword: function (password) {
                MessageBox.success(
                    "Temporary password:\n\n" + password +
                    "\n\nCopy and securely share it with the employee.",
                    {
                        title: "Employee Password"
                    }
                );
            },

            // =========================================
            // STATUS
            // =========================================

            onChangeStatus: function (event) {
                const employee = event.getSource()
                    .getBindingContext("employee")
                    .getObject();

                const currentStatus = employee.display_status;

                const options = [
                    "active",
                    "inactive",
                    "blocked",
                    "terminated"
                ];

                MessageBox.show(
                    "Choose a status for " +
                    employee.full_name,
                    {
                        title: "Employee Status",
                        actions: options.concat(["Cancel"]),
                        onClose: async function (action) {
                            if (
                                action === "Cancel" ||
                                action === currentStatus
                            ) {
                                return;
                            }

                            try {
                                await this._request(
                                    this.API + "/" +
                                    employee.id + "/status",
                                    {
                                        method: "PATCH",
                                        body: JSON.stringify({
                                            status: action
                                        })
                                    }
                                );

                                MessageToast.show(
                                    "Status updated successfully"
                                );

                                await this.onRefresh();

                            } catch (error) {
                                MessageBox.error(error.message);
                            }
                        }.bind(this)
                    }
                );
            },

            // =========================================
            // SOFT DELETE
            // =========================================

            onDeleteEmployee: function (event) {
                const employee = event.getSource()
                    .getBindingContext("employee")
                    .getObject();

                MessageBox.confirm(
                    "Remove " + employee.full_name +
                    " from employee management? This will soft delete the employee.",
                    {
                        title: "Confirm Employee Removal",
                        onClose: async function (action) {
                            if (
                                action !== MessageBox.Action.OK
                            ) {
                                return;
                            }

                            try {
                                await this._request(
                                    this.API + "/" +
                                    employee.id,
                                    {
                                        method: "DELETE"
                                    }
                                );

                                MessageToast.show(
                                    "Employee removed successfully"
                                );

                                await this.onRefresh();

                            } catch (error) {
                                MessageBox.error(error.message);
                            }
                        }.bind(this)
                    }
                );
            }
        }
    );
});
