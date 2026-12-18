sap.ui.define(["vayvaFDMSCustomerUI/util/Util",
    'sap/ui/core/BusyIndicator'], function (Util,BusyIndicator) {
    "use strict";
    return {
        getHome: async function () {
            BusyIndicator.show();
            const response = await fetch(Util.API.PUBLIC_HOME, {
                method: "GET",
                credentials: "include",
                headers: { "Accept": "application/json" }
            });
            let payload = {};
            try { payload = await response.json(); } catch (e) {BusyIndicator.hide();}
            BusyIndicator.hide();
            if (!response.ok || payload.success === false) {
                throw new Error(payload.message || "Could not load homepage information.");
            }
            return payload.data || {};
        }
    };
});