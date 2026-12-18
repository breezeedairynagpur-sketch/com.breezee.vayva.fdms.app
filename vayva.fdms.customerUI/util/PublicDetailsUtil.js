
sap.ui.define([], function () {
    "use strict";

    var DEFAULTS = {
        app_name: "Breezee Dairy Farms",
        app_logo: "",
        app_description: "Pure dairy products crafted with tradition and care.",
        app_tagline: "Experience the Taste of Pure Tradition",
        hero_title: "100% Pure Butter",
        hero_description: "Experience the Taste of Pure Tradition",
        hero_sub_description: "At Breezee Dairy Farm, we believe quality should be transparent.",
        company_name: "Breezee Dairy Farm",
        established_year: "1950",
        years_of_trust: "75+ Years",
        address: "80, Marapalam Road, K.A.S Nagar, Karungalpalayam, Erode - 638003",
        phone: "+91 70101 32423",
        email: "breezeedairyfarm@gmail.com",
        developer_name: "Vayva",
        footer_text: "Breezee Dairy Farm • Since 1950"
    };

    return {

        getDefaults: function () {
            return Object.assign({}, DEFAULTS);
        },

        getValue: function (settings, key) {
            if (
                settings &&
                settings[key] !== undefined &&
                settings[key] !== null &&
                settings[key] !== ""
            ) {
                return settings[key];
            }

            return DEFAULTS[key] !== undefined
                ? DEFAULTS[key]
                : "";
        },

        getDetails: function (settings) {
            settings = settings || {};

            var result = {};

            Object.keys(DEFAULTS).forEach(function (key) {
                result[key] = this.getValue(settings, key);
            }, this);

            return result;
        },

        settingEnabled: function (value) {
            return value === true ||
                value === 1 ||
                value === "1" ||
                value === "true";
        },

        formatCurrency: function (value) {
            var amount = Number(value || 0);

            return amount.toLocaleString("en-IN", {
                style: "currency",
                currency: "INR",
                maximumFractionDigits: 2
            });
        }
    };
});
