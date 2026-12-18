'use strict';

const service = require('./manageOrderandCash.service');
const { requiredId } = require('./manageOrderandCash.validation');

// const actor = req => {
//     const u = req.query || {};

//     const id = u.id || u.user_id;
//     const role = u.role || u.user_role || u.user_role;

//     if (!id) {
//         throw Object.assign(
//             new Error('User details missing'),
//             { status: 401 }
//         );
//     }

//     return {
//         id: requiredId(id, 'user id'),
//         role
//     };
// };


const actor = req => {
    const query = req.query || {};
    const body = req.body || {};

    // GET: user information comes from query.
    // POST/PATCH: user information comes from body.userDetail.
    const user = body.userDetail || {};

    const id =
        query.id ||
        query.user_id ||
        user.id ||
        body.id ||
        body.user_id;

    const role =
        query.role ||
        query.user_role ||
        query.user_role ||
        user.role ||
        body.role;

    if (!id) {
        throw Object.assign(
            new Error("User details missing"),
            { status: 401 }
        );
    }

    return {
        id: requiredId(id, "user id"),
        role
    };
};

const wrap = fn => async (req, res) => {
    try {
        const data = await fn(req);

        res.status(200).json({
            success: true,
            data
        });

    } catch (err) {
        res.status(err.status || 500).json({
            success: false,
            message: err.message || 'Internal server error'
        });
    }
};

exports.listMyAllAssignedOrders = wrap(async req => {

    const a = actor(req);

    // console.log('Delivery user ID:', a.id);
    // console.log('Delivery user role:', a.role);
    // console.log('Filters:', req.query);

    return service.listMyAllAssignedOrders(a.id, req.query);
});
exports.listAssignedOrders = wrap(async req => {

    const a = actor(req);

    // console.log('Delivery user ID:', a.id);
    // console.log('Delivery user role:', a.role);
    // console.log('Filters:', req.query);

    return service.listMyAssignedOrders(a.id, req.query);
});

exports.assignOrder = wrap(req => {
    const a = actor(req);
    return service.assignOrder({
        ...req.body,
        assignedBy: a.id
    });
});
exports.respondAssignment = wrap(req => {
    const a = actor(req);

    return service.respondAssignment({
        assignmentId: req.params.assignmentId,
        deliveryPersonId: a.id,
        accept: req.body.accept === true,
        reason: req.body.reason
    });
});

exports.deliveryAction = wrap(req => {
    const a = actor(req);

    return service.deliveryAction({
        ...req.body,
        orderId: req.params.orderId,
        deliveryPersonId: a.id
    });
});

exports.recordCOD = wrap(req => {
    const a = actor(req);
    return service.recordCOD({
        ...req.body,
        orderId: req.params.orderId,
        deliveryPersonId: a.id
    });
});

exports.createSettlement = wrap(req => {
    const a = actor(req);
    return service.createSettlement({
        ...req.body,
        fromUserId: a.id
    });
});

exports.confirmSettlement = wrap(req => {
    const a = actor(req);
    return service.confirmSettlement({
        ...req.body,
        settlementId: req.params.settlementId,
        receiverId: a.id
    });
});

exports.listSettlements = wrap(req => {
    const a = actor(req);
    return service.getSettlementList(a.id, a.role);
});

exports.orderHistory = wrap(req => {
    actor(req);
    return service.getOrderHistory(req.params.orderId);
});

exports.usersByRole = wrap(req => {
    actor(req);
    return service.getUsersByRole(req.params.role);
});

exports.updateStatus = wrap(req => {
    const a = actor(req);
    return service.updateOrderStatus({
        ...req.body,
        orderId: req.params.orderId,
        actorId: a.id,
        actorRole: a.role
    });
});

exports.listMyCODCollections = wrap(async req => {

    const a = actor(req);

    if (a.role !== 'delivery') {
        throw Object.assign(
            new Error('Only delivery users can access their COD collections'),
            { status: 403 }
        );
    }

    return service.listMyCODCollections(a.id, req.query);
});




exports.listMyCODCollections = wrap(async req => {
    const a = actor(req);

    if (a.role !== 'delivery') {
        throw Object.assign(
            new Error('Only delivery users can access their COD collections'),
            { status: 403 }
        );
    }

    return service.listMyCODCollections(a.id, req.query);
});


exports.getAvailableCollectionsForManager = wrap(async req => {
    const managerId = req.query.id;
    const role = req.query.role;

    if (!managerId) {
        throw Object.assign(new Error("Manager ID is required"), { status: 400 });
    }

    if (role !== "manager") {
        throw Object.assign(new Error("Only managers can access this endpoint"), { status: 403 });
    }

    return service.getAvailableCollectionsForManager({
        managerId,
        role
    });
});


exports.getAdmins = wrap(req => {
    actor(req);

    return service.getAdmins();
});

exports.getManagerCashHistory = wrap(req => {
    actor(req);

    const managerId = req.query.id;
    const role = req.query.role;

    if (!managerId) {
        throw new Error("Manager ID is required");
    }

    if (role !== "manager") {
        throw new Error("Only managers can access cash history");
    }

    return service.getManagerCashHistory({
        managerId,
        role
    });
});

 
exports.getDeliveryHistoryByPerson = wrap(async req => {
    const deliveryPersonId = requiredId(req.body.id, 'id');

    const period = req.body.period || 'week';

    return service.getDeliveryHistoryByPerson(
        deliveryPersonId,
        period
    );
});


exports.getDeliveryDashboard = wrap(req => {
    const deliveryPersonId = requiredId(
        req.query.id,
        "id"
    );

    return service.getDeliveryDashboard(
        deliveryPersonId
    );
});

exports.getManagerDashboard = wrap(req => {
    return service.getManagerDashboard();
});
exports.getAdminDashboard = wrap(req => {
    return service.getAdminDashboard();
});

exports.getAdminDeliveryPersons = wrap(req => {
    return service.getAdminDeliveryPersons();
});

exports.getAdminDeliveryPersonDetails = wrap(req => {
    const id = requiredId(
        req.params.id,
        "deliveryPersonId"
    );

    return service.getAdminDeliveryPersonDetails(id);
});

exports.getAdminManagerPersons = wrap(req => {
    return service.getAdminManagerPersons();
});

exports.getAdminManagerPersonDetails = wrap(req => {
    const id = requiredId(req.params.id, "managerId");

    return service.getAdminManagerPersonDetails(id);
});
exports.getAdminOrders = wrap(req => {
    return service.getAdminOrders({
        search: req.query.search,
        status: req.query.status,
        paymentMethod: req.query.paymentMethod
    });
});

exports.getAdminOrderDetails = wrap(req => {
    const id = requiredId(req.params.id, 'orderId');

    return service.getAdminOrderDetails(id);
});



exports.adminCancelOrder = wrap(req => {
    const a = actor(req);

    return service.adminCancelOrder({
        orderId: req.params.id,
        adminId: a.id,
        reason: req.body.reason
    });
});


exports.adminAssignOrder = wrap(req => {
    const a = actor(req);

    return service.adminAssignOrder({
        orderId: req.params.id,
        deliveryPersonId: req.body.deliveryPersonId,
        adminId: a.id,
        remarks: req.body.remarks
    });
});


exports.getAdminDeliveryExceptions = wrap(req => {
    return service.getAdminDeliveryExceptions();
});


exports.adminCancelOrder = wrap(req => {
    const a = actor(req);

    return service.adminCancelOrder({
        orderId: requiredId(req.params.id, 'orderId'),
        reason: req.body.reason,
        adminId: a.id
    });
});

exports.adminUpdateRefundStatus = wrap(req => {
    const a = actor(req);

    return service.adminUpdateRefundStatus({
        refundId: requiredId(req.params.refundId, 'refundId'),
        refundStatus: req.body.refundStatus,
        refundReference: req.body.refundReference,
        refundMethod: req.body.refundMethod,
        remarks: req.body.remarks,
        adminId: a.id
    });
});

exports.getAdminOrderRefunds = wrap(req => {
    return service.getAdminOrderRefunds(
        requiredId(req.params.id, 'orderId')
    );
});

