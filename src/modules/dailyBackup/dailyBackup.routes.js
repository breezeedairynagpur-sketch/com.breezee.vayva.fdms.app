const express = require("express");


const router = express.Router();

const {
createBackup
} = require("./dailyBackup.controller");

// Public endpoint: no authentication middleware.
router.post("/", createBackup);
router.get("/daily", createBackup);

module.exports = router;