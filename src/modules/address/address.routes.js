
const express = require("express");
const controller = require("./address.controller");

const router = express.Router();

const requireAdmin = (req, res, next) => {
    const role = req.user?.user_role || req.user?.role;

    if (role !== "admin") {
        return res.status(403).json({
            success: false,
            message: "Admin access required"
        });
    }

    next();
};

router.use(requireAdmin);

router.get("/", controller.list);
router.get("/:id", controller.getById);
router.get("/:id/addresses", controller.getAddresses);

router.post("/:id/addresses", controller.createAddress);
router.put("/:id/addresses/:addressId", controller.updateAddress);
router.patch("/:id/addresses/:addressId/default", controller.setDefaultAddress);
router.delete("/:id/addresses/:addressId", controller.deleteAddress);

router.patch("/:id/status", controller.updateStatus);

router.delete("/:id/addresses/:addressId",controller.deleteAddress);

module.exports = router;
