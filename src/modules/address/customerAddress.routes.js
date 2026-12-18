
const express = require("express");
const controller = require("./address.controller");

const router = express.Router();
 

router.get("/", controller.list);
router.get("/:id", controller.getById);
router.get("/:id/addresses", controller.getAddresses);

router.post("/:id/addresses", controller.createAddress);
router.put("/:id/addresses/:addressId", controller.updateAddress);
router.patch("/:id/addresses/:addressId/default", controller.setDefaultAddress);
router.delete("/:id/addresses/:addressId", controller.deleteAddress);

router.patch("/:id/status", controller.updateStatus);

router.delete("/:id/addresses/:addressId",controller.deleteAddress);
router.get("/:id/default-address", controller.getCustomerDefaultAddress);
module.exports = router;
