sap.ui.define([], function () {
    "use strict";

    return {
        formatDate: function (sDate) {
            if (!sDate) {
                return "";
            }

            var oDate = new Date(sDate);

           return oDate.toLocaleString("en-GB", {
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
                hour12: true
            });
        },
        formatOrderPageDeliveryDate: function (status, deliveryDate, expectedDate) {
            const  x= function(value) {
    if (!value) return "";

    const date = new Date(value);

    if (isNaN(date.getTime())) return "";

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    }); 
}
    if (status === "Delivered") {
        return "Delivered on " + x(deliveryDate);
    }

    return "Expected: " + x(expectedDate);
},
          formatDateText: function (value) {
    if (!value) return "";

    const date = new Date(value);

    if (isNaN(date.getTime())) return "";

    return date.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
},
        formatDateTime: function (value) {
    if (!value) return "";

    const date = new Date(value);

    if (isNaN(date.getTime())) return "";

    return date.toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true
    });
},
         formatOrderStatus: function (sStatus) {
            if (!sStatus) return "Unknown";

            var mStatus = {
                order_placed: "Order Placed",
                payment_pending: "Payment Pending",
                payment_failed: "Payment Failed",
                confirmed: "Confirmed",
                rejected: "Rejected",
                processing: "Processing",
                ready_for_dispatch: "Ready for Dispatch",
                assigned: "Assigned",
                accepted: "Accepted",
                picked_up: "Picked Up",
                out_for_delivery: "Out for Delivery",
                delivery_attempted: "Delivery Attempted",
                rescheduled: "Rescheduled",
                cancelled: "Cancelled",
                refund_initiated: "Refund Initiated",
                refunded: "Refunded"
            };

            return mStatus[sStatus] ||
                sStatus.replace(/_/g, " ").replace(/\b\w/g, function (c) {
                    return c.toUpperCase();
                });
        },

        // ORDER STATUS COLOR
        formatOrderStatusState: function (sStatus) {

            var mState = {
                order_placed: "Warning",
                payment_pending: "Warning",
                payment_failed: "Error",
                confirmed: "Success",
                rejected: "Error",
                processing: "Information",
                ready_for_dispatch: "Success",
                assigned: "Information",
                accepted: "Information",
                picked_up: "Information",
                out_for_delivery: "Information",
                delivery_attempted: "Warning",
                rescheduled: "Warning",
                cancelled: "Error",
                refund_initiated: "Warning",
                refunded: "Success",
                delivered: "Success"
            };

            return mState[sStatus] || "None";
        },

        // PAYMENT STATUS TEXT
        formatPaymentStatus: function (sStatus) {

            var mStatus = {
                pending: "Pending",
                initiated: "Initiated",
                paid: "Paid",
                failed: "Failed",
                cancelled: "Cancelled",
                partially_refunded: "Partially Refunded",
                refunded: "Refunded"
            };

            return mStatus[sStatus] || sStatus || "Unknown";
        },

        // PAYMENT STATUS COLOR
        formatPaymentStatusState: function (sStatus) {

            var mState = {
                pending: "Warning",
                initiated: "Information",
                paid: "Success",
                failed: "Error",
                cancelled: "Error",
                partially_refunded: "Warning",
                refunded: "Success"
            };

            return mState[sStatus] || "None";
        },

        // PAYMENT METHOD
        formatPaymentMethod: function (sMethod) {

            var mMethod = {
                cod: "COD",
                online: "Online"
            };

            return mMethod[sMethod] || sMethod || "Unknown";
        },
        formatPaymentMethodFullText: function (sMethod) {

            var mMethod = {
                cod: "Cash On Delivery",
                online: "Online"
            };

            return mMethod[sMethod] || sMethod || "Unknown";
        },

        formatPaymentCollectionStatus: function (sStatus) {

    var mStatus = {
        not_applicable: "Not Applicable",
        pending_collection: "Pending Collection",
        collected: "Collected",
        partially_collected: "Partially Collected",
        collection_disputed: "Collection Disputed",
        settlement_pending: "Settlement Pending",
        settled: "Settled"
    };

    return mStatus[sStatus] || sStatus || "Unknown";
},

    };
});