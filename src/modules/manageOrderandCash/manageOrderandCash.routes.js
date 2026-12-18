'use strict';
const express = require('express');
const controller = require('./manageOrderandCash.controller');
const router = express.Router();

// Mount your existing authentication middleware before this router in server.js.


router.get('/delivery/assigned-all-orders', controller.listMyAllAssignedOrders);
router.get('/delivery/assigned-orders', controller.listAssignedOrders);
router.post('/assignments', controller.assignOrder);
router.patch('/assignments/:assignmentId/respond', controller.respondAssignment);
router.patch('/orders/:orderId/delivery-action', controller.deliveryAction);
router.post('/orders/:orderId/cod-collection', controller.recordCOD);
router.post('/settlements', controller.createSettlement);
router.patch('/settlements/:settlementId/confirm', controller.confirmSettlement);
router.get('/settlements', controller.listSettlements);
router.get('/orders/:orderId/history', controller.orderHistory);
router.get('/users/role/:role', controller.usersByRole);
router.patch('/orders/:orderId/status', controller.updateStatus);

router.get('/delivery/cod-collections', controller.listMyCODCollections);
router.get(
  "/collections/available-for-manager-settlement",
  controller.getAvailableCollectionsForManager
);
router.get('/admins', controller.getAdmins);

router.get(
  "/history",
  controller.getManagerCashHistory
);





const deliveryPersonsController = require(
    "./deliveryPersons.controller"
);

router.get(
    "/delivery-persons",
    deliveryPersonsController.getDeliveryPersons
);

router.get(
    "/delivery-persons/:deliveryPersonId/details",
    deliveryPersonsController.getDeliveryPersonDetails
);

router.post(
    '/delivery-history',
    controller.getDeliveryHistoryByPerson
);


router.get(
    "/delivery/dashboard",
    controller.getDeliveryDashboard
);


router.get(
    "/manager/dashboard",
    controller.getManagerDashboard
);

router.get(
    "/admin/dashboard",
    controller.getAdminDashboard
);

router.get(
    "/admin/delivery-persons",
    controller.getAdminDeliveryPersons
);

router.get(
    "/admin/delivery-persons/:id",
    controller.getAdminDeliveryPersonDetails
);
router.get(
    "/admin/manager-persons",
    controller.getAdminManagerPersons
);

router.get(
    "/admin/manager-persons/:id",
    controller.getAdminManagerPersonDetails
);

router.get(
    '/admin/orders',
    controller.getAdminOrders
);

router.get(
    '/admin/orders/:id',
    controller.getAdminOrderDetails
);

router.post(
    '/admin/orders/:id/cancel', 
    controller.adminCancelOrder
);

router.post(
    '/admin/orders/:id/assign',
    controller.adminAssignOrder
);

router.get(
    '/admin/delivery-exceptions', 
    controller.getAdminDeliveryExceptions
);


router.post(
    '/admin/orders/:id/cancel',
    controller.adminCancelOrder
);

router.put(
    '/admin/refunds/:refundId/status',
    controller.adminUpdateRefundStatus
);

router.get(
    '/admin/orders/:id/refunds',
    controller.getAdminOrderRefunds
);


module.exports = router;
