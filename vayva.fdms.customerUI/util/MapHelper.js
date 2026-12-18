
sap.ui.define([
    "sap/m/MessageToast",
    "sap/m/MessageBox"
], function (MessageToast, MessageBox) {
    "use strict";

    var MapHelper = {

        _map: null,
        _marker: null,
        _dialog: null,
        _selectedLocation: null,

        // =====================================
        // GET CURRENT GPS LOCATION
        // =====================================

        getCurrentLocation: function (fnSuccess, fnError) {

            if (!navigator.geolocation) {
                MessageBox.error("GPS is not supported by this browser.");
                return;
            }

            MessageToast.show("Detecting your location...");

            navigator.geolocation.getCurrentPosition(
                function (oPosition) {

                    fnSuccess({
                        latitude: oPosition.coords.latitude,
                        longitude: oPosition.coords.longitude,
                        accuracy: oPosition.coords.accuracy,
                        source: "gps"
                    });

                },
                function (oError) {

                    if (fnError) {
                        fnError(oError);
                    }

                },
                {
                    enableHighAccuracy: true,
                    timeout: 20000,
                    maximumAge: 0
                }
            );
        },

        // =====================================
        // REVERSE GEOCODING
        // =====================================

        reverseGeocode: async function (fLatitude, fLongitude) {

            var sUrl =
                "https://nominatim.openstreetmap.org/reverse" +
                "?format=jsonv2" +
                "&lat=" + encodeURIComponent(fLatitude) +
                "&lon=" + encodeURIComponent(fLongitude) +
                "&addressdetails=1";

            var oResponse = await fetch(sUrl, {
                headers: {
                    "Accept": "application/json"
                }
            });

            if (!oResponse.ok) {
                throw new Error("Address lookup failed");
            }

            return await oResponse.json();
        },

        // =====================================
        // FORMAT ADDRESS
        // =====================================

        formatAddress: function (oResult) {

            var oAddress = oResult.address || {};

            var sAddressLine1 = [
                oAddress.house_number,
                oAddress.building || oAddress.apartment,
                oAddress.road ||
                oAddress.pedestrian ||
                oAddress.footway
            ].filter(Boolean).join(", ");

            return {

                address_line1: sAddressLine1 || oResult.name || "",

                address_line2:
                    oAddress.suburb ||
                    oAddress.neighbourhood ||
                    oAddress.residential ||
                    oAddress.village ||
                    "",

                landmark: "",

                city:
                    oAddress.city ||
                    oAddress.town ||
                    oAddress.village ||
                    oAddress.municipality ||
                    "",

                state: oAddress.state || "",

                country: oAddress.country || "",

                pincode: oAddress.postcode || ""

            };
        },

        // =====================================
        // PREPARE LOCATION DATA
        // =====================================

        getLocationData: function (
            fLatitude,
            fLongitude,
            fAccuracy,
            sSource
        ) {

            return {

                latitude: String(fLatitude),

                longitude: String(fLongitude),

                map_location_url:
                    "https://www.google.com/maps?q=" +
                    fLatitude + "," + fLongitude,

                location_accuracy_meters: String(fAccuracy || 0),

                location_captured_at: new Date().toISOString(),

                location_source: sSource || "gps"

            };
        },

        // =====================================
        // OPEN DELIVERY MAP DIALOG
        // =====================================

        openDeliveryMap: function (
            fLatitude,
            fLongitude,
            fAccuracy,
            sSource,
            fnConfirm
        ) {

            var that = this;

            if (typeof L === "undefined") {
                MessageBox.error("Leaflet map library is not loaded.");
                return;
            }

            var sMapId = "deliveryMap_" + Date.now();

            var oMapContainer = new sap.ui.core.HTML({
                content:
                    '<div id="' + sMapId +
                    '" class="deliveryMap"></div>'
            });

            var oInfo = new sap.m.VBox({
                width: "100%",
                items: [
                    new sap.m.Text({
                        text: "Move the pin to your exact delivery location."
                    }),
                    new sap.m.Text({
                        text: "Drag the pin or tap anywhere on the map."
                    }).addStyleClass("sapUiTinyMarginTop")
                ]
            }).addStyleClass("deliveryMapInfo");

            var oDialog = new sap.m.Dialog({

                title: "Select Delivery Location",

                contentWidth: "850px",

                contentHeight: "550px",

                stretchOnPhone: true,

                verticalScrolling: true,

                horizontalScrolling: false,

                content: [
                    oInfo,
                    oMapContainer
                ],

                beginButton: new sap.m.Button({

                    text: "Confirm Location",

                    type: "Emphasized",

                    press: function () {

                        if (!that._selectedLocation) {
                            MessageToast.show("Please select a location");
                            return;
                        }

                        if (fnConfirm) {
                            fnConfirm(
                                Object.assign({}, that._selectedLocation)
                            );
                        }

                    }

                }),

                endButton: new sap.m.Button({

                    text: "Cancel",

                    press: function () {
                        oDialog.close();
                    }

                }),

                afterOpen: function () {

                    var oMapElement =
                        document.getElementById(sMapId);

                    if (!oMapElement) {
                        return;
                    }

                    var oMap = L.map(oMapElement).setView(
                        [fLatitude, fLongitude],
                        18
                    );

                    L.tileLayer(
                        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
                        {
                            maxZoom: 19,
                            attribution:
                                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                        }
                    ).addTo(oMap);

                    var oMarker = L.marker(
                        [fLatitude, fLongitude],
                        {
                            draggable: true,
                            autoPan: true
                        }
                    ).addTo(oMap);

                    oMarker.bindPopup(
                        "Your delivery location"
                    ).openPopup();

                    that._map = oMap;
                    that._marker = oMarker;

                    that._selectedLocation = {
                        latitude: fLatitude,
                        longitude: fLongitude,
                        accuracy: fAccuracy,
                        source: sSource
                    };

                    // Marker drag

                    oMarker.on("dragend", function () {

                        var oLatLng = oMarker.getLatLng();

                        that._selectedLocation = {
                            latitude: oLatLng.lat,
                            longitude: oLatLng.lng,
                            accuracy: 0,
                            source: "map_pin"
                        };

                    });

                    // Map click

                    oMap.on("click", function (oEvent) {

                        var fLat = oEvent.latlng.lat;
                        var fLng = oEvent.latlng.lng;

                        oMarker.setLatLng([fLat, fLng]);

                        that._selectedLocation = {
                            latitude: fLat,
                            longitude: fLng,
                            accuracy: 0,
                            source: "map_pin"
                        };

                    });

                    setTimeout(function () {
                        oMap.invalidateSize();
                    }, 300);

                },

                afterClose: function () {

                    if (that._map) {
                        that._map.remove();
                        that._map = null;
                        that._marker = null;
                    }

                    that._selectedLocation = null;
                    that._dialog = null;

                    oDialog.destroy();

                }

            });

            this._dialog = oDialog;

            oDialog.addStyleClass("deliveryMapDialog");

            oDialog.open();

        },

        // =====================================
        // CLOSE MAP
        // =====================================

        closeMap: function () {

            if (this._dialog) {
                this._dialog.close();
            }

        }

    };

    return MapHelper;

});
