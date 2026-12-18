
sap.ui.define([
    "./BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "vayvaFDMSStaffUI/service/userLoginCreateServices"
], function (BaseController,
    Controller,
    MessageToast,
    MessageBox,
    UserServices
) {
    "use strict";

    return BaseController.extend("vayvaFDMSStaffUI.controller.Login", {

        onInit: function () {
            var oRouter = this.getOwnerComponent().getRouter();		
            oRouter.getRoute("home").attachPatternMatched(this._onRouteMatched, this);
        },
        _onRouteMatched:function(oEvent){
            this.userData=this.getSession();
            if(this.userData && this.userData.user && this.userData.user.role){
                this._updateLoginUI(true,this.userData.user.role);
                this.getOwnerComponent().getRouter().navTo(this.userData.user.role);
            }else{
                this._updateLoginUI(false,"");
            }
            // console.log("Session Data:", this.userData);

            // MessageBox.error(
			// 	"Application access will remain unavailable from 15 December until the license key is registered and activated..\n\n" +
			// 	"Please complete the license activation to continue using the application.",
			// 	{
			// 		title: "⚠️ ATTENTION! LICENSE ACTIVATION PENDING",
			// 		actions: [MessageBox.Action.OK],
			// 		emphasizedAction: MessageBox.Action.OK
			// 	}
			// );
            
        },


        _updateLoginUI: function (bLoggedIn, role) {

            var ovayvaStaffAddState = this.getOwnerComponent()
                .getModel("vayvaStaffAddState");

            if (ovayvaStaffAddState) {
                ovayvaStaffAddState.setProperty("/isLoggedIn", bLoggedIn);
                ovayvaStaffAddState.setProperty("/role", role || "");
            }
            ovayvaStaffAddState.refresh()

        },


        // =====================================
        // COMMON HELPERS
        // =====================================

        _get: function (id) {
            return this.byId(id);
        },

        _value: function (id) {
            return String(this._get(id).getValue() || "").trim();
        },

        _call: async function (api, params) {


            try {
                const response = await UserServices.execute(api, params);

                if (!response || typeof response.success !== "boolean") {
                    throw new Error("Invalid server response");
                }

                return response;

            } catch (error) {

                console.error("Authentication Error:", error);

                return {
                    success: false,
                    message: error.message || "Server connection failed"
                };
            }
        },

        _showResult: function (response) {
            if (response.success) {
                MessageToast.show(response.message || "Successful");
            } else {
                MessageBox.error(response.message || "Something went wrong");
            }
        },


        // =====================================
        // LOGIN
        // POST /api/auth/login
        // =====================================

        onLogin: async function () {
            const identifier = this._value("loginId");
            const password = this._get("password").getValue();

            if (!identifier || !password) {
                MessageBox.warning(
                    "Enter your mobile number/email and password."
                );

                this._updateLoginUI(false,"");
                return;
            }

            const button = this._get("loginButton");
            button.setEnabled(false);
            button.setText("Logging in...");

            try {
                const response = await this._call("LOGIN", {
                    identifier: identifier,
                    password: password
                });

                if (!response.success) {
                    this._showResult(response);

                    this._updateLoginUI(false,"");
                    return;
                }


                const data = response.data;

                this.setSession(data);
                const user = data.user;
                this._updateLoginUI(true, user.role);

                MessageToast.show("Welcome " + user.full_name);



                let ORouter = this.getOwnerComponent().getRouter();
                switch (user.role) {
                    case "admin":
                        ORouter.navTo("admin");
                        break;
                    case "delivery":
                        ORouter.navTo("delivery");
                        break;
                    case "manager":
                        ORouter.navTo("manager");
                        break;
                    default:
                        MessageBox.error("Invalid user role");
                        break;
                }



            } finally {
                button.setEnabled(true);
                button.setText("Login");
            }
        },


        // =====================================
        // FORGOT PASSWORD
        // =====================================

        onForgotPassword: function () {
            MessageBox.warning(
                "Please contact your administrator to reset your account password.",
                {
                    title: "Forgot Password",
                    actions: [MessageBox.Action.OK],
                    emphasizedAction: MessageBox.Action.OK
                }
            );
        },
        admin:function(){
            this._get("loginId").setValue("CUS1795606240684");
            this._get("password").setValue("Welcome@123");

            // this.getOwnerComponent().getRouter().navTo("admin");
        },
        delivery:function(){
            this._get("loginId").setValue("CUS1795783306441");
            this._get("password").setValue("12345678");

            //this.getOwnerComponent().getRouter().navTo("manager");
        },
        manager:function(){
            this._get("loginId").setValue("CUS1795764681363");
            this._get("password").setValue("Welcome@123");

            //this.getOwnerComponent().getRouter().navTo("delivery");
        }



    });
});
