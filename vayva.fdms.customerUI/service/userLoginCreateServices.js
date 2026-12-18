sap.ui.define(["vayvaFDMSCustomerUI/util/Util",
    'sap/ui/core/BusyIndicator'], function (Util,BusyIndicator) {
    "use strict";

    const BASE_URL = "/api/auth";

    const ENDPOINTS = {
        LOGIN: "/login",
        REGISTER: "/signup",
        SEND_SIGNUP_OTP: "/send-otp",
        VERIFY_SIGNUP_OTP: "/verify-otp",
        SEND_FORGOT_OTP: "/forgot-password/send-otp",
        VERIFY_FORGOT_OTP: "/forgot-password/verify-otp",
        RESET_PASSWORD: "/forgot-password/reset",
        LOGOUT: "/logout",
        ME: "/me"
    };

    async function execute(api, params) {
        
        const endpoint = ENDPOINTS[api];

        if (!endpoint) {
            return {
                success: false,
                message: "Invalid authentication API: " + api
            };
        }
BusyIndicator.show()
        try {
            const response = await fetch(BASE_URL + endpoint, {
                method: "POST",
                credentials: "include",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(params || {})
            });

            const result = await response.json();
             BusyIndicator.hide()

            if (!response.ok) {
                return {
                    success: false,
                    message: result.message || "Request failed",
                    errors: result.errors || []
                };
            }

            return result;

        } catch (error) {
             BusyIndicator.hide()
            console.error("Authentication API Error:", error);

            return {
                success: false,
                message: "Unable to connect to the server. Please try again."
            };
        }
    }

    return {
        execute: execute
    };
});
