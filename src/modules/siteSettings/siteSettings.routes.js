
const express = require("express");
const router = express.Router();

const controller = require("./siteSettings.controller");

// IMPORTANT:
// Add your existing authentication middleware here.
// The middleware must populate req.user with the verified user.
// If it also has an admin-role middleware, use it here.

router.get("/settings", controller.getSettings);
router.put("/settings", controller.updateSettings);

router.get("/pincodes", controller.getPincodes);
router.post("/pincodes", controller.createPincode);
router.put("/pincodes/:id", controller.updatePincode);
router.patch("/pincodes/:id/status", controller.updatePincodeStatus);
router.delete("/pincodes/:id", controller.deletePincode);

router.get("/stores", controller.getStores);
router.post("/stores", controller.createStore);
router.put("/stores/:id", controller.updateStore);
router.patch("/stores/:id/status", controller.updateStoreStatus);
router.patch("/stores/:id/default", controller.setDefaultStore);
router.delete("/stores/:id", controller.deleteStore);

module.exports = router;
