
sap.ui.define([
    "./BaseController",
    "sap/ui/core/mvc/Controller",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "vayvaFDMSCustomerUI/service/userLoginCreateServices"
], function (BaseController,
    Controller,
    MessageToast,
    MessageBox,
    UserServices
) {
    "use strict";

    return BaseController.extend("vayvaFDMSCustomerUI.controller.Login", {

        onInit: function () {
            this._forgotResetToken = "";
            this._mobileVerified = false;
            this._signupVerifiedMobile = "";
            this._forgotVerifiedMobile = "";
            this._forgotOTPVerified = false;
            this._resetToken = "";
        },

        _updateLoginUI: function (bLoggedIn) {

            var oAppState = this.getOwnerComponent()
                .getModel("appState");

            if (oAppState) {
                oAppState.setProperty("/isLoggedIn", bLoggedIn);
            }
            oAppState.refresh()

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

        _showSection: function (section) {
            this._get("loginSection").setVisible(section === "login");
            this._get("forgotSection").setVisible(section === "forgot");
            this._get("signupSection").setVisible(section === "signup");
        },

        _clearSignupVerification: function () {
            this._mobileVerified = false;
            this._signupVerifiedMobile = "";

            this._get("mobileVerifiedStatus").setVisible(false);
            this._get("otpSection").setVisible(false);
            this._get("signupButton").setEnabled(true);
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

                this._updateLoginUI(false);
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

                    this._updateLoginUI(false);
                    return;
                }

                this._updateLoginUI(true);

                const data = response.data;

                this.setSession(data);
                const user = data.user;

                MessageToast.show("Welcome " + user.full_name);



                let ORouter = this.getOwnerComponent().getRouter();
                switch (user.role) {
                    case "admin":
                        ORouter.navTo("adminDashboard");
                        break;
                    case "customer":
                        ORouter.navTo("home");
                        break;
                    case "delivery":
                        ORouter.navTo("DeliveryDashboard");
                        break;
                    case "manager":
                        ORouter.navTo("ManagerDashboard");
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
        // OPEN SIGNUP
        // =====================================

        onCreateAccount: function () {
            this._showSection("signup");
        },

        // =====================================
        // MOBILE CHANGE
        // =====================================

        onMobileChange: function () {
            this._clearSignupVerification();
        },

        // =====================================
        // SIGNUP SEND OTP
        // POST /api/auth/send-otp
        // =====================================

        onSendOTP: async function () {
            const mobile = this._value("signupMobile");

            if (!/^[0-9]{10,15}$/.test(mobile)) {
                MessageBox.warning("Enter a valid mobile number.");
                return;
            }

            const button = this._get("verifyMobileButton");
            button.setEnabled(false);

            try {
                const response = await this._call("SEND_SIGNUP_OTP", {
                    mobile: mobile,
                    purpose: "registration"
                });

                if (!response.success) {
                    this._showResult(response);
                    return;
                }

                // this._get("otpSection").setVisible(true);
                // this._get("signupOTP").setValue("");
                this.onVerifyOTP()
                // MessageToast.show(
                //     response.message || "OTP sent successfully."
                // );

            } finally {
                button.setEnabled(true);
            }
        },

        // =====================================
        // VERIFY SIGNUP OTP
        // POST /api/auth/verify-otp
        // =====================================

        onVerifyOTP: async function () {
            const mobile = this._value("signupMobile");
            const otp = "123123";//this._value("signupOTP");

            if (!/^[0-9]{6}$/.test(otp)) {
                MessageBox.warning("Enter a valid 6-digit OTP.");
                return;
            }

            const response = await this._call("VERIFY_SIGNUP_OTP", {
                mobile: mobile,
                otp: otp,
                purpose: "registration"
            });

            if (!response.success || response.verified === false) {
                this._showResult(response);
                return;
            }

            this._mobileVerified = true;
            this._signupVerifiedMobile = mobile;

            this._get("mobileVerifiedStatus").setVisible(true);

            this._get("signupButton").setEnabled(
                true
            );
            // console.log("Sin up complete -"+ this._isSignupValid())

            MessageToast.show("Mobile number verified successfully.");
        },

        // =====================================
        // SIGNUP VALIDATION
        // =====================================

        _isSignupValid: function () {
            const name = this._value("signupName");
            const mobile = this._value("signupMobile");
            const email = this._value("signupEmail");

            const password = this._get("signupPassword").getValue();
            const confirm = this._get("confirmPassword").getValue();

            return name.length >= 2 &&
                /^[0-9]{10,15}$/.test(mobile) &&
                password.length >= 8 &&
                password.length <= 128 &&
                password === confirm &&
                this._mobileVerified &&
                this._signupVerifiedMobile === mobile;
        },

        // =====================================
        // SIGNUP
        // POST /api/auth/signup
        // =====================================
        _isSignupValidValidation: function () {
    const name = this._value("signupName").trim();
    const mobile = this._value("signupMobile").trim();
    const email = this._value("signupEmail").trim();

    const password = this._get("signupPassword").getValue();
    const confirm = this._get("confirmPassword").getValue();

    // Name validation
    if (!name) {
        MessageBox.warning("Please enter your name.");
        return false;
    }

    if (name.length < 2) {
        MessageBox.warning("Name must contain at least 2 characters.");
        return false;
    }

    // Mobile validation
    if (!mobile) {
        MessageBox.warning("Please enter your mobile number.");
        return false;
    }

    if (!/^[0-9]{10}$/.test(mobile)) {
        MessageBox.warning("Mobile number must contain exactly 10 digits.");
        return false;
    }

    // Email validation
    // if (!email) {
    //     MessageBox.warning("Please enter your email address.");
    //     return false;
    // }

    // if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    //     MessageBox.warning("Please enter a valid email address.");
    //     return false;
    // }

    // Password validation
    if (!password) {
        MessageBox.warning("Please enter your password.");
        return false;
    }

    if (password.length < 8) {
        MessageBox.warning("Password must contain at least 8 characters.");
        return false;
    }

    if (password.length > 128) {
        MessageBox.warning("Password cannot exceed 128 characters.");
        return false;
    }

    // Confirm password validation
    if (!confirm) {
        MessageBox.warning("Please confirm your password.");
        return false;
    }

    if (password !== confirm) {
        MessageBox.warning("Password and confirm password do not match.");
        return false;
    }
 

    return true;
},

// =====================================
// SIGNUP
// POST /api/auth/signup
// =====================================

onSignup: async function () {
    if (!this._isSignupValidValidation()) {
        return;
    }
    // await this.onSendOTP();
    // await this.onVerifyOTP();
 

            const button = this._get("signupButton");
            button.setEnabled(true);
            button.setText("Creating Account...");

            try {
                const response = await this._call("REGISTER", {
                    full_name: this._value("signupName"),
                    mobile: this._value("signupMobile"),
                    email: this._value("signupEmail"),
                    password: this._get("signupPassword").getValue()
                });

                if (!response.success) {
                    this._showResult(response);
                    return;
                }

                MessageBox.success(
                    "Your account has been created successfully.",
                    {
                        onClose: function () {
                            this._clearSignupVerification();

                            this._get("loginId").setValue(
                                this._value("signupMobile")
                            );

                            this._get("password").setValue("");
                            this._get("signupPassword").setValue("");
                            this._get("confirmPassword").setValue("");

                            this._showSection("login");
                        }.bind(this)
                    }
                );

            } finally {
                button.setText("Create Account");
                button.setEnabled(this._isSignupValid());
            }
        },

        // =====================================
        // FORGOT PASSWORD
        // =====================================

        onForgotPassword: function () {
            this._get("forgotOTPSection").setVisible(false);
            this._get("resetPasswordSection").setVisible(false);

            this._get("forgotMobile").setValue("");
            this._get("forgotOTP").setValue("");
            this._get("forgotNewPassword").setValue("");
            this._get("forgotConfirmPassword").setValue("");

            this._forgotVerifiedMobile = "";
            this._forgotOTPVerified = false;
            this._resetToken = "";

            this._showSection("forgot");
        },

        // =====================================
        // FORGOT SEND OTP
        // POST /api/auth/forgot-password/send-otp
        // =====================================

        onForgotSendOTP: async function () {
            const mobile = this._value("forgotMobile");

            if (!/^[0-9]{10,15}$/.test(mobile)) {
                MessageBox.warning("Enter a valid mobile number.");
                return;
            }

            const response = await this._call("SEND_FORGOT_OTP", {
                mobile: mobile
            });

            if (!response.success) {
                this._showResult(response);
                return;
            }

            this._forgotVerifiedMobile = mobile;
            this._forgotOTPVerified = false;
            this._resetToken = "";

            this._get("forgotOTPSection").setVisible(true);
            this._get("resetPasswordSection").setVisible(false);

            // MessageToast.show(
            //     response.message || "OTP sent successfully."
            // );
            MessageToast.show( "OTP service is temporarily unavailable. Please use this temporary OTP: 123123" );
        },

        // =====================================
        // FORGOT VERIFY OTP
        // POST /api/auth/forgot-password/verify-otp
        // =====================================

        onForgotVerifyOTP: async function () {
            const mobile = this._value("forgotMobile");
            const otp = this._value("forgotOTP");

            if (mobile !== this._forgotVerifiedMobile) {
                MessageBox.warning(
                    "Mobile number changed. Request a new OTP."
                );
                return;
            }

            if (!/^[0-9]{6}$/.test(otp)) {
                MessageBox.warning("Enter a valid 6-digit OTP.");
                return;
            }

            const response = await this._call("VERIFY_FORGOT_OTP", {
                mobile: mobile,
                otp: otp
            });

            if (!response.success || !response.resetToken) {
                this._showResult(response);
                return;
            }

            this._resetToken = response.resetToken;
            this._forgotOTPVerified = true;
            this._forgotResetToken = response.resetToken;

            this._get("resetPasswordSection").setVisible(true);

            MessageToast.show("OTP verified successfully.");
        },

        // =====================================
        // RESET PASSWORD
        // POST /api/auth/forgot-password/reset
        // =====================================

        onUpdatePassword: async function () {

            if (!this._forgotOTPVerified || !this._resetToken) {
                MessageBox.warning("Verify OTP first.");
                return;
            }

            if (this._value("forgotMobile") !== this._forgotVerifiedMobile) {
                MessageBox.warning(
                    "Mobile number changed. Restart verification."
                );
                return;
            }


            const password = this._get("forgotNewPassword").getValue();
            const confirm = this._get("forgotConfirmPassword").getValue();

            if (password.length < 8 || password.length > 128) {
                MessageBox.warning(
                    "Password must contain 8 to 128 characters."
                );
                return;
            }

            if (password !== confirm) {
                MessageBox.warning("Passwords do not match.");
                return;
            }

            const response = await this._call("RESET_PASSWORD", {
                resetToken: this._forgotResetToken,
                new_password: password
            });
            this._forgotResetToken = "";

            if (!response.success) {
                this._showResult(response);
                return;
            }

            MessageBox.success(
                "Password updated successfully. Please login again.",
                {
                    onClose: function () {
                        this._get("loginId").setValue(
                            this._forgotVerifiedMobile
                        );

                        this._get("password").setValue("");
                        this._get("forgotNewPassword").setValue("");
                        this._get("forgotConfirmPassword").setValue("");

                        this._forgotOTPVerified = false;
                        this._forgotVerifiedMobile = "";
                        this._resetToken = "";

                        this._showSection("login");
                    }.bind(this)
                }
            );
        },

        // =====================================
        // BACK TO LOGIN
        // =====================================

        onBackToLogin: function () {
            this._showSection("login");
        },

        // =====================================
        // SIGNUP FIELD CHANGE
        // =====================================

        onSignupFieldChange: function () {
            this._get("signupButton").setEnabled(
                true
            );
        },

        // ===================================== this._isSignupValid()
        // LOGOUT
        // =====================================

        onLogout: async function () {
            const response = await this._call("LOGOUT", {});

            if (!response.success) {
                this._showResult(response);
                return;
            }

            sessionStorage.removeItem("VAYVA_USER");

            this.getOwnerComponent()
                .getRouter()
                .navTo("Login");
        },
        _togglePasswordVisibility: function (oEvent, sInputId) {
            const oInput = this.byId(sInputId);
            const oButton = oEvent.getSource();

            const bShow = oInput.getType() === "Password";

            oInput.setType(bShow ? "Text" : "Password");

            oButton.setIcon(
                bShow ? "sap-icon://hide" : "sap-icon://show"
            );
        },

        onTogglePassword: function (oEvent) {
            this._togglePasswordVisibility(oEvent, "password");
        },

        onToggleForgotNewPassword: function (oEvent) {
            this._togglePasswordVisibility(oEvent, "forgotNewPassword");
        },
        onToggleforgotConfirmPassword: function (oEvent) {
            this._togglePasswordVisibility(oEvent, "forgotConfirmPassword");
        },
        onTogglesignupPassword: function (oEvent) {
            this._togglePasswordVisibility(oEvent, "signupPassword");
        },
        onToggleconfirmPassword: function (oEvent) {
            this._togglePasswordVisibility(oEvent, "confirmPassword");
        },


    });
});
