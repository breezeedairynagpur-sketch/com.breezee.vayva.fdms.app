
sap.ui.define([
    "../BaseController",
    "sap/ui/model/json/JSONModel",
    "sap/ui/core/Fragment",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/core/BusyIndicator",
    "sap/ui/core/routing/History"
], function (
    BaseController,
    JSONModel,
    Fragment,
    MessageToast,
    MessageBox,
    BusyIndicator,
    History
) {
    "use strict";

    return BaseController.extend(
        "vayvaFDMSStaffUI.controller.manager_admin.manageBatchNumberReports",
        {

            // ==========================================
            // INITIALIZATION
            // ==========================================

            onInit: function () {

                this.oSession = this.getSession() || {};
                this._userId =
    this.oSession.id ||
    this.oSession.user_id ||
    this.oSession.user?.id ||
    this.oSession.user?.user_id ||
    null;

this._userRole =
    this.oSession.role ||
    this.oSession.user_role ||
    this.oSession.user?.role ||
    this.oSession.user?.user_role ||
    "";

              
  let bLoggedIn = this.setUpdateLoginUIFlag();
                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                }
                var oRouter = this.getOwnerComponent().getRouter();
                oRouter.getRoute("manageBatchNumberReports").attachPatternMatched(this._onRouteMatched, this);
            },

            _onRouteMatched: function (oEvent) {

                let bLoggedIn = this.setUpdateLoginUIFlag();

                if (!bLoggedIn) {
                    this.getOwnerComponent().getRouter().navTo("home");
                    return;
                }


                  this._sApiUrl = "/api/batch-number-reports";

                this._oBatchPdfFile = null;
                this._oManufacturingPdfFile = null;
                this._bIsEdit = false;
                this._oDialog = null;
                this._oCurrentReport = null;
                this._sSearch = "";

                this.getView().setModel(
                    new JSONModel({
                        reports: [],
                        count: 0,
                        loading: false,
                        form: {
                            id: null
                        }
                    }),
                    "reportModel"
                );

                this._loadReports();
            },

            // ==========================================
            // API HELPER
            // ==========================================

            _request: async function (sUrl, oOptions) {

                const oResponse = await fetch(sUrl, {
                    credentials: "same-origin",
                    ...oOptions
                });

                let oResult = {};

                try {
                    oResult = await oResponse.json();
                } catch (e) {
                    oResult = {};
                }

                if (!oResponse.ok || oResult.success === false) {
                    throw new Error(
                        oResult.message || "Request failed"
                    );
                }

                return oResult;

            },

            // ==========================================
            // LOAD REPORTS
            // ==========================================

            _loadReports: async function () {

                const oModel = this.getView().getModel("reportModel");

                try {

                    oModel.setProperty("/loading", true);

                    const aParams = new URLSearchParams();

                    aParams.append("limit", "100");
                    aParams.append("page", "1");

                    if (this._sSearch) {
                        aParams.append("search", this._sSearch);
                    }

                    const oResult = await this._request(
                        this._sApiUrl + "?" + aParams.toString()
                    );

                    const aReports = oResult.data || [];

                    oModel.setProperty("/reports", aReports);
                    oModel.setProperty("/count", oResult.pagination?.total || aReports.length);

                } catch (error) {

                    MessageBox.error(
                        error.message || "Failed to load batch reports"
                    );

                } finally {

                    oModel.setProperty("/loading", false);

                }

            },

            // ==========================================
            // REFRESH
            // ==========================================

            onRefresh: function () {
                this._loadReports();
                MessageToast.show("Refreshing reports...");
            },

            // ==========================================
            // SEARCH
            // ==========================================

            onSearch: function (oEvent) {

                this._sSearch = String(
                    oEvent.getParameter("query") ||
                    oEvent.getParameter("newValue") ||
                    ""
                ).trim();

                this._loadReports();

            },

            // ==========================================
            // ADD REPORT
            // ==========================================

            onAddReport: async function () {

                this._bIsEdit = false;
                this._oCurrentReport = null;

                await this._openDialog();

                this._resetForm();

                this.getView()
                    .getModel("reportModel")
                    .setProperty("/form/id", null);

                this._setDialogTitle();

            },

            // ==========================================
            // OPEN FRAGMENT
            // ==========================================

            _openDialog: async function () {

                if (!this._oDialog) {

                    this._oDialog = await Fragment.load({
                        id: this.getView().getId(),
                        name: "vayvaFDMSStaffUI.view.manager_admin.fragment.BatchNumberReportForm",
                        controller: this
                    });

                    this.getView().addDependent(this._oDialog);

                }

                this._oDialog.open();

            },

            // ==========================================
            // SET DIALOG TITLE
            // ==========================================

            _setDialogTitle: function () {

                if (!this._oDialog) {
                    return;
                }

                this._oDialog.setTitle(
                    this._bIsEdit
                        ? "Edit Batch Report"
                        : "Add Batch Report"
                );

            },

            // ==========================================
            // RESET FORM
            // ==========================================

            _resetForm: function () {

                this._oBatchPdfFile = null;
                this._oManufacturingPdfFile = null;

                this.byId("batchNumberInput").setValue("");
                this.byId("manufacturingNumberInput").setValue("");
                this.byId("reportTitleInput").setValue("");

                this.byId("manufacturingDetailsSwitch").setState(false);

                this.byId("manufacturingPdfContainer").setVisible(false);

                this.byId("reportStatusSelect").setSelectedKey("active");

                this.byId("batchReportUploader").clear();
                this.byId("manufacturingPdfUploader").clear();

                this.byId("batchPdfText").setText(
                    "Batch report PDF is required"
                );

                this.byId("manufacturingPdfText").setText(
                    "Manufacturing PDF is required when enabled"
                );

            },

            // ==========================================
            // EDIT REPORT
            // ==========================================

            onEditReport: async function (oEvent) {

                const oContext = oEvent.getSource().getBindingContext("reportModel");

                if (!oContext) {
                    return;
                }

                const oReport = oContext.getObject();

                this._bIsEdit = true;
                this._oCurrentReport = oReport;

                await this._openDialog();

                this._resetForm();

                const oModel = this.getView().getModel("reportModel");

                oModel.setProperty("/form/id", oReport.id);

                this.byId("batchNumberInput").setValue(
                    oReport.batch_number || ""
                );

                this.byId("manufacturingNumberInput").setValue(
                    oReport.manufacturing_number || ""
                );

                this.byId("reportTitleInput").setValue(
                    oReport.report_title || ""
                );

                const bIncludesManufacturing =
                    Number(oReport.includes_manufacturing_details) === 1;

                this.byId("manufacturingDetailsSwitch").setState(
                    bIncludesManufacturing
                );

                this.byId("manufacturingPdfContainer").setVisible(
                    bIncludesManufacturing
                );

                this.byId("reportStatusSelect").setSelectedKey(
                    oReport.status || "active"
                );

                this.byId("batchPdfText").setText(
                    oReport.batch_report_pdf_original_name
                        ? "Existing PDF: " + oReport.batch_report_pdf_original_name + " (Select a new file to replace)"
                        : "Batch report PDF is required"
                );

                this.byId("manufacturingPdfText").setText(
                    oReport.manufacturing_details_pdf_original_name
                        ? "Existing PDF: " + oReport.manufacturing_details_pdf_original_name + " (Select a new file to replace)"
                        : "Manufacturing PDF is required when enabled"
                );

                this._setDialogTitle();

            },

            // ==========================================
            // BATCH PDF CHANGE
            // ==========================================

            onBatchPdfChange: function (oEvent) {

                const aFiles = oEvent.getParameter("files") || [];

                this._oBatchPdfFile = aFiles[0] || null;

                if (this._oBatchPdfFile) {

                    this.byId("batchPdfText").setText(
                        "Selected: " + this._oBatchPdfFile.name
                    );

                }

            },

            // ==========================================
            // MANUFACTURING PDF CHANGE
            // ==========================================

            onManufacturingPdfChange: function (oEvent) {

                const aFiles = oEvent.getParameter("files") || [];

                this._oManufacturingPdfFile = aFiles[0] || null;

                if (this._oManufacturingPdfFile) {

                    this.byId("manufacturingPdfText").setText(
                        "Selected: " + this._oManufacturingPdfFile.name
                    );

                }

            },

            // ==========================================
            // MANUFACTURING FLAG
            // ==========================================

            onManufacturingFlagChange: function (oEvent) {

                const bState = oEvent.getParameter("state");

                this.byId("manufacturingPdfContainer").setVisible(
                    bState
                );

                if (!bState) {

                    this._oManufacturingPdfFile = null;

                    this.byId("manufacturingPdfUploader").clear();

                    this.byId("manufacturingPdfText").setText(
                        "Manufacturing details are disabled"
                    );

                }

            },

            // ==========================================
            // FORM VALIDATION
            // ==========================================

            _validateForm: function () {

                const sBatchNumber = this.byId("batchNumberInput").getValue().trim();

                const bIncludesManufacturing =
                    this.byId("manufacturingDetailsSwitch").getState();

                if (!sBatchNumber) {

                    MessageBox.warning("Please enter Batch Number");

                    this.byId("batchNumberInput").focus();

                    return false;

                }

                if (
                    !this._bIsEdit &&
                    !this._oBatchPdfFile
                ) {

                    MessageBox.warning("Please select Batch Report PDF");

                    return false;

                }

                if (
                    bIncludesManufacturing &&
                    !this._oManufacturingPdfFile &&
                    !this._oCurrentReport?.manufacturing_details_pdf_path
                ) {

                    MessageBox.warning(
                        "Please select Manufacturing Details PDF"
                    );

                    return false;

                }

                const oBatchFile = this._oBatchPdfFile;
                const oManufacturingFile = this._oManufacturingPdfFile;

                if (
                    oBatchFile &&
                    (
                        oBatchFile.type !== "application/pdf" ||
                        !oBatchFile.name.toLowerCase().endsWith(".pdf")
                    )
                ) {

                    MessageBox.error("Batch report must be a PDF file");

                    return false;

                }

                if (
                    oManufacturingFile &&
                    (
                        oManufacturingFile.type !== "application/pdf" ||
                        !oManufacturingFile.name.toLowerCase().endsWith(".pdf")
                    )
                ) {

                    MessageBox.error("Manufacturing details must be a PDF file");

                    return false;

                }

                if (
                    oBatchFile &&
                    oBatchFile.size > 25 * 1024 * 1024
                ) {

                    MessageBox.error("Batch PDF cannot exceed 25 MB");

                    return false;

                }

                if (
                    oManufacturingFile &&
                    oManufacturingFile.size > 25 * 1024 * 1024
                ) {

                    MessageBox.error("Manufacturing PDF cannot exceed 25 MB");

                    return false;

                }

                return true;

            },

            // ==========================================
            // SAVE REPORT
            // ==========================================

            onSaveReport: async function () {

                if (!this._validateForm()) {
                    return;
                }

                const oFormData = new FormData();
                if (this._userId) {
    oFormData.append("user_id", String(this._userId));
}

if (this._userRole) {
    oFormData.append("user_role", this._userRole);
}

                const bIncludesManufacturing =
                    this.byId("manufacturingDetailsSwitch").getState();

                oFormData.append(
                    "batch_number",
                    this.byId("batchNumberInput").getValue().trim()
                );

                oFormData.append(
                    "manufacturing_number",
                    this.byId("manufacturingNumberInput").getValue().trim()
                );

                oFormData.append(
                    "report_title",
                    this.byId("reportTitleInput").getValue().trim()
                );

                oFormData.append(
                    "includes_manufacturing_details",
                    bIncludesManufacturing ? "1" : "0"
                );

                oFormData.append(
                    "status",
                    this.byId("reportStatusSelect").getSelectedKey()
                );

                if (this._oBatchPdfFile) {

                    oFormData.append(
                        "batch_report_pdf",
                        this._oBatchPdfFile
                    );

                }

                if (
                    bIncludesManufacturing &&
                    this._oManufacturingPdfFile
                ) {

                    oFormData.append(
                        "manufacturing_details_pdf",
                        this._oManufacturingPdfFile
                    );

                }

                const bEdit = this._bIsEdit;

                const sUrl = bEdit
                    ? this._sApiUrl + "/" + this._oCurrentReport.id
                    : this._sApiUrl;

                const sMethod = bEdit ? "PUT" : "POST";

                try {

                    BusyIndicator.show(0);

                    const oResult = await this._request(sUrl, {
                        method: sMethod,
                        body: oFormData
                    });

                    BusyIndicator.hide();

                    MessageToast.show(
                        oResult.message ||
                        (bEdit
                            ? "Report updated successfully"
                            : "Report created successfully")
                    );

                    this._closeDialog();

                    this._loadReports();

                } catch (error) {

                    BusyIndicator.hide();

                    MessageBox.error(
                        error.message || "Failed to save report"
                    );

                }

            },

            // ==========================================
            // CLOSE DIALOG
            // ==========================================

            onCloseDialog: function () {
                this._closeDialog();
            },

            _closeDialog: function () {

                if (this._oDialog) {
                    this._oDialog.close();
                }

                this._oBatchPdfFile = null;
                this._oManufacturingPdfFile = null;
                this._oCurrentReport = null;
                this._bIsEdit = false;

                this.getView()
                    .getModel("reportModel")
                    .setProperty("/form/id", null);

            },

            // ==========================================
            // VIEW BATCH PDF
            // ==========================================

            onViewBatchPDF: function (oEvent) {

                const oReport = oEvent.getSource()
                    .getBindingContext("reportModel")
                    .getObject();

                this._openPDF(oReport.batch_report_pdf_path);

            },

            // ==========================================
            // VIEW MANUFACTURING PDF
            // ==========================================

            onViewManufacturingPDF: function (oEvent) {

                const oReport = oEvent.getSource()
                    .getBindingContext("reportModel")
                    .getObject();

                this._openPDF(
                    oReport.manufacturing_details_pdf_path
                );

            },

            // ==========================================
            // OPEN PDF
            // ==========================================

            _openPDF: function (sPath) {

                if (!sPath) {

                    MessageToast.show("PDF document not available");

                    return;

                }

                const sUrl = "/" + String(sPath).replace(/^\/+/, "");

                window.open(
                    sUrl,
                    "_blank",
                    "noopener,noreferrer"
                );

            },

            // ==========================================
            // TOGGLE STATUS
            // ==========================================

            onToggleStatus: function (oEvent) {

                const oReport = oEvent.getSource()
                    .getBindingContext("reportModel")
                    .getObject();

                const sNewStatus =
                    oReport.status === "active"
                        ? "inactive"
                        : "active";

                MessageBox.confirm(
                    "Are you sure you want to " +
                    sNewStatus +
                    " this batch report?",
                    {
                        title: "Confirm Status Change",

                        actions: [
                            MessageBox.Action.YES,
                            MessageBox.Action.NO
                        ],

                        emphasizedAction: MessageBox.Action.YES,

                        onClose: async (sAction) => {

                            if (sAction !== MessageBox.Action.YES) {
                                return;
                            }

                            try {

                                BusyIndicator.show(0);

                                const oResult = await this._request(
                                    this._sApiUrl + "/" + oReport.id + "/status",
                                    {
                                        method: "PATCH",
                                        headers: {
                                            "Content-Type": "application/json"
                                        },
                                        body: JSON.stringify({
                                            status: sNewStatus
                                        })
                                    }
                                );

                                BusyIndicator.hide();

                                MessageToast.show(
                                    oResult.message || "Status updated"
                                );

                                this._loadReports();

                            } catch (error) {

                                BusyIndicator.hide();

                                MessageBox.error(error.message);

                            }

                        }

                    }
                );

            },

            // ==========================================
            // DELETE REPORT
            // ==========================================

            onDeleteReport: function (oEvent) {

                const oReport = oEvent.getSource()
                    .getBindingContext("reportModel")
                    .getObject();

                MessageBox.confirm(
                    "Are you sure you want to permanently delete batch report " +
                    oReport.batch_number +
                    "? This will also delete its stored PDF documents.",
                    {
                        title: "Delete Batch Report",

                        actions: [
                            MessageBox.Action.DELETE,
                            MessageBox.Action.CANCEL
                        ],

                        emphasizedAction: MessageBox.Action.DELETE,

                        onClose: async (sAction) => {

                            if (sAction !== MessageBox.Action.DELETE) {
                                return;
                            }

                            try {

                                BusyIndicator.show(0);

                                const oResult = await this._request(
                                    this._sApiUrl + "/" + oReport.id,
                                    {
                                        method: "DELETE"
                                    }
                                );

                                BusyIndicator.hide();

                                MessageToast.show(
                                    oResult.message || "Report deleted"
                                );

                                this._loadReports();

                            } catch (error) {

                                BusyIndicator.hide();

                                MessageBox.error(error.message);

                            }

                        }

                    }
                );

            },

            // ==========================================
            // NAVIGATION
            // ==========================================

            onNavBack: function () {

                const oHistory = History.getInstance();
                const sPreviousHash = oHistory.getPreviousHash();

                if (sPreviousHash !== undefined) {

                    window.history.go(-1);

                } else {

                    this.getOwnerComponent()
                        .getRouter()
                        .navTo("managerAdminDashboard", {}, true);

                }

            },

            // ==========================================
            // EXIT
            // ==========================================

            onExit: function () {

                if (this._oDialog) {

                    this._oDialog.destroy();
                    this._oDialog = null;

                }

            }

        }
    );
});
