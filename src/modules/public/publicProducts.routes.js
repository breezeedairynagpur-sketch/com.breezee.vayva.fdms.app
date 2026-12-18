const express = require("express");
const router = express.Router();

const controller = require("./publicProducts.controller");

// GET all active products
// GET /api/public/products
router.get("/", controller.getAllPublicProducts);

// GET single active product
// GET /api/public/products/:id
router.get("/:id", controller.getPublicProductById);

module.exports = router;