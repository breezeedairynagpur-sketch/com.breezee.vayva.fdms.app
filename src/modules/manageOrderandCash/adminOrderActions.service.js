const { query } = require('./manageOrderandCash.db');
const { requiredId } = require('./manageOrderandCash.validation');

function httpError(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function rows(result) {
  return Array.isArray(result) ? result : [];
}

function getPeriodStart(period) {
  const now = new Date();
  const start = new Date(now);

  if (period === 'today') {
    start.setHours(0, 0, 0, 0);
  } else if (period === '7days') {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
  } else if (period === 'month') {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
  } else {
    period = 'today';
    start.setHours(0, 0, 0, 0);
  }

  return start;
}

function formatDate(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

async function assertManager(managerId, role) {
  managerId = requiredId(managerId, 'managerId');

  if (!(role === 'manager' || role === 'admin') ) {
    throw httpError('Only managers and admin can access delivery person reports', 403);
  }

  const result = await query(
    `SELECT id
     FROM users
     WHERE id = ?
       AND user_role =?
       AND status = 'active'
       AND deleted_at IS NULL
     LIMIT 1`,
    [managerId,role]
  );

  if (!rows(result).length) {
    throw httpError('Invalid manager', 403);
  }

  return managerId;
}

/**
 * Delivery persons dashboard
 */
async function getDeliveryPersons({ managerId, role, period = 'today' }) {
  managerId = await assertManager(managerId, role);

  const startDate = formatDate(getPeriodStart(period));

  const result = await query(
    `
    SELECT u.*,u.id,
        u.id AS delivery_person_id,
        u.full_name AS delivery_person_name,
        u.mobile AS phone,
        u.status AS person_status,

        COUNT(DISTINCT da.id) AS assigned,

        COUNT(DISTINCT CASE
            WHEN da.assignment_status = 'accepted'
            THEN da.id END) AS accepted,

        COUNT(DISTINCT CASE
            WHEN o.order_status = 'out_for_delivery'
            THEN da.id END) AS out_for_delivery,

        COUNT(DISTINCT CASE
            WHEN o.order_status = 'delivered'
            THEN da.id END) AS delivered,

        COUNT(DISTINCT CASE
            WHEN o.order_status IN ('delivery_attempted', 'rejected')
            THEN da.id END) AS failed,

        COUNT(DISTINCT CASE
            WHEN o.order_status = 'returned'
            THEN da.id END) AS returned,

        COALESCE(SUM(
            CASE
                WHEN cc.id IS NOT NULL
                THEN cc.expected_amount
                ELSE 0
            END
        ), 0) AS total_cod,

        COALESCE(SUM(
            CASE
                WHEN cc.id IS NOT NULL
                THEN cc.collected_amount
                ELSE 0
            END
        ), 0) AS collected,

        COALESCE(SUM(
            CASE
                WHEN cc.id IS NOT NULL
                THEN cc.pending_amount
                ELSE 0
            END
        ), 0) AS not_collected,

        COALESCE(SUM(
            CASE
                WHEN cs.settlement_status IN (
                    'submitted',
                    'partially_received',
                    'received'
                )
                THEN csi.amount
                ELSE 0
            END
        ), 0) AS handed_over

    FROM delivery_assignments da

    INNER JOIN orders o
        ON o.id = da.order_id

    INNER JOIN users u
        ON u.id = da.delivery_person_id

    LEFT JOIN cod_collections cc
        ON cc.order_id = o.id
       AND cc.delivery_person_id = da.delivery_person_id

    LEFT JOIN cash_settlement_items csi
        ON csi.cod_collection_id = cc.id

    LEFT JOIN cash_settlements cs
        ON cs.id = csi.settlement_id
       AND cs.settlement_type = 'delivery_to_manager'

    WHERE da.assigned_by = ?
      AND da.assigned_at >= ?
      AND u.user_role = 'delivery'
      AND u.deleted_at IS NULL

    GROUP BY
        u.id,
        u.full_name,
        u.mobile,
        u.status

    ORDER BY
        u.full_name ASC
    `,
    [managerId, startDate]
  );

  const deliveryPersons = rows(result).map(person => {
    const totalCod = Number(person.total_cod || 0);
    const collected = Number(person.collected || 0);
    const handedOver = Number(person.handed_over || 0);

    return {
      ...person,
      assigned: Number(person.assigned || 0),
      accepted: Number(person.accepted || 0),
      out_for_delivery: Number(person.out_for_delivery || 0),
      delivered: Number(person.delivered || 0),
      failed: Number(person.failed || 0),
      returned: Number(person.returned || 0),
      total_cod: totalCod,
      collected,
      handed_over: handedOver,
      not_collected: Number(person.not_collected || 0),
      with_person: Math.max(collected - handedOver, 0)
    };
  });

  return {
    period,
    deliveryPersons
  };
}

/**
 * Delivery person details
 */
async function getDeliveryPersonDetails({
  managerId,
  role,
  deliveryPersonId,
  period = 'today'
}) {
  managerId = await assertManager(managerId, role);
  deliveryPersonId = requiredId(deliveryPersonId, 'deliveryPersonId');

  const startDate = formatDate(getPeriodStart(period));

  const personResult = await query(
    `
    SELECT
        u.id,
        u.full_name,
        u.mobile,
        u.status
    FROM users u
    WHERE u.id = ?
      AND u.user_role = 'delivery'
      AND u.deleted_at IS NULL
    LIMIT 1
    `,
    [deliveryPersonId]
  );

  const person = rows(personResult)[0];

  if (!person) {
    throw httpError('Delivery person not found', 404);
  }

  const orderResult = await query(
    `
    SELECT
        da.id AS assignment_id,
        da.assignment_number,
        da.assignment_status,
        da.assigned_at,
        da.responded_at,
        da.picked_up_at,
        da.completed_at,

        o.id AS order_id,
        o.order_number,
        o.order_status,
        o.payment_method,
        o.payment_status,
        o.grand_total,
        o.cod_amount,
        o.order_date,

        o.first_name,
        o.last_name,
        o.contact_name,
        o.contact_mobile,
        o.address_line1,
        o.address_line2,
        o.landmark,
        o.city,
        o.state,
        o.pincode,

        cc.id AS cod_collection_id,
        cc.expected_amount,
        cc.collected_amount,
        cc.pending_amount,
        cc.collection_status,
        cc.collection_method,
        cc.collected_at,

        COALESCE(
            (
                SELECT SUM(csi.amount)
                FROM cash_settlement_items csi
                INNER JOIN cash_settlements cs
                    ON cs.id = csi.settlement_id
                WHERE csi.cod_collection_id = cc.id
                  AND cs.settlement_type = 'delivery_to_manager'
                  AND cs.settlement_status IN (
                      'submitted',
                      'partially_received',
                      'received'
                  )
            ),
            0
        ) AS handed_over_amount

    FROM delivery_assignments da

    INNER JOIN orders o
        ON o.id = da.order_id

    LEFT JOIN cod_collections cc
        ON cc.order_id = o.id
       AND cc.delivery_person_id = da.delivery_person_id

    WHERE da.delivery_person_id = ?
      AND da.assigned_by = ?
      AND da.assigned_at >= ?

    ORDER BY da.assigned_at DESC
    `,
    [deliveryPersonId, managerId, startDate]
  );

  const assignedOrders = rows(orderResult).map(order => {
    const collected = Number(order.collected_amount || 0);
    const handedOver = Number(order.handed_over_amount || 0);

    return {
      ...order,
      grand_total: Number(order.grand_total || 0),
      cod_amount: Number(order.cod_amount || 0),
      expected_amount: Number(order.expected_amount || 0),
      collected_amount: collected,
      pending_amount: Number(order.pending_amount || 0),
      handed_over_amount: handedOver,
      with_person_amount: Math.max(collected - handedOver, 0)
    };
  });

  const summary = {
    assigned: assignedOrders.length,
    accepted: assignedOrders.filter(
      o => o.assignment_status === 'accepted'
    ).length,
    out_for_delivery: assignedOrders.filter(
      o => o.order_status === 'out_for_delivery'
    ).length,
    delivered: assignedOrders.filter(
      o => o.order_status === 'delivered'
    ).length,
    failed: assignedOrders.filter(
      o => ['delivery_attempted', 'rejected'].includes(o.order_status)
    ).length,
    returned: assignedOrders.filter(
      o => o.order_status === 'returned'
    ).length,

    total_cod: assignedOrders.reduce(
      (sum, o) => sum + Number(o.expected_amount || 0), 0
    ),

    collected: assignedOrders.reduce(
      (sum, o) => sum + Number(o.collected_amount || 0), 0
    ),

    handed_over: assignedOrders.reduce(
      (sum, o) => sum + Number(o.handed_over_amount || 0), 0
    ),

    not_collected: assignedOrders.reduce(
      (sum, o) => sum + Number(o.pending_amount || 0), 0
    ),

    with_person: assignedOrders.reduce(
      (sum, o) => sum + Number(o.with_person_amount || 0), 0
    )
  };

  return {
    person,
    period,
    summary,
    assignedOrders
  };
}

module.exports = {
  getDeliveryPersons,
  getDeliveryPersonDetails
};