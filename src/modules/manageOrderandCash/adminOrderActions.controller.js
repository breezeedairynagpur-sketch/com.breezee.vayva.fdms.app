const deliveryPersonsService = require("./adminOrderActions.service");

exports.getAdminOrdersDashboard = async () => {
    const rows = await db.query(`
        SELECT
            COUNT(*) AS total_orders,

            SUM(CASE WHEN status = 'pending'
                THEN 1 ELSE 0 END) AS pending_orders,

            SUM(CASE WHEN status = 'confirmed'
                THEN 1 ELSE 0 END) AS confirmed_orders,

            SUM(CASE WHEN status = 'processing'
                THEN 1 ELSE 0 END) AS processing_orders,

            SUM(CASE WHEN status IN ('ready_for_delivery', 'ready_for_dispatch')
                THEN 1 ELSE 0 END) AS ready_orders,

            SUM(CASE WHEN status = 'out_for_delivery'
                THEN 1 ELSE 0 END) AS out_for_delivery,

            SUM(CASE WHEN status = 'delivered'
                THEN 1 ELSE 0 END) AS delivered_orders,

            SUM(CASE WHEN status IN ('delivery_failed', 'failed_delivery')
                THEN 1 ELSE 0 END) AS failed_delivery,

            SUM(CASE WHEN status = 'returned'
                THEN 1 ELSE 0 END) AS returned_orders,

            SUM(CASE WHEN status = 'cancelled'
                THEN 1 ELSE 0 END) AS cancelled_orders,

            SUM(CASE WHEN payment_method = 'cod'
                THEN 1 ELSE 0 END) AS cod_orders,

            SUM(CASE WHEN payment_method != 'cod'
                      AND payment_status = 'paid'
                THEN 1 ELSE 0 END) AS online_paid_orders,

            SUM(CASE WHEN payment_method = 'cod'
                THEN COALESCE(total_amount, 0) ELSE 0 END) AS cod_order_amount,

            SUM(CASE WHEN payment_method != 'cod'
                      AND payment_status = 'paid'
                THEN COALESCE(total_amount, 0) ELSE 0 END) AS online_paid_amount,

            SUM(CASE WHEN payment_status = 'failed'
                THEN 1 ELSE 0 END) AS failed_payment_orders,

            SUM(CASE WHEN payment_status = 'pending'
                THEN 1 ELSE 0 END) AS pending_payment_orders

        FROM orders
    `);

    const codRows = await db.query(`
        SELECT
            COALESCE(SUM(collected_amount), 0) AS cod_collected,
            COALESCE(SUM(pending_amount), 0) AS cod_pending
        FROM cod_collections
    `);

    const settlementRows = await db.query(`
        SELECT
            COALESCE(SUM(submitted_amount - received_amount), 0)
                AS pending_settlement
        FROM cash_settlements
        WHERE settlement_type = 'manager_to_admin'
          AND settlement_status IN ('submitted', 'partially_received')
    `);

    const r = rows[0] || {};
    const cod = codRows[0] || {};
    const settlement = settlementRows[0] || {};

    return {
        orders: {
            total: Number(r.total_orders || 0),
            pending: Number(r.pending_orders || 0),
            confirmed: Number(r.confirmed_orders || 0),
            processing: Number(r.processing_orders || 0),
            ready: Number(r.ready_orders || 0),
            outForDelivery: Number(r.out_for_delivery || 0),
            delivered: Number(r.delivered_orders || 0),
            failedDelivery: Number(r.failed_delivery || 0),
            returned: Number(r.returned_orders || 0),
            cancelled: Number(r.cancelled_orders || 0)
        },
        payments: {
            onlinePaidOrders: Number(r.online_paid_orders || 0),
            onlinePaidAmount: Number(r.online_paid_amount || 0),
            failedPayments: Number(r.failed_payment_orders || 0),
            pendingPayments: Number(r.pending_payment_orders || 0)
        },
        cod: {
            orders: Number(r.cod_orders || 0),
            orderAmount: Number(r.cod_order_amount || 0),
            collected: Number(cod.cod_collected || 0),
            pendingCollection: Number(cod.cod_pending || 0),
            pendingSettlement: Number(settlement.pending_settlement || 0)
        }
    };
};