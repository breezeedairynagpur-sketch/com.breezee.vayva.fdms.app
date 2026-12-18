
const express = require("express");
const router = express.Router();

const controller = require("./publicHome.controller");

router.get("/", controller.getPublicHomeData);

module.exports = router;
