sap.ui.define(["vayvaFDMSCustomerUI/util/Util",
    'sap/ui/core/BusyIndicator'], function (Util,BusyIndicator) {
    "use strict"; 

    var API_BASE_URL = window.location.origin;

    return {

        getProducts: async function () {
            BusyIndicator.show()
            var response = await fetch(
                API_BASE_URL + "/api/public/products",
                {
                    method: "GET",
                    credentials: "include",
                    headers: {
                        "Content-Type": "application/json"
                    }
                }
            );

            var result = await response.json();
            BusyIndicator.hide()

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "Unable to fetch products."
                );
            }

            return result.data || {};
        },

        getImageUrl: function (path) {
            if (!path) {
                return "";
            }

            if (/^https?:\/\//i.test(path)) {
                return path;
            }

            var cleanPath = String(path).replace(/^\/+/, "");

            return API_BASE_URL + "/" + cleanPath;
        }
    };
});
