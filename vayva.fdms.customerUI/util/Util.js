sap.ui.define([], function () {
    "use strict";
    return {
        APP_NAME: "VAYVA FDMS",
        APP_DESCRIPTION: "Fresh dairy products. Convenient ordering. Reliable delivery.",
        APP_TAGLINE: "Freshness Delivered Daily",
        APP_WELCOME: "Welcome to VAYVA",
        APP_HERO_DESCRIPTION: "Order fresh dairy essentials from your local VAYVA store.",
        API: {
            PUBLIC_HOME: "/api/public/home",
            LOGIN: "/api/auth/login"
        },
        formatCurrency: function (value) {
            var n = Number(value || 0);
            return new Intl.NumberFormat("en-IN", {
                style: "currency", currency: "INR", maximumFractionDigits: 2
            }).format(n);
        },
        settingEnabled: function (value) {
            return Number(value) === 1 || value === true;
        }
    };
});