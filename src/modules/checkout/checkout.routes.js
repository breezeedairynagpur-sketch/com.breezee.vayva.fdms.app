const express = require("express");
const router = express.Router();

const controller = require("./checkout.controller");

router.post("/getCheckoutItems", controller.getCheckoutItems);

module.exports = router;