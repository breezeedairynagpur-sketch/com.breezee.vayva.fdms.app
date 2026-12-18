
sap.ui.define([], function () {
    "use strict";

    const BASE_URL = "/api/auth";

    const ENDPOINTS = {
        LOGIN: "/staff-login",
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

            if (!response.ok) {
                return {
                    success: false,
                    message: result.message || "Request failed",
                    errors: result.errors || []
                };
            }

            return result;

        } catch (error) {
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
