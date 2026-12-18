sap.ui.define([
    "sap/base/strings/formatMessage"
], function (formatMessage) {
    "use strict";

    return {
        formatMessage: formatMessage,

        /**
         * Determines the path of the image depending if its a phone or not the smaller or larger image version is loaded
         *
         * @public
         * @param {boolean} bIsPhone the value to be checked
         * @param {string} sImagePath The path of the image
         * @returns {string} path to image
         */
        srcImageValue: function (bIsPhone, sImagePath) {
            if (bIsPhone) {
                sImagePath += "_small";
            }
            return sImagePath + ".jpg";
        },
        formatProductImage: function (sPath) {
            console.log("sPath:", sPath);
            if (!sPath) {
                return "";
            }

            var sBaseUrl = window.location.origin;

            return sBaseUrl + "/" + sPath.replace(/^\//, "");

        },
        _formatStatus: function (status) {
            var mStates = {
                order_placed: "Order Placed",
                confirmed: "Confirmed",
                processing: "Processing",
                ready_for_dispatch: "Ready for Dispatch",
                assigned: "Assigned",
                accepted: "Accepted",
                picked_up: "Picked Up",
                shipped: "Shipped",
                out_for_delivery: "Out for Delivery",
                delivered: "Delivered",
                cancelled: "Cancelled",
                returned: "Returned"
            };
            return mStates[status] || "None";

        },
        _getStatusState: function (status) {
            var mStates = {
                order_placed: "Information",
                confirmed: "Information",
                processing: "Warning",
                ready_for_dispatch: "Warning",
                assigned: "Information",
                accepted: "Information",
                picked_up: "Warning",
                shipped: "Information",
                out_for_delivery: "Warning",
                delivered: "Success",
                cancelled: "Error",
                returned: "Error"
            };
            return mStates[status] || "None";
        },

        _getStatusIcon: function (status) {
            var mIcons = {
                order_placed: "sap-icon://cart",
                confirmed: "sap-icon://accept",
                processing: "sap-icon://synchronize",
                ready_for_dispatch: "sap-icon://shipping-status",
                assigned: "sap-icon://employee",
                accepted: "sap-icon://accept",
                picked_up: "sap-icon://shipping-status",
                shipped: "sap-icon://shipping-status",
                out_for_delivery: "sap-icon://journey-arrive",
                delivered: "sap-icon://complete",
                cancelled: "sap-icon://decline",
                returned: "sap-icon://undo"
            };
            return mIcons[status] || "sap-icon://information";
        },




    };
});