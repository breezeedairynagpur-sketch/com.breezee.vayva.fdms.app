sap.ui.define([], function () {
    "use strict";

    // Change this if your backend base URL differs
    var BASE_URL = "/api/orders";

    return {

        // GET ALL MANAGER ORDERS
        getOrders: function () {
            
            return fetch(BASE_URL + "/manager/getAllOrders", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({})
            })
            .then(function (response) {

                if (!response.ok) {
                    throw new Error("Failed to fetch manager orders");
                }

                return response.json();
            })
            .then(function (data) {

                console.log("Manager orders API response:", data);
                data = data.data || data; // Adjust this line based on your actual API response structure
                // Adjust this mapping according to your actual API response
                // if (Array.isArray(data)) {
                //     return data;
                // }

                // if (data && Array.isArray(data.data)) {
                //     return data;
                // }

                // if (data && Array.isArray(data.orders)) {
                    return data;
                // }

                // return [];
            });
        },



        
updateOrderStatus: function (oPayload) {

    return fetch("/api/orders/manager/orders/update-status", {
        method: "PUT",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(oPayload)
    }).then(function (response) {

        return response.json().then(function (data) {

            if (!response.ok) {
                throw new Error(
                    data.message || "Status update failed."
                );
            }

            return data;
        });
    });
},

assignDeliveryPerson: function (oPayload) {

    return fetch("/api/orders/manager/orders/assign-delivery", {
        method: "PUT",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(oPayload)
    }).then(function (response) {

        return response.json().then(function (data) {

            if (!response.ok) {
                throw new Error(
                    data.message || "Delivery assignment failed."
                );
            }

            return data;
        });
    });
}

    };
});