'use strict';
const { query, withTransaction } = require('./manageOrderandCash.db');
const { TRANSITIONS, EVENT_TYPES } = require('./manageOrderandCash.constants');
const { requiredId, requiredAmount, requiredText, optionalText } = require('./manageOrderandCash.validation');

function httpError(message, status = 400) { return Object.assign(new Error(message), { status }); }
function rows(result) { return Array.isArray(result) ? result : []; }

async function getOrder(orderId, conn = null) {
  const found = rows(await query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [requiredId(orderId, 'orderId')], conn));
  if (!found.length) throw httpError('Order not found', 404);
  return found[0];
}
async function assertRoleUser(userId, role, conn = null) {
  const found = rows(await query('SELECT id, user_role, status FROM users WHERE id = ?', [requiredId(userId, 'userId')], conn));
  if (!found.length) throw httpError('User not found', 404);
  const user = found[0];
  if (user.user_role !== role) throw httpError(`User must have role ${role}`, 403);
  if (user.status && !['active', 'ACTIVE'].includes(user.status)) throw httpError('User is not active', 403);
  return user;
}

async function addOrderHistory(orderId, oldStatus, newStatus, actorId, remarks, conn) {
  await query(`INSERT INTO order_status_history (order_id, old_status, new_status, changed_by, remarks, created_at)
    VALUES (?, ?, ?, ?, ?, NOW())`, [orderId, oldStatus, newStatus, actorId, remarks || null], conn);
}
async function addDeliveryEvent({ orderId, assignmentId = null, actorId = null, eventType, remarks = null, reason = null, rescheduledDate = null }, conn) {
  if (!EVENT_TYPES.includes(eventType)) throw httpError('Invalid delivery event type');
  await query(`INSERT INTO delivery_history (order_id, assignment_id, delivery_person_id, event_type, failure_reason, rescheduled_date, remarks, event_time)
    VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`, [orderId, assignmentId, actorId, eventType, reason, rescheduledDate, remarks], conn);
}
async function updateOrderStatus({ orderId, newStatus, actorId, actorRole, remarks = null, reason = null }, conn = null) {
  const order = await getOrder(orderId, conn);
  const allowed = TRANSITIONS[order.order_status] || [];
  if (!allowed.includes(newStatus)) throw httpError(`Status transition ${order.order_status} -> ${newStatus} is not permitted`);
  if (actorRole === 'delivery' && !['accepted', 'picked_up', 'out_for_delivery', 'delivery_attempted', 'rescheduled', 'return_initiated', 'returned', 'delivered'].includes(newStatus)) throw httpError('Delivery role cannot perform this status transition', 403);
  await query('UPDATE orders SET order_status = ?, updated_at = NOW() WHERE id = ?', [newStatus, order.id], conn);
  await addOrderHistory(order.id, order.order_status, newStatus, actorId, remarks || reason, conn);
  return { orderId: order.id, previousStatus: order.order_status, orderStatus: newStatus };
}

async function listMyAllAssignedOrders(deliveryPersonId, filters = {}) {
  const id = requiredId(deliveryPersonId, 'deliveryPersonId');
  const params = [id];
  let where = 'WHERE da.delivery_person_id = ? AND da.assignment_status IN (\'pending\',\'accepted\',\'picked_up\',\'completed\')';
  if (filters.status) { where += ' AND o.order_status = ?'; params.push(filters.status); }
  return rows(await query(`SELECT o.*, da.id AS assignment_id, da.assignment_status, da.assigned_at
    FROM delivery_assignments da JOIN orders o ON o.id = da.order_id ${where}
    ORDER BY da.assigned_at DESC`, params));
}

async function listMyAssignedOrders(deliveryPersonId, filters = {}) {
  const id = requiredId(deliveryPersonId, 'deliveryPersonId');
  const params = [id];
  let where = 'WHERE da.delivery_person_id = ? AND da.assignment_status IN (\'pending\',\'accepted\',\'picked_up\')';
  if (filters.status) { where += ' AND o.order_status = ?'; params.push(filters.status); }
  return rows(await query(`SELECT o.*, da.id AS assignment_id, da.assignment_status, da.assigned_at
    FROM delivery_assignments da JOIN orders o ON o.id = da.order_id ${where}
    ORDER BY da.assigned_at DESC`, params));
}
async function assignOrder({ orderId, deliveryPersonId, assignedBy, remarks }) {
  return withTransaction(async conn => {
    const order = await getOrder(orderId, conn);
    await assertRoleUser(deliveryPersonId, 'delivery', conn);
    if (!['ready_for_dispatch', 'assigned'].includes(order.order_status)) throw httpError('Only ready-for-dispatch orders can be assigned');
    const existing = rows(await query(`SELECT id FROM delivery_assignments WHERE order_id = ? AND assignment_status IN ('pending','accepted','picked_up') FOR UPDATE`, [order.id], conn));
    if (existing.length) throw httpError('Order already has an active delivery assignment');
    const a = await query(`INSERT INTO delivery_assignments (order_id, delivery_person_id, assigned_by, assignment_number, assignment_status, assigned_at, created_at, updated_at)
      VALUES (?, ?, ?, (SELECT COALESCE(MAX(x.assignment_number),0)+1 FROM (SELECT assignment_number FROM delivery_assignments WHERE order_id = ?) x), 'pending', NOW(), NOW(), NOW())`, [order.id, deliveryPersonId, assignedBy, order.id], conn);
    await updateOrderStatus({ orderId: order.id, newStatus: 'assigned', actorId: assignedBy, actorRole: 'manager', remarks }, conn);
    await addDeliveryEvent({ orderId: order.id, assignmentId: a.insertId, actorId: deliveryPersonId, eventType: 'assigned', remarks }, conn);
    return { assignmentId: a.insertId, orderId: order.id, deliveryPersonId, assignmentStatus: 'pending' };
  });
}
async function respondAssignment({ assignmentId, deliveryPersonId, accept, reason }) {
  return withTransaction(async conn => {
    const list = rows(await query('SELECT * FROM delivery_assignments WHERE id = ? FOR UPDATE', [requiredId(assignmentId)], conn));
    if (!list.length) throw httpError('Assignment not found', 404);
    const a = list[0];
    if (Number(a.delivery_person_id) !== Number(deliveryPersonId)) throw httpError('Assignment does not belong to you', 403);
    if (a.assignment_status !== 'pending') throw httpError('Assignment is no longer pending');
    const status = accept ? 'accepted' : 'rejected';
    await query('UPDATE delivery_assignments SET assignment_status = ?, responded_at = NOW(), rejection_reason = ?, updated_at = NOW() WHERE id = ?', [status, accept ? null : requiredText(reason, 'rejection reason'), a.id], conn);
    const order = await getOrder(a.order_id, conn);
    if (accept) await updateOrderStatus({ orderId: a.order_id, newStatus: 'accepted', actorId: deliveryPersonId, actorRole: 'delivery' }, conn);
    else if (order.order_status === 'assigned') await query('UPDATE orders SET order_status = \'ready_for_dispatch\', delivery_agent_id = NULL, updated_at = NOW() WHERE id = ?', [a.order_id], conn);
    await addDeliveryEvent({ orderId: a.order_id, assignmentId: a.id, actorId: deliveryPersonId, eventType: status, reason, remarks: reason }, conn);
    return { assignmentId: a.id, assignmentStatus: status };
  });
}
async function deliveryAction({ orderId, deliveryPersonId, status, reason, remarks, rescheduledDate }) {
  return withTransaction(async conn => {
    const order = await getOrder(orderId, conn);
    const active = rows(await query(`SELECT * FROM delivery_assignments WHERE order_id = ? AND delivery_person_id = ? AND assignment_status IN ('accepted','picked_up') ORDER BY id DESC LIMIT 1 FOR UPDATE`, [order.id, deliveryPersonId], conn));
    if (!active.length) throw httpError('No active assignment found for this order', 403);
    const a = active[0];
    const result = await updateOrderStatus({ orderId, newStatus: status, actorId: deliveryPersonId, actorRole: 'delivery', reason, remarks }, conn);
    const events = { picked_up: 'picked_up', out_for_delivery: 'out_for_delivery', delivery_attempted: 'delivery_attempted', rescheduled: 'rescheduled', return_initiated: 'return_initiated', delivered: 'delivered', returned: 'returned' };
    await addDeliveryEvent({ orderId, assignmentId: a.id, actorId: deliveryPersonId, eventType: events[status], reason, remarks, rescheduledDate }, conn);
    if (status === 'picked_up') await query("UPDATE delivery_assignments SET assignment_status='picked_up', picked_up_at=NOW(), updated_at=NOW() WHERE id=?", [a.id], conn);
    if (status === 'delivered' || status === 'returned') await query("UPDATE delivery_assignments SET assignment_status='completed', completed_at=NOW(), updated_at=NOW() WHERE id=?", [a.id], conn);
    return result;
  });
}
 
async function recordCOD({
    orderId,
    deliveryPersonId,
    amount,
    method,
    remarks
}) {
    return withTransaction(async (conn) => {

        // 1. Lock and fetch the order
        const order = await getOrder(orderId, conn);

        // 2. COD orders only
        if (String(order.payment_method).toLowerCase() !== "cod") {
            throw httpError("This order is not a COD order");
        }

        // 3. Delivery must already be completed
        if (order.order_status !== "delivered") {
            throw httpError(
                "Order must be delivered before recording COD collection"
            );
        }

        // 4. Verify this delivery person was assigned to this order.
        // The first API call completes the assignment when delivery succeeds.
        const assignments = rows(await query(
            `SELECT id
             FROM delivery_assignments
             WHERE order_id = ?
               AND delivery_person_id = ?
               AND assignment_status IN ('accepted', 'picked_up', 'completed')
             ORDER BY id DESC
             LIMIT 1`,
            [orderId, deliveryPersonId],
            conn
        ));

        if (!assignments.length) {
            throw httpError(
                "You are not authorized to collect COD for this order",
                403
            );
        }

        // 5. Validate the full COD amount
        const expectedAmount = Number(order.cod_amount);
        const collectedAmount = requiredAmount(amount, "amount");

        if (
            !Number.isFinite(expectedAmount) ||
            expectedAmount <= 0
        ) {
            throw httpError("Invalid COD amount configured for this order");
        }

        // Compare in paise to avoid floating-point precision problems
        const expectedPaise = Math.round(expectedAmount * 100);
        const collectedPaise = Math.round(Number(collectedAmount) * 100);

        if (collectedPaise !== expectedPaise) {
            throw httpError(
                `Full COD collection is required. Expected ₹${expectedAmount.toFixed(2)}`
            );
        }

        // 6. Prevent duplicate collection
        const existingCollections = rows(await query(
            `SELECT id
             FROM cod_collections
             WHERE order_id = ?
             LIMIT 1`,
            [orderId],
            conn
        ));

        if (existingCollections.length) {
            throw httpError("COD collection has already been recorded");
        }

        // 7. Existing payment transaction must be available
        const transactions = rows(await query(
            `SELECT id
             FROM payment_transactions
             WHERE order_id = ?
               AND attempt_number = 1
             LIMIT 1
             FOR UPDATE`,
            [orderId],
            conn
        ));

        if (!transactions.length) {
            throw httpError(
                "COD payment transaction not found. Collection was not recorded"
            );
        }

        // 8. Insert full COD collection
        const collectionResult = await query(
            `INSERT INTO cod_collections
            (
                order_id,
                delivery_person_id,
                expected_amount,
                collected_amount,
                pending_amount,
                collection_method,
                collection_status,
                collected_at,
                remarks
            )
            VALUES (?, ?, ?, ?, 0, ?, 'collected', NOW(), ?)`,
            [
                orderId,
                deliveryPersonId,
                expectedAmount,
                expectedAmount,
                method,
                optionalText(remarks)
            ],
            conn
        );

        // 9. Update existing payment transaction
        await query(
            `UPDATE payment_transactions
             SET gateway_name = 'COD',
                 payment_method = 'cod',
                 collection_type = ?,
                 transaction_status = 'success',
                 settlement_status = 'pending',
                 collected_by = ?,
                 completed_at = NOW()
             WHERE id = ?`,
            [
                method === "cash"
                    ? "cod_cash"
                    : method === "upi"
                        ? "cod_upi"
                        : "cod_other",
                deliveryPersonId,
                transactions[0].id
            ],
            conn
        );

        // 10. Update order payment details
        await query(
            `UPDATE orders
             SET payment_status = 'paid',
                 payment_collection_status = 'collected',
                 paid_amount = ?,
                 payment_received_amount = ?,
                 payment_due_amount = 0,
                 payment_completed_at = NOW()
             WHERE id = ?`,
            [
                expectedAmount,
                expectedAmount,
                orderId
            ],
            conn
        );

        // 11. Record COD collection in cash ledger
        await query(
            `INSERT INTO cash_ledger_entries
            (
                order_id,
                entry_type,
                from_user_id,
                to_user_id,
                amount,
                direction,
                transaction_status,
                remarks,
                created_at
            )
            VALUES (?, 'cod_collection', NULL, ?, ?, 'credit', 'confirmed', ?, NOW())`,
            [
                orderId,
                deliveryPersonId,
                expectedAmount,
                optionalText(remarks)
            ],
            conn
        );

        return {
            success: true,
            message: "Full COD collection recorded successfully",
            collectionId: collectionResult.insertId,
            orderId,
            expectedAmount,
            collectedAmount: expectedAmount,
            pendingAmount: 0,
            collectionStatus: "collected",
            paymentStatus: "paid"
        };
    });
}


async function recordCODBK_beforedeliverydateuodate({
    orderId,
    deliveryPersonId,
    amount,
    method,
    remarks
}) {
    return withTransaction(async conn => {

        // 1. Lock and retrieve order
        const order = await getOrder(orderId, conn);

        if (order.payment_method !== "cod") {
            throw httpError(
                "COD collection is only valid for COD orders"
            );
        }

        if (!["delivered", "delivery_attempted"].includes(order.order_status)) {
            throw httpError(
                "COD can be recorded during delivery attempt or after delivery"
            );
        }

        // 2. Validate amounts
        const expected = requiredAmount(
            order.cod_amount,
            "order total"
        );

        const collected = requiredAmount(amount);

        if (collected > expected) {
            throw httpError(
                "Collected amount cannot exceed order amount"
            );
        }

        // 3. Prevent duplicate collection
        const prior = rows(
            await query(
                `SELECT *
                 FROM cod_collections
                 WHERE order_id = ?
                 FOR UPDATE`,
                [order.id],
                conn
            )
        );

        if (prior.length) {
            throw httpError(
                "COD collection already exists for this order"
            );
        }

        // 4. Calculate pending amount
        const pending = Number(
            (expected - collected).toFixed(2)
        );

        const status =
            pending === 0
                ? "collected"
                : collected > 0
                    ? "partial"
                    : "pending";

        const isFullyCollected = pending === 0;

        const number = `COD-${order.id}-${Date.now()}`;

        // Normalize actual collection method
        const paymentMethod = String(
            method || "cash"
        ).trim().toLowerCase();

        const collectionType =
            paymentMethod === "cash"
                ? "cod_cash"
                : paymentMethod === "upi"
                    ? "cod_upi"
                    : "cod_other";

        // 5. Insert COD collection
        const insert = await query(
            `INSERT INTO cod_collections (
                collection_number,
                order_id,
                delivery_person_id,
                expected_amount,
                collected_amount,
                pending_amount,
                collection_status,
                collection_method,
                collected_at,
                remarks,
                created_at,
                updated_at
            )
            VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?,
                IF(? > 0, NOW(), NULL),
                ?, NOW(), NOW()
            )`,
            [
                number,
                order.id,
                deliveryPersonId,
                expected,
                collected,
                pending,
                status,
                paymentMethod,
                collected,
                remarks || null
            ],
            conn
        );

        // 6. Find existing payment transaction
        // Created earlier by placeOrder()
        const paymentTransactions = rows(
            await query(
                `SELECT id
                 FROM payment_transactions
                 WHERE order_id = ?
                   AND attempt_number = 1
                 FOR UPDATE`,
                [order.id],
                conn
            )
        );

        if (!paymentTransactions.length) {
            throw httpError(
                "Existing COD payment transaction not found"
            );
        }

        const paymentTransactionId =
            paymentTransactions[0].id;

        // 7. Update existing payment transaction
        await query(
            `UPDATE payment_transactions
             SET
                gateway_name = 'COD',
                payment_method = ?,
                collection_type = ?,
                transaction_status = ?,
                settlement_status = 'pending',
                collected_by = ?,
                completed_at = CASE
                    WHEN ? = 1 THEN NOW()
                    ELSE NULL
                END,
                updated_at = NOW()
             WHERE id = ?
               AND order_id = ?`,
            [
                paymentMethod,
                collectionType,
                isFullyCollected ? "success" : "pending",
                deliveryPersonId,
                isFullyCollected ? 1 : 0,
                paymentTransactionId,
                order.id
            ],
            conn
        );

        // 8. Update order payment details
        await query(
            `UPDATE orders
             SET
                payment_status = ?,
                payment_collection_status = ?,
                paid_amount = ?,
                payment_received_amount = ?,
                payment_due_amount = ?,
                payment_completed_at = CASE
                    WHEN ? = 1 THEN NOW()
                    ELSE NULL
                END,
                updated_at = NOW()
             WHERE id = ?`,
            [
                isFullyCollected ? "paid" : "pending",
                collected > 0 ? "collected" : "pending_collection",
                collected,
                collected,
                pending,
                isFullyCollected ? 1 : 0,
                order.id
            ],
            conn
        );

        // 9. Record cash ledger
        await query(
            `INSERT INTO cash_ledger_entries (
                transaction_number,
                order_id,
                cod_collection_id,
                transaction_type,
                to_user_id,
                amount,
                direction,
                reference_number,
                description,
                transaction_status,
                created_by,
                transaction_date,
                created_at
            )
            VALUES (
                ?, ?, ?, 'cod_collection', ?, ?,
                'credit', ?, ?,
                'confirmed', ?, NOW(), NOW()
            )`,
            [
                `LED-${Date.now()}-${order.id}`,
                order.id,
                insert.insertId,
                deliveryPersonId,
                collected,
                number,
                "COD collected by delivery person",
                deliveryPersonId
            ],
            conn
        );

        // 10. Return collection result
        return {
            collectionId: insert.insertId,
            collectionNumber: number,
            orderId: order.id,

            paymentTransactionId,

            expectedAmount: expected,
            collectedAmount: collected,
            pendingAmount: pending,

            collectionStatus: status,

            paymentStatus: isFullyCollected
                ? "paid"
                : "pending",

            transactionStatus: isFullyCollected
                ? "success"
                : "pending",

            settlementStatus: "pending"
        };
    });
}

 

async function createSettlement({
  settlementType,
  fromUserId,
  toUserId,
  collectionIds = [],
  amount,
  remarks
}) {
  return withTransaction(async conn => {
    const type = requiredText(settlementType, 'settlementType');

    const expectedRoles =
      type === 'delivery_to_manager'
        ? ['delivery', 'manager']
        : type === 'manager_to_admin'
          ? ['manager', 'admin']
          : null;

    if (!expectedRoles) {
      throw httpError(
        'settlementType must be delivery_to_manager or manager_to_admin'
      );
    }

    await assertRoleUser(fromUserId, expectedRoles[0], conn);
    await assertRoleUser(toUserId, expectedRoles[1], conn);

    if (Number(fromUserId) === Number(toUserId)) {
      throw httpError('Sender and receiver must differ');
    }

    const amt = requiredAmount(amount);

    if (!collectionIds.length) {
      throw httpError('At least one COD collection must be included');
    }

    const ids = [...new Set(
      collectionIds.map(x => requiredId(x, 'collectionId'))
    )];

    const placeholders = ids.map(() => '?').join(',');

    const collections = rows(
      await query(
        `SELECT *
         FROM cod_collections
         WHERE id IN (${placeholders})
         FOR UPDATE`,
        ids,
        conn
      )
    );

    if (collections.length !== ids.length) {
      throw httpError('One or more COD collections not found');
    }

    // For delivery-to-manager, collections must belong to the sender.
    if (type === 'delivery_to_manager') {
      if (
        collections.some(
          c => Number(c.delivery_person_id) !== Number(fromUserId)
        )
      ) {
        throw httpError(
          'Selected collections do not belong to this delivery person'
        );
      }

      // Prevent already submitted COD collections from being submitted again.
      const alreadySettled = rows(
        await query(
          `SELECT cod_collection_id
           FROM cash_settlement_items
           WHERE cod_collection_id IN (${placeholders})`,
          ids,
          conn
        )
      );

      if (alreadySettled.length) {
        throw httpError(
          'One or more COD collections are already included in a settlement'
        );
      }
    }

    if (
      collections.some(
        c =>
          Number(c.pending_amount) !== 0 ||
          c.collection_status !== 'collected'
      )
    ) {
      throw httpError('Only fully collected COD can be settled');
    }

    const sum = Number(
      collections
        .reduce((s, c) => s + Number(c.collected_amount), 0)
        .toFixed(2)
    );

    if (Math.abs(sum - amt) > 0.01) {
      throw httpError(
        'Settlement amount must match selected collections'
      );
    }

    const number = `SET-${type}-${Date.now()}`;

    const ins = await query(
      `INSERT INTO cash_settlements (
        settlement_number,
        settlement_type,
        from_user_id,
        to_user_id,
        total_amount,
        submitted_amount,
        received_amount,
        difference_amount,
        settlement_status,
        submitted_at,
        remarks,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'submitted', NOW(), ?, NOW(), NOW())`,
      [
        number,
        type,
        fromUserId,
        toUserId,
        sum,
        sum,
        sum,
        remarks || null
      ],
      conn
    );

    const settlementId = ins.insertId;

    for (const c of collections) {
      // Create the correct COD-to-settlement mapping.
      await query(
        `INSERT INTO cash_settlement_items (
          settlement_id,
          cod_collection_id,
          order_id,
          amount,
          created_at,
          updated_at
        )
        VALUES (?, ?, ?, ?, NOW(), NOW())`,
        [settlementId, c.id, c.order_id, c.collected_amount],
        conn
      );

      // Update order collection status.
      await query(
        `UPDATE orders
         SET payment_collection_status = 'settlement_pending',
             updated_at = NOW()
         WHERE id = ?`,
        [c.order_id],
        conn
      );

      // Record cash submission.
      await query(
        `INSERT INTO cash_ledger_entries (
          transaction_number,
          order_id,
          cod_collection_id,
          settlement_id,
          transaction_type,
          from_user_id,
          to_user_id,
          amount,
          direction,
          reference_number,
          description,
          transaction_status,
          created_by,
          transaction_date,
          created_at
        )
        VALUES (
          ?, ?, ?, ?, 'cash_transfer_out',
          ?, ?, ?, 'debit', ?, ?,
          'pending', ?, NOW(), NOW()
        )`,
        [
          `LED-${Date.now()}-${c.id}`,
          c.order_id,
          c.id,
          settlementId,
          fromUserId,
          toUserId,
          c.collected_amount,
          number,
          'COD submitted in cash settlement',
          fromUserId
        ],
        conn
      );
    }

    return {
      settlementId,
      settlementNumber: number,
      settlementType: type,
      fromUserId,
      toUserId,
      totalAmount: sum,
      settlementStatus: 'submitted',
      collectionIds: ids
    };
  });
}

async function createSettlementBK({ settlementType, fromUserId, toUserId, collectionIds = [], amount, remarks }) {
  return withTransaction(async conn => {
    const type = requiredText(settlementType, 'settlementType');
    const expectedRoles = type === 'delivery_to_manager' ? ['delivery', 'manager'] : type === 'manager_to_admin' ? ['manager', 'admin'] : null;
    if (!expectedRoles) throw httpError('settlementType must be delivery_to_manager or manager_to_admin');
    await assertRoleUser(fromUserId, expectedRoles[0], conn); await assertRoleUser(toUserId, expectedRoles[1], conn);
    if (Number(fromUserId) === Number(toUserId)) throw httpError('Sender and receiver must differ');
    const amt = requiredAmount(amount);
    if (!collectionIds.length) throw httpError('At least one COD collection must be included');
    const ids = collectionIds.map(x => requiredId(x, 'collectionId'));
    const placeholders = ids.map(() => '?').join(',');
    const collections = rows(await query(`SELECT * FROM cod_collections WHERE id IN (${placeholders}) FOR UPDATE`, ids, conn));
    if (collections.length !== ids.length) throw httpError('One or more COD collections not found');
    const expectedPerson = type === 'delivery_to_manager' ? Number(fromUserId) : null;
    if (expectedPerson && collections.some(c => Number(c.delivery_person_id) !== expectedPerson)) throw httpError('Selected collections do not belong to this delivery person');
    if (collections.some(c => Number(c.pending_amount) !== 0 || !['collected'].includes(c.collection_status))) throw httpError('Only fully collected COD can be settled');
    const sum = Number(collections.reduce((s, c) => s + Number(c.collected_amount), 0).toFixed(2));
    if (Math.abs(sum - amt) > 0.01) throw httpError('Settlement amount must match selected collections');
    const number = `SET-${type}-${Date.now()}`;
    const ins = await query(`INSERT INTO cash_settlements (settlement_number, settlement_type, from_user_id, to_user_id, total_amount, submitted_amount, received_amount, difference_amount, settlement_status, submitted_at, remarks, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, 'submitted', NOW(), ?, NOW(), NOW())`, [number, type, fromUserId, toUserId, sum, sum, sum, remarks || null], conn);
    const settlementId = ins.insertId;
    for (const c of collections) {
      await query('UPDATE cod_collections SET updated_at = NOW() WHERE id = ?', [c.id], conn);
      await query('UPDATE orders SET payment_collection_status = \'settlement_pending\', settlement_id = ?, updated_at = NOW() WHERE id = ?', [settlementId, c.order_id], conn);
      await query('UPDATE cod_collections SET settlement_id = ? WHERE id = ?', [settlementId, c.id], conn);
      await query(`INSERT INTO cash_ledger_entries (transaction_number, order_id, cod_collection_id, settlement_id, transaction_type, from_user_id, to_user_id, amount, direction, reference_number, description, transaction_status, created_by, transaction_date, created_at)
        VALUES (?, ?, ?, ?, 'cash_transfer_out', ?, ?, ?, 'debit', ?, ?, 'pending', ?, NOW(), NOW())`, [`LED-${Date.now()}-${c.id}`, c.order_id, c.id, settlementId, fromUserId, toUserId, c.collected_amount, number, 'COD submitted in cash settlement', fromUserId], conn);
    }
    return { settlementId, settlementNumber: number, settlementType: type, fromUserId, toUserId, totalAmount: sum, settlementStatus: 'submitted', collectionIds: ids };
  });
}

async function confirmSettlement({
  settlementId,
  receiverId,
  receivedAmount,
  remarks
}) {
  return withTransaction(async conn => {
    const list = rows(
      await query(
        `SELECT *
         FROM cash_settlements
         WHERE id = ?
         FOR UPDATE`,
        [requiredId(settlementId)],
        conn
      )
    );

    if (!list.length) {
      throw httpError('Settlement not found', 404);
    }

    const s = list[0];

    if (Number(s.to_user_id) !== Number(receiverId)) {
      throw httpError('Only the intended receiver can confirm', 403);
    }

    if (s.settlement_status !== 'submitted') {
      throw httpError('Settlement is not awaiting confirmation');
    }

    const received = requiredAmount(receivedAmount);

    if (received > Number(s.submitted_amount)) {
      throw httpError('Received amount cannot exceed submitted amount');
    }

    const difference = Number(
      (Number(s.submitted_amount) - received).toFixed(2)
    );

    const status =
      difference === 0
        ? 'received'
        : received > 0
          ? 'partially_received'
          : 'disputed';

    await query(
      `UPDATE cash_settlements
       SET received_amount = ?,
           difference_amount = ?,
           settlement_status = ?,
           confirmed_at = NOW(),
           confirmed_by = ?,
           remarks = CONCAT(COALESCE(remarks, ''), ?),
           updated_at = NOW()
       WHERE id = ?`,
      [
        received,
        difference,
        status,
        receiverId,
        remarks ? ` | ${remarks}` : '',
        s.id
      ],
      conn
    );

    // Get actual settlement items.
    const items = rows(
      await query(
        `SELECT cod_collection_id, order_id, amount
         FROM cash_settlement_items
         WHERE settlement_id = ?
         ORDER BY id ASC`,
        [s.id],
        conn
      )
    );

    if (!items.length) {
      throw httpError('Settlement has no collection items');
    }

    // Allocate the actual amount received across collection items.
    let remaining = received;

    for (const item of items) {
      const itemAmount = Number(item.amount);
      const allocated = Number(
        Math.min(remaining, itemAmount).toFixed(2)
      );

      remaining = Number(
        (remaining - allocated).toFixed(2)
      );

      if (allocated <= 0) continue;

      const itemStatus =
        allocated >= itemAmount ? 'confirmed' : 'pending';

      await query(
        `INSERT INTO cash_ledger_entries (
          transaction_number,
          order_id,
          cod_collection_id,
          settlement_id,
          transaction_type,
          from_user_id,
          to_user_id,
          amount,
          direction,
          reference_number,
          description,
          transaction_status,
          created_by,
          confirmed_by,
          transaction_date,
          created_at
        )
        VALUES (
          ?, ?, ?, ?, 'cash_transfer_in',
          ?, ?, ?, 'credit', ?, ?,
          ?, ?, ?, NOW(), NOW()
        )`,
        [
          `LED-R-${Date.now()}-${item.cod_collection_id}`,
          item.order_id,
          item.cod_collection_id,
          s.id,
          s.from_user_id,
          s.to_user_id,
          allocated,
          s.settlement_number,
          'Cash settlement receipt confirmation',
          itemStatus,
          receiverId,
          receiverId,
          receiverId
        ],
        conn
      );
    }

    // Mark orders settled only when the entire settlement is received.
    if (status === 'received') {
      for (const item of items) {
        await query(
          `UPDATE orders
           SET payment_collection_status = 'settled',
               updated_at = NOW()
           WHERE id = ?`,
          [item.order_id],
          conn
        );
      }
    }

    return {
      settlementId: s.id,
      submittedAmount: Number(s.submitted_amount),
      receivedAmount: received,
      differenceAmount: difference,
      settlementStatus: status
    };
  });
}

async function confirmSettlementBK({ settlementId, receiverId, receivedAmount, remarks }) {
  return withTransaction(async conn => {
    const list = rows(await query('SELECT * FROM cash_settlements WHERE id = ? FOR UPDATE', [requiredId(settlementId)], conn));
    if (!list.length) throw httpError('Settlement not found', 404);
    const s = list[0];
    if (Number(s.to_user_id) !== Number(receiverId)) throw httpError('Only the intended receiver can confirm', 403);
    if (s.settlement_status !== 'submitted') throw httpError('Settlement is not awaiting confirmation');
    const received = requiredAmount(receivedAmount);
    const difference = Number((Number(s.submitted_amount) - received).toFixed(2));
    const status = difference === 0 ? 'received' : (received > 0 ? 'partially_received' : 'disputed');
    await query(`UPDATE cash_settlements SET received_amount = ?, difference_amount = ?, settlement_status = ?, confirmed_at = NOW(), confirmed_by = ?, remarks = CONCAT(COALESCE(remarks,''), ?), updated_at = NOW() WHERE id = ?`, [received, difference, status, receiverId, remarks ? ` | ${remarks}` : '', s.id], conn);
    const items = rows(await query('SELECT order_id, cod_collection_id FROM cash_ledger_entries WHERE settlement_id = ? AND transaction_type = \'cash_transfer_out\'', [s.id], conn));
    for (const item of items) {
      await query(`INSERT INTO cash_ledger_entries (transaction_number, order_id, cod_collection_id, settlement_id, transaction_type, from_user_id, to_user_id, amount, direction, reference_number, description, transaction_status, created_by, confirmed_by, transaction_date, created_at)
        VALUES (?, ?, ?, ?, 'cash_transfer_in', ?, ?, ?, 'credit', ?, ?, ?, ?, ?, NOW(), NOW())`, [`LED-R-${Date.now()}-${item.cod_collection_id}`, item.order_id, item.cod_collection_id, s.id, s.from_user_id, s.to_user_id, received, s.settlement_number, 'Cash settlement receipt confirmation', status === 'received' ? 'confirmed' : 'pending', receiverId, receiverId], conn);
      if (status === 'received') await query("UPDATE orders SET payment_collection_status='settled', updated_at=NOW() WHERE id=?", [item.order_id], conn);
    }
    return { settlementId: s.id, submittedAmount: Number(s.submitted_amount), receivedAmount: received, differenceAmount: difference, settlementStatus: status };
  });
}
async function getSettlementList(userId, role) {
  const id = requiredId(userId);
  const field = role === 'admin' || role === 'manager' || role === 'delivery' ? (role === 'delivery' ? 'from_user_id' : null) : null;
  if (field) return rows(await query(`SELECT * FROM cash_settlements WHERE ${field} = ? ORDER BY created_at DESC`, [id]));
  if (role === 'manager') return rows(await query('SELECT * FROM cash_settlements WHERE to_user_id = ? OR from_user_id = ? ORDER BY created_at DESC', [id, id]));
  if (role === 'admin') return rows(await query('SELECT * FROM cash_settlements WHERE to_user_id = ? OR from_user_id = ? ORDER BY created_at DESC', [id, id]));
  throw httpError('Unsupported role', 403);
}
async function getOrderHistory(orderId) {
  const id = requiredId(orderId);
  const order = await getOrder(id);
  const statusHistory = rows(await query('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at DESC', [id]));
  const deliveryHistory = rows(await query('SELECT * FROM delivery_history WHERE order_id = ? ORDER BY event_time DESC', [id]));
  const collections = rows(await query('SELECT * FROM cod_collections WHERE order_id = ? ORDER BY created_at DESC', [id]));
  return { order, statusHistory, deliveryHistory, collections };
}
async function getUsersByRole(role) {
  if (!['manager', 'admin', 'delivery'].includes(role)) throw httpError('Invalid role filter');
  return rows(await query('SELECT id, full_name, mobile, user_role FROM users WHERE user_role = ? ORDER BY full_name', [role]));
}


async function listMyCODCollectionsBK(deliveryPersonId, filters = {}) {

    const id = requiredId(deliveryPersonId, 'deliveryPersonId');

    const view = filters.view || 'all';

    if (!['available', 'pending', 'settled', 'all'].includes(view)) {
        throw httpError('Invalid COD collection view');
    }

    let where = 'WHERE c.delivery_person_id = ?';
    const params = [id];

    if (view === 'available') {
        where += `
            AND c.collection_status = 'collected'
            AND c.pending_amount = 0
            AND c.settlement_id IS NULL
        `;
    }

    if (view === 'pending') {
        where += `
            AND c.settlement_id IS NOT NULL
            AND s.settlement_status IN (
                'submitted',
                'partially_received',
                'disputed'
            )
        `;
    }

    if (view === 'settled') {
        where += `
            AND c.settlement_id IS NOT NULL
            AND s.settlement_status = 'received'
        `;
    }

    const result = rows(await query(`
        SELECT
            c.id,
            c.collection_number,
            c.order_id,
            o.order_number,
            o.customer_id,
            c.delivery_person_id,
            c.expected_amount,
            c.collected_amount,
            c.pending_amount,
            c.collection_status,
            c.collection_method,
            c.collected_at,
            c.remarks,
            c.settlement_id,
            s.settlement_number,
            s.settlement_status,
            s.submitted_amount,
            s.received_amount,
            s.difference_amount,
            s.submitted_at,
            s.confirmed_at,
            s.to_user_id,
            manager.full_name AS manager_name

        FROM cod_collections c

        LEFT JOIN orders o
            ON o.id = c.order_id

        LEFT JOIN cash_settlements s
            ON s.id = c.settlement_id

        LEFT JOIN users manager
            ON manager.id = s.to_user_id

        ${where}

        ORDER BY c.created_at DESC
    `, params));

    return result;
}

async function listMyCODCollections(deliveryPersonId, filters = {}) {
    const id = requiredId(deliveryPersonId, 'deliveryPersonId');
    const view = filters.view || 'all';

    if (!['available', 'pending', 'settled', 'all'].includes(view)) {
        throw httpError('Invalid COD collection view');
    }

    let where = 'WHERE c.delivery_person_id = ?';
    const params = [id];

    // Available: collected, fully paid by customer,
    // and not included in any settlement
    if (view === 'available') {
        where += `
            AND c.collection_status = 'collected'
            AND c.pending_amount = 0
            AND NOT EXISTS (
                SELECT 1
                FROM cash_settlement_items csi
                WHERE csi.cod_collection_id = c.id
            )
        `;
    }

    // Pending manager receipt
    if (view === 'pending') {
        where += `
            AND cs.settlement_status IN (
                'submitted',
                'partially_received',
                'disputed'
            )
        `;
    }

    // Fully received
    if (view === 'settled') {
        where += `
            AND cs.settlement_status = 'received'
        `;
    }

    const result = rows(await query(`
        SELECT
            c.id,
            c.collection_number,
            c.order_id,
            o.order_number,
            o.customer_id,
            c.delivery_person_id,

            c.expected_amount,
            c.collected_amount,
            c.pending_amount,

            c.collection_status,
            c.collection_method,
            c.collected_at,
            c.remarks,

            csi.settlement_id,
            cs.settlement_number,
            cs.settlement_type,
            cs.settlement_status,

            cs.total_amount,
            cs.submitted_amount,
            cs.received_amount,
            cs.difference_amount,

            cs.submitted_at,
            cs.confirmed_at,
            cs.confirmed_by,
            cs.to_user_id,

            manager.full_name AS manager_name

        FROM cod_collections c

        LEFT JOIN orders o
            ON o.id = c.order_id

        LEFT JOIN cash_settlement_items csi
            ON csi.cod_collection_id = c.id

        LEFT JOIN cash_settlements cs
            ON cs.id = csi.settlement_id

        LEFT JOIN users manager
            ON manager.id = cs.to_user_id

        ${where}

        ORDER BY c.created_at DESC
    `, params));

    return result;
}


async function getAvailableCollectionsForManager({ managerId, role }) {
  const id = requiredId(managerId, "managerId");

  if (role !== "manager") {
    throw httpError("Only managers can access these collections");
  }

  const data = rows(await query(
    `SELECT
        cc.id,
        cc.collection_number,
        cc.order_id,
        cc.delivery_person_id,
        cc.expected_amount,
        cc.collected_amount,
        cc.pending_amount,
        cc.collection_status,
        cc.collection_method,
        cc.collected_at,
        cc.remarks,
        u.full_name AS delivery_person_name,
        o.order_number
     FROM cod_collections cc
     INNER JOIN cash_settlement_items csi
        ON csi.cod_collection_id = cc.id
     INNER JOIN cash_settlements cs
        ON cs.id = csi.settlement_id
     INNER JOIN users u
        ON u.id = cc.delivery_person_id
     LEFT JOIN orders o
        ON o.id = cc.order_id
     WHERE cs.settlement_type = 'delivery_to_manager'
       AND cs.to_user_id = ?
       AND cs.settlement_status = 'received'
       AND cc.collection_status = 'collected'
       AND NOT EXISTS (
          SELECT 1
          FROM cash_settlement_items csi2
          INNER JOIN cash_settlements cs2
             ON cs2.id = csi2.settlement_id
          WHERE csi2.cod_collection_id = cc.id
            AND cs2.settlement_type = 'manager_to_admin'
       )
     ORDER BY cc.collected_at DESC, cc.id DESC`,
    [id]
  ));

  return data;
}

 
 async function getAdmins() {
    const [rows] = await db.query(
        `SELECT id, name, email
         FROM users
         WHERE user_role = ?
         ORDER BY name ASC`,
        ["admin"]
    );

    return rows;
};


async function getManagerCashHistory({ managerId, role }) {
  const id = requiredId(managerId, "managerId");

  if (role !== "manager") {
    throw httpError("Only managers can access cash history");
  }

  const data = rows(await query(
    `SELECT
        cs.id,
        cs.settlement_number,
        cs.settlement_type,
        cs.from_user_id,
        cs.to_user_id,
        cs.total_amount,
        cs.submitted_amount,
        cs.received_amount,
        cs.difference_amount,
        cs.settlement_status,
        cs.submitted_at,
        cs.confirmed_at,
        cs.confirmed_by,
        cs.receipt_number,
        cs.remarks,
        cs.created_at,
        cs.updated_at,
        fu.full_name AS from_user_name,
        tu.full_name AS to_user_name,
        cu.full_name AS confirmed_by_name,
        (
          SELECT COUNT(*)
          FROM cash_settlement_items csi
          WHERE csi.settlement_id = cs.id
        ) AS collection_count
     FROM cash_settlements cs
     LEFT JOIN users fu
        ON fu.id = cs.from_user_id
     LEFT JOIN users tu
        ON tu.id = cs.to_user_id
     LEFT JOIN users cu
        ON cu.id = cs.confirmed_by
     WHERE
        (
          cs.settlement_type = 'delivery_to_manager'
          AND cs.to_user_id = ?
        )
        OR
        (
          cs.settlement_type = 'manager_to_admin'
          AND cs.from_user_id = ?
        )
     ORDER BY cs.created_at DESC, cs.id DESC`,
    [id, id]
  ));

  return data;
}

// manageOrderandCash.service.js

async function getDeliveryHistoryByPerson(deliveryPersonId, period = 'week') {
    await assertRoleUser(deliveryPersonId, 'delivery');

    const validPeriods = ['week', 'month', 'all'];

    if (!validPeriods.includes(period)) {
        throw httpError('Invalid period. Use week, month or all.');
    }

    let dateCondition = '';
    const params = [requiredId(deliveryPersonId, 'deliveryPersonId')];

    if (period === 'week') {
        dateCondition = `
            AND dh.event_time >= DATE_SUB(
                CURDATE(),
                INTERVAL WEEKDAY(CURDATE()) DAY
            )
            AND dh.event_time < DATE_ADD(
                DATE_SUB(
                    CURDATE(),
                    INTERVAL WEEKDAY(CURDATE()) DAY
                ),
                INTERVAL 7 DAY
            )
        `;
    } else if (period === 'month') {
        dateCondition = `
            AND dh.event_time >= DATE_FORMAT(CURDATE(), '%Y-%m-01')
            AND dh.event_time < DATE_ADD(
                DATE_FORMAT(CURDATE(), '%Y-%m-01'),
                INTERVAL 1 MONTH
            )
        `;
    }

    // History records
    const history = rows(await query(`
        SELECT
            dh.id,
            dh.order_id,
            o.order_number,
            dh.assignment_id,
            dh.delivery_person_id,
            dh.event_type,
            dh.attempt_number,
            dh.failure_reason,
            dh.rescheduled_date,
            dh.otp_status,
            dh.otp_verified_at,
            dh.latitude,
            dh.longitude,
            dh.remarks,
            dh.event_time,
            dh.created_at
        FROM delivery_history dh
        LEFT JOIN orders o ON o.id = dh.order_id
        WHERE dh.delivery_person_id = ?
        ${dateCondition}
        ORDER BY dh.event_time DESC, dh.id DESC
    `, params));

    // KPI counts
    const kpiRows = rows(await query(`
        SELECT
            COUNT(*) AS total_events,

            SUM(event_type = 'accepted') AS accepted,
            SUM(event_type = 'picked_up') AS picked_up,
            SUM(event_type = 'out_for_delivery') AS out_for_delivery,
            SUM(event_type = 'delivered') AS delivered,
            SUM(event_type = 'delivery_attempted') AS delivery_attempted,
            SUM(event_type = 'rescheduled') AS rescheduled,
            SUM(event_type = 'return_initiated') AS return_initiated,
            SUM(event_type = 'returned') AS returned,
            SUM(event_type = 'rejected') AS rejected

        FROM delivery_history dh
        WHERE dh.delivery_person_id = ?
        ${dateCondition}
    `, params));

    const kpis = kpiRows[0] || {};

    return {
        period,
        kpis: {
            total_events: Number(kpis.total_events || 0),
            accepted: Number(kpis.accepted || 0),
            picked_up: Number(kpis.picked_up || 0),
            out_for_delivery: Number(kpis.out_for_delivery || 0),
            delivered: Number(kpis.delivered || 0),
            delivery_attempted: Number(kpis.delivery_attempted || 0),
            rescheduled: Number(kpis.rescheduled || 0),
            return_initiated: Number(kpis.return_initiated || 0),
            returned: Number(kpis.returned || 0),
            rejected: Number(kpis.rejected || 0)
        },
        history
    };
}

async function getDeliveryDashboard(deliveryPersonId) {

    await assertRoleUser(deliveryPersonId, "delivery");

    const id = requiredId(
        deliveryPersonId,
        "deliveryPersonId"
    );

    // 1. Today's overview

    const overviewResult = rows(await query(`
        SELECT

            /* Assignments created today */
            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                WHERE da.delivery_person_id = ?
                  AND DATE(da.assigned_at) = CURDATE()
            ) AS assignedOrders,

            /* Waiting for delivery person's response */
            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                WHERE da.delivery_person_id = ?
                  AND da.assignment_status = 'pending'
            ) AS readyToAccept,

            /* Currently out for delivery */
            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.delivery_person_id = ?
                  AND da.assignment_status IN (
                      'accepted',
                      'picked_up'
                  )
                  AND LOWER(o.order_status) = 'out_for_delivery'
            ) AS outForDelivery,

            /* Delivered today */
            (
                SELECT COUNT(DISTINCT dh.order_id)
                FROM delivery_history dh
                WHERE dh.delivery_person_id = ?
                  AND dh.event_type = 'delivered'
                  AND DATE(dh.event_time) = CURDATE()
            ) AS delivered,

            /* Failed delivery attempts and returns today */
            (
                SELECT COUNT(*)
                FROM delivery_history dh
                WHERE dh.delivery_person_id = ?
                  AND dh.event_type IN (
                      'delivery_attempted',
                      'returned'
                  )
                  AND DATE(dh.event_time) = CURDATE()
            ) AS failedReturned,

            /* COD still to collect for active deliveries */
            (
                SELECT COALESCE(SUM(
                    CASE
                        WHEN o.cod_amount > 0
                            THEN o.cod_amount
                        ELSE o.grand_total
                    END
                ), 0)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.delivery_person_id = ?
                  AND LOWER(o.order_status) = 'out_for_delivery'
                  AND LOWER(o.payment_method) = 'cod'
            ) AS codToCollect

    `, [
        id,
        id,
        id,
        id,
        id,
        id
    ]));


    // 2. COD pending submission

    const pendingCODResult = rows(await query(`
        SELECT COALESCE(SUM(cc.collected_amount), 0)
            AS pendingSubmission

        FROM cod_collections cc

        WHERE cc.delivery_person_id = ?
          AND cc.collection_status = 'collected'
          AND cc.settlement_id IS NULL
    `, [id]));


    // 3. COD submitted to manager

    const submittedCODResult = rows(await query(`
        SELECT COALESCE(SUM(csi.amount), 0)
            AS submittedToManager

        FROM cash_settlement_items csi

        INNER JOIN cash_settlements cs
            ON cs.id = csi.settlement_id

        WHERE cs.from_user_id = ?
          AND cs.settlement_type = 'delivery_to_manager'
          AND cs.settlement_status IN (
              'submitted',
              'partially_received',
              'received'
          )
    `, [id]));


    // 4. Recent active deliveries

    const recentOrders = rows(await query(`
        SELECT
            o.id,
            o.order_number,
            o.order_status,
            o.payment_method,
            o.payment_status,
            o.grand_total,
            o.cod_amount,
            o.order_date,

            da.id AS assignment_id,
            da.assignment_status,
            da.assigned_at,

            o.first_name,
            o.last_name,
            o.contact_name,
            o.contact_mobile,

            o.address_line1,
            o.address_line2,
            o.landmark,
            o.city,
            o.state,
            o.country,
            o.pincode,

            o.address_snapshot

        FROM delivery_assignments da

        INNER JOIN orders o
            ON o.id = da.order_id

        WHERE da.delivery_person_id = ?
          AND LOWER(o.order_status) = 'out_for_delivery'

        ORDER BY da.assigned_at DESC

        LIMIT 10
    `, [id]));


    // 5. Return dashboard data

    const overview = overviewResult[0] || {};

    const codSummary = {
        pendingSubmission: Number(
            pendingCODResult[0]?.pendingSubmission || 0
        ),

        submittedToManager: Number(
            submittedCODResult[0]?.submittedToManager || 0
        )
    };

    return {
        overview: {
            assignedOrders: Number(
                overview.assignedOrders || 0
            ),

            readyToAccept: Number(
                overview.readyToAccept || 0
            ),

            outForDelivery: Number(
                overview.outForDelivery || 0
            ),

            delivered: Number(
                overview.delivered || 0
            ),

            failedReturned: Number(
                overview.failedReturned || 0
            ),

            codToCollect: Number(
                overview.codToCollect || 0
            )
        },

        codSummary,

        recentOrders
    };
}

async function getManagerDashboard() {
    const result = rows(await query(`
        SELECT
            COUNT(*) AS totalOrders,

            SUM(
                CASE
                    WHEN LOWER(order_status) IN (
                        'order_placed',
                        'order_confirmed',
                        'confirmed',
                        'processing',
                        'ready_for_delivery',
                        'out_for_delivery'
                    ) THEN 1
                    ELSE 0
                END
            ) AS activeOrders,

            SUM(
                CASE
                    WHEN LOWER(order_status) IN (
                        'order_placed',
                        'pending_confirmation'
                    ) THEN 1
                    ELSE 0
                END
            ) AS pendingConfirmation,

            SUM(
                CASE
                    WHEN LOWER(order_status) IN (
                        'order_confirmed',
                        'confirmed',
                        'processing',
                        'ready_for_delivery'
                    ) THEN 1
                    ELSE 0
                END
            ) AS confirmedOrders,

            SUM(
                CASE
                    WHEN LOWER(order_status) = 'out_for_delivery'
                    THEN 1 ELSE 0
                END
            ) AS outForDelivery,

            SUM(
                CASE
                    WHEN LOWER(order_status) = 'delivered'
                    THEN 1 ELSE 0
                END
            ) AS deliveredOrders,

            SUM(
                CASE
                    WHEN LOWER(order_status) = 'returned'
                    THEN 1 ELSE 0
                END
            ) AS returnedOrders,

            SUM(
                CASE
                    WHEN LOWER(payment_status) IN (
                        'paid',
                        'completed',
                        'success'
                    )
                    THEN grand_total
                    ELSE 0
                END
            ) AS totalPaymentReceived,

            SUM(
                CASE
                    WHEN LOWER(payment_method) IN (
                        'online',
                        'upi',
                        'card',
                        'payment_gateway'
                    )
                    AND LOWER(payment_status) IN (
                        'paid',
                        'completed',
                        'success'
                    )
                    THEN grand_total
                    ELSE 0
                END
            ) AS onlinePayments

        FROM orders
    `));

    const codResult = rows(await query(`
        SELECT COALESCE(SUM(collected_amount), 0) AS codCollected
        FROM cod_collections
        WHERE collection_status = 'collected'
    `));

    const handoverResult = rows(await query(`
        SELECT COALESCE(SUM(submitted_amount), 0) AS pendingAdminHandover
        FROM cash_settlements
        WHERE settlement_type = 'manager_to_admin'
          AND settlement_status IN (
              'submitted',
              'partially_received'
          )
    `));

    const data = result[0] || {};

    return {
        orderOverview: {
            totalOrders: Number(data.totalOrders || 0),
            activeOrders: Number(data.activeOrders || 0),
            pendingConfirmation: Number(data.pendingConfirmation || 0),
            confirmedOrders: Number(data.confirmedOrders || 0),
            outForDelivery: Number(data.outForDelivery || 0),
            deliveredOrders: Number(data.deliveredOrders || 0),
            returnedOrders: Number(data.returnedOrders || 0)
        },

        paymentOverview: {
            totalPaymentReceived: Number(
                data.totalPaymentReceived || 0
            ),
            onlinePayments: Number(
                data.onlinePayments || 0
            ),
            codCollected: Number(
                codResult[0]?.codCollected || 0
            ),
            pendingAdminHandover: Number(
                handoverResult[0]?.pendingAdminHandover || 0
            )
        }
    };
}
async function getAdminDashboard() {

    const kpiResult = rows(await query(`
        SELECT

            /* USERS */
            (
                SELECT COUNT(*)
                FROM users
                WHERE deleted_at IS NULL
            ) AS totalUsers,

            /* ORDERS */
            (
                SELECT COUNT(*)
                FROM orders
            ) AS totalOrders,

            /* ACTIVE ORDERS */
            (
                SELECT COUNT(*)
                FROM orders
                WHERE LOWER(order_status) IN (
                    'order_placed',
                    'confirmed',
                    'processing',
                    'ready_for_dispatch',
                    'assigned',
                    'accepted',
                    'picked_up',
                    'out_for_delivery',
                    'delivery_attempted',
                    'rescheduled',
                    'return_initiated'
                )
            ) AS activeOrders,

            /* DELIVERED */
            (
                SELECT COUNT(*)
                FROM orders
                WHERE LOWER(order_status) = 'delivered'
            ) AS deliveredOrders,

            /* ONLINE PAYMENT */
            (
                SELECT COALESCE(SUM(grand_total), 0)
                FROM orders
                WHERE LOWER(payment_method) = 'online'
                  AND LOWER(payment_status) = 'paid'
            ) AS onlinePayments,

            /* PRODUCTS */
            (
                SELECT COUNT(*)
                FROM products
                WHERE deleted_at IS NULL
            ) AS totalProducts

    `));

    /* COD ACTUALLY COLLECTED */

    const codResult = rows(await query(`
        SELECT COALESCE(SUM(collected_amount), 0) AS codCollected
        FROM cod_collections
        WHERE collection_status IN (
            'collected',
            'partial',
            'discrepancy'
        )
    `));

    /* RECENT 5 ORDERS */

    const recentOrders = rows(await query(`
        SELECT
            id,
            order_number,
            order_status,
            payment_method,
            payment_status,
            grand_total,
            order_date,
            first_name,
            last_name,
            contact_name,
            contact_mobile
        FROM orders
        ORDER BY id DESC
        LIMIT 5
    `));

    const kpi = kpiResult[0] || {};

    const onlinePayments = Number(
        kpi.onlinePayments || 0
    );

    const codCollected = Number(
        codResult[0]?.codCollected || 0
    );

    return {

        overview: {
            totalUsers: Number(kpi.totalUsers || 0),
            totalOrders: Number(kpi.totalOrders || 0),
            activeOrders: Number(kpi.activeOrders || 0),
            deliveredOrders: Number(kpi.deliveredOrders || 0),
            onlinePayments,
            codCollected,
            totalRevenue: onlinePayments + codCollected,
            totalProducts: Number(kpi.totalProducts || 0)
        },

        recentOrders

    };
}

async function getAdminDeliveryPersons() {

    const deliveryPersons = rows(await query(`
        SELECT
            u.id,
            u.full_name,
            u.full_name as last_name,
            u.mobile,
            u.status,

            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                WHERE da.delivery_person_id = u.id
            ) AS totalAssigned,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                WHERE da.delivery_person_id = u.id
                  AND da.assignment_status = 'accepted'
            ) AS accepted,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.delivery_person_id = u.id
                  AND LOWER(o.order_status) = 'out_for_delivery'
            ) AS outForDelivery,

            (
                SELECT COUNT(DISTINCT dh.order_id)
                FROM delivery_history dh
                WHERE dh.delivery_person_id = u.id
                  AND dh.event_type = 'delivered'
            ) AS delivered,

            (
                SELECT COUNT(*)
                FROM delivery_history dh
                WHERE dh.delivery_person_id = u.id
                  AND dh.event_type = 'delivery_attempted'
            ) AS failed,

            (
                SELECT COUNT(DISTINCT dh.order_id)
                FROM delivery_history dh
                WHERE dh.delivery_person_id = u.id
                  AND dh.event_type = 'returned'
            ) AS returned,

            (
                SELECT COALESCE(SUM(cc.collected_amount), 0)
                FROM cod_collections cc
                WHERE cc.delivery_person_id = u.id
                  AND cc.collection_status = 'collected'
                  AND cc.settlement_id IS NULL
            ) AS cashWithPerson

        FROM users u

        WHERE LOWER(u.user_role) = 'delivery'
          AND u.deleted_at IS NULL

        ORDER BY u.id DESC
    `));

    return deliveryPersons.map(person => ({
        ...person,
        totalAssigned: Number(person.totalAssigned || 0),
        accepted: Number(person.accepted || 0),
        outForDelivery: Number(person.outForDelivery || 0),
        delivered: Number(person.delivered || 0),
        failed: Number(person.failed || 0),
        returned: Number(person.returned || 0),
        cashWithPerson: Number(person.cashWithPerson || 0)
    }));
}
async function getAdminDeliveryPersonDetails(deliveryPersonId) {

    const id = requiredId(
        deliveryPersonId,
        "deliveryPersonId"
    );

    const profileResult = rows(await query(`
        SELECT
            u.id,
            u.full_name,
            u.full_name as last_name,
            u.mobile,
            u.status,
            u.user_role
        FROM users u
        WHERE u.id = ?
          AND LOWER(u.user_role) = 'delivery'
          AND u.deleted_at IS NULL
        LIMIT 1
    `, [id]));

    if (!profileResult.length) {
        throw httpError(404, "Delivery person not found");
    }

    const profile = profileResult[0];

    /* DELIVERY PERFORMANCE */

    const performanceResult = rows(await query(`
        SELECT

            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                WHERE da.delivery_person_id = ?
            ) AS totalAssigned,

            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                WHERE da.delivery_person_id = ?
                  AND da.assignment_status = 'accepted'
            ) AS accepted,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.delivery_person_id = ?
                  AND LOWER(o.order_status) = 'out_for_delivery'
            ) AS outForDelivery,

            (
                SELECT COUNT(DISTINCT dh.order_id)
                FROM delivery_history dh
                WHERE dh.delivery_person_id = ?
                  AND dh.event_type = 'delivered'
            ) AS delivered,

            (
                SELECT COUNT(*)
                FROM delivery_history dh
                WHERE dh.delivery_person_id = ?
                  AND dh.event_type = 'delivery_attempted'
            ) AS failed,

            (
                SELECT COUNT(DISTINCT dh.order_id)
                FROM delivery_history dh
                WHERE dh.delivery_person_id = ?
                  AND dh.event_type = 'returned'
            ) AS returned

    `, [id, id, id, id, id, id]));

    /* COD SUMMARY */

    const codResult = rows(await query(`
        SELECT

            COALESCE(SUM(
                CASE
                    WHEN LOWER(o.payment_method) = 'cod'
                    THEN COALESCE(o.cod_amount, o.grand_total)
                    ELSE 0
                END
            ), 0) AS totalCOD,

            COALESCE(SUM(cc.collected_amount), 0)
                AS collected,

            COALESCE(SUM(
                CASE
                    WHEN cc.settlement_id IS NULL
                    THEN cc.collected_amount
                    ELSE 0
                END
            ), 0) AS cashWithPerson

        FROM delivery_assignments da

        INNER JOIN orders o
            ON o.id = da.order_id

        LEFT JOIN cod_collections cc
            ON cc.order_id = o.id
           AND cc.delivery_person_id = da.delivery_person_id

        WHERE da.delivery_person_id = ?
          AND LOWER(o.payment_method) = 'cod'
    `, [id]));

    /* CASH HANDED OVER */

    const handedOverResult = rows(await query(`
        SELECT
            COALESCE(SUM(csi.amount), 0) AS handedOver

        FROM cash_settlement_items csi

        INNER JOIN cash_settlements cs
            ON cs.id = csi.settlement_id

        INNER JOIN cod_collections cc
            ON cc.id = csi.cod_collection_id

        WHERE cc.delivery_person_id = ?
          AND cs.settlement_type = 'delivery_to_manager'
          AND cs.settlement_status = 'received'
    `, [id]));

    /* ASSIGNED ORDERS */

    const assignedOrders = rows(await query(`
        SELECT

            da.id AS assignmentId,
            da.assignment_number,
            da.assignment_status,
            da.assigned_at,
            da.responded_at,
            da.picked_up_at,
            da.completed_at,
            da.rejection_reason,
            da.reassignment_reason,
            da.remarks AS assignmentRemarks,

            o.id AS orderId,
            o.order_number,
            o.order_status,
            o.payment_method,
            o.payment_status,
            o.grand_total,
            o.cod_amount,
            o.order_date,
            o.address_snapshot,
            o.first_name,
            o.last_name,
            o.contact_name,
            o.contact_mobile,
            o.address_line1,
            o.address_line2,
            o.landmark,
            o.city,
            o.state,
            o.country,
            o.pincode,

            assigner.full_name AS assignedByFirstName,
            assigner.full_name AS assignedByLastName,

            cc.id AS codCollectionId,
            cc.expected_amount,
            cc.collected_amount,
            cc.pending_amount,
            cc.collection_status,
            cc.collection_method,
            cc.collected_at,
            cc.remarks AS collectionRemarks,
            cc.settlement_id,

            cs.settlement_number,
            cs.settlement_status,
            cs.submitted_amount,
            cs.received_amount,
            cs.confirmed_at AS settlementConfirmedAt

        FROM delivery_assignments da

        INNER JOIN orders o
            ON o.id = da.order_id

        LEFT JOIN users assigner
            ON assigner.id = da.assigned_by

        LEFT JOIN cod_collections cc
            ON cc.order_id = o.id
           AND cc.delivery_person_id = da.delivery_person_id

        LEFT JOIN cash_settlements cs
            ON cs.id = cc.settlement_id

        WHERE da.delivery_person_id = ?

        ORDER BY da.assigned_at DESC
    `, [id]));

    /* DELIVERY HISTORY */

    const deliveryHistory = rows(await query(`
        SELECT
            dh.id,
            dh.order_id,
            dh.assignment_id,
            dh.event_type,
            dh.attempt_number,
            dh.failure_reason,
            dh.rescheduled_date,
            dh.remarks,
            dh.event_time

        FROM delivery_history dh

        WHERE dh.delivery_person_id = ?

        ORDER BY dh.event_time DESC

        LIMIT 200
    `, [id]));

    const performance = performanceResult[0] || {};
    const cod = codResult[0] || {};

    const totalCOD = Number(cod.totalCOD || 0);
    const collected = Number(cod.collected || 0);
    const handedOver = Number(
        handedOverResult[0]?.handedOver || 0
    );

    return {

        profile,

        performance: {
            totalAssigned: Number(
                performance.totalAssigned || 0
            ),
            accepted: Number(
                performance.accepted || 0
            ),
            outForDelivery: Number(
                performance.outForDelivery || 0
            ),
            delivered: Number(
                performance.delivered || 0
            ),
            failed: Number(
                performance.failed || 0
            ),
            returned: Number(
                performance.returned || 0
            )
        },

        codSummary: {
            totalCOD,
            collected,
            cashWithPerson: Number(
                cod.cashWithPerson || 0
            ),
            handedOver,
            notCollected: Math.max(
                totalCOD - collected,
                0
            )
        },

        assignedOrders,

        deliveryHistory

    };
}
async function getAdminManagerPersons() {

    const result = rows(await query(`
        SELECT
            u.id,
            u.full_name,
            u.mobile,
            u.status,

            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                WHERE da.assigned_by = u.id
            ) AS assignedOrders,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.assigned_by = u.id
                  AND LOWER(o.order_status) IN (
                      'confirmed',
                      'processing',
                      'ready_for_delivery',
                      'ready_for_dispatch'
                  )
            ) AS confirmedOrders,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.assigned_by = u.id
                  AND LOWER(o.order_status) = 'out_for_delivery'
            ) AS outForDelivery,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.assigned_by = u.id
                  AND LOWER(o.order_status) = 'delivered'
            ) AS deliveredOrders,

            (
                SELECT COALESCE(SUM(cs.submitted_amount), 0)
                FROM cash_settlements cs
                WHERE cs.from_user_id = u.id
                  AND cs.settlement_type = 'manager_to_admin'
                  AND cs.settlement_status IN (
                      'submitted',
                      'partially_received'
                  )
            ) AS pendingCODHandover

        FROM users u

        WHERE LOWER(u.user_role) = 'manager'
          AND u.deleted_at IS NULL

        ORDER BY u.id DESC
    `));

    return result.map(manager => ({
        ...manager,
        assignedOrders: Number(manager.assignedOrders || 0),
        confirmedOrders: Number(manager.confirmedOrders || 0),
        outForDelivery: Number(manager.outForDelivery || 0),
        deliveredOrders: Number(manager.deliveredOrders || 0),
        pendingCODHandover: Number(manager.pendingCODHandover || 0)
    }));
}
async function getAdminManagerPersonDetails(managerId) {

    const id = requiredId(managerId, "managerId");

    /* PROFILE */

    const profileResult = rows(await query(`
        SELECT
            id,
            full_name,
            mobile,
            status,
            user_role
        FROM users
        WHERE id = ?
          AND LOWER(user_role) = 'manager'
          AND deleted_at IS NULL
        LIMIT 1
    `, [id]));

    if (!profileResult.length) {
        throw httpError(404, "Manager not found");
    }

    /* PERFORMANCE */

    const performanceResult = rows(await query(`
        SELECT

            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                WHERE da.assigned_by = ?
            ) AS totalAssigned,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.assigned_by = ?
                  AND LOWER(o.order_status) IN (
                      'confirmed',
                      'processing',
                      'ready_for_delivery',
                      'ready_for_dispatch'
                  )
            ) AS confirmedOrders,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.assigned_by = ?
                  AND LOWER(o.order_status) = 'out_for_delivery'
            ) AS outForDelivery,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.assigned_by = ?
                  AND LOWER(o.order_status) = 'delivered'
            ) AS deliveredOrders,

            (
                SELECT COUNT(DISTINCT da.order_id)
                FROM delivery_assignments da
                INNER JOIN orders o
                    ON o.id = da.order_id
                WHERE da.assigned_by = ?
                  AND LOWER(o.order_status) = 'returned'
            ) AS returnedOrders

    `, [id, id, id, id, id]));

    /* MANAGER TO ADMIN SETTLEMENTS */

    const settlementSummary = rows(await query(`
        SELECT

            COALESCE(SUM(submitted_amount), 0)
                AS totalSubmitted,

            COALESCE(SUM(received_amount), 0)
                AS totalReceived,

            COALESCE(SUM(
                CASE
                    WHEN settlement_status IN (
                        'submitted',
                        'partially_received'
                    )
                    THEN submitted_amount - received_amount
                    ELSE 0
                END
            ), 0) AS pendingHandover

        FROM cash_settlements

        WHERE from_user_id = ?
          AND settlement_type = 'manager_to_admin'
    `, [id]));

    /* ORDERS ASSIGNED BY MANAGER */

    const managerOrders = rows(await query(`
        SELECT

            da.id AS assignmentId,
            da.assignment_number,
            da.assignment_status,
            da.assigned_at,
            da.responded_at,
            da.picked_up_at,
            da.completed_at,
            da.remarks AS assignmentRemarks,

            o.id AS orderId,
            o.order_number,
            o.order_status,
            o.payment_method,
            o.payment_status,
            o.grand_total,
            o.cod_amount,
            o.order_date,
            o.first_name as full_name,
            o.contact_name,
            o.contact_mobile,
            o.address_snapshot,
            o.address_line1,
            o.address_line2,
            o.landmark,
            o.city,
            o.state,
            o.country,
            o.pincode,

            dp.full_name AS deliveryPersonName,
            dp.mobile AS deliveryPersonMobile,

            cc.expected_amount,
            cc.collected_amount,
            cc.pending_amount,
            cc.collection_status,
            cc.collection_method,
            cc.collected_at,
            cc.remarks AS collectionRemarks,

            cs.id AS settlementId,
            cs.settlement_number,
            cs.settlement_status,
            cs.submitted_amount,
            cs.received_amount,
            cs.confirmed_at AS settlementConfirmedAt

        FROM delivery_assignments da

        INNER JOIN orders o
            ON o.id = da.order_id

        LEFT JOIN users dp
            ON dp.id = da.delivery_person_id

        LEFT JOIN cod_collections cc
            ON cc.order_id = da.order_id
           AND cc.delivery_person_id = da.delivery_person_id

        LEFT JOIN cash_settlements cs
            ON cs.id = cc.settlement_id

        WHERE da.assigned_by = ?

        ORDER BY da.assigned_at DESC

    `, [id]));

    /* SETTLEMENT HISTORY */

    const settlementHistory = rows(await query(`
        SELECT
            id,
            settlement_number,
            settlement_type,
            from_user_id,
            to_user_id,
            total_amount,
            submitted_amount,
            received_amount,
            difference_amount,
            settlement_status,
            submitted_at,
            confirmed_at,
            receipt_number,
            remarks

        FROM cash_settlements

        WHERE from_user_id = ?
          AND settlement_type = 'manager_to_admin'

        ORDER BY id DESC
    `, [id]));

    const performance = performanceResult[0] || {};
    const settlement = settlementSummary[0] || {};

    return {

        profile: profileResult[0],

        performance: {
            totalAssigned: Number(
                performance.totalAssigned || 0
            ),
            confirmedOrders: Number(
                performance.confirmedOrders || 0
            ),
            outForDelivery: Number(
                performance.outForDelivery || 0
            ),
            deliveredOrders: Number(
                performance.deliveredOrders || 0
            ),
            returnedOrders: Number(
                performance.returnedOrders || 0
            )
        },

        codSummary: {
            totalSubmitted: Number(
                settlement.totalSubmitted || 0
            ),
            totalReceived: Number(
                settlement.totalReceived || 0
            ),
            pendingHandover: Number(
                settlement.pendingHandover || 0
            )
        },

        managerOrders,

        settlementHistory

    };
}

async function getAdminOrders(filters = {}) {

    const params = [];
    let where = 'WHERE 1=1';

    // Order status filter
    if (filters.status) {
        where += ' AND LOWER(o.order_status) = LOWER(?)';
        params.push(filters.status);
    }

    // Payment method filter
    if (filters.paymentMethod) {
        where += ' AND LOWER(o.payment_method) = LOWER(?)';
        params.push(filters.paymentMethod);
    }

    // Search
    if (filters.search) {
        const search = `%${filters.search.trim()}%`;

        where += ` AND (
            o.order_number LIKE ?
            OR o.contact_name LIKE ?
            OR o.contact_mobile LIKE ?
            OR CAST(o.id AS CHAR) LIKE ?
        )`;

        params.push(search, search, search, search);
    }

    const result = rows(await query(`
        SELECT
            o.*,

            (
                SELECT COUNT(*)
                FROM delivery_assignments da
                WHERE da.order_id = o.id
            ) AS deliveryAssignmentCount,

            (
                SELECT COUNT(*)
                FROM delivery_history dh
                WHERE dh.order_id = o.id
            ) AS deliveryEventCount,

            (
                SELECT COALESCE(SUM(cc.collected_amount), 0)
                FROM cod_collections cc
                WHERE cc.order_id = o.id
            ) AS codCollected

        FROM orders o

        ${where}

        ORDER BY o.id DESC
    `, params));

    return result.map(order => ({
        ...order,
        deliveryAssignmentCount: Number(
            order.deliveryAssignmentCount || 0
        ),
        deliveryEventCount: Number(
            order.deliveryEventCount || 0
        ),
        codCollected: Number(
            order.codCollected || 0
        )
    }));
}
async function getAdminOrderDetails(orderId) {

    const id = requiredId(orderId, 'orderId');

    // 1. Order
    const orderResult = rows(await query(`
        SELECT *
        FROM orders
        WHERE id = ?
        LIMIT 1
    `, [id]));

    if (!orderResult.length) {
        throw httpError('Order not found', 404);
    }

    const order = orderResult[0];

    // 2. Delivery assignments
    const assignments = rows(await query(`
        SELECT

            da.*,

            dp.full_name AS deliveryPersonName,
            dp.mobile AS deliveryPersonMobile,

            manager.full_name AS assignedByName,
            manager.mobile AS assignedByMobile

        FROM delivery_assignments da

        LEFT JOIN users dp
            ON dp.id = da.delivery_person_id

        LEFT JOIN users manager
            ON manager.id = da.assigned_by

        WHERE da.order_id = ?

        ORDER BY da.assignment_number DESC, da.id DESC
    `, [id]));

    // 3. Delivery history
    const deliveryHistory = rows(await query(`
        SELECT
            dh.*,
            dp.full_name AS deliveryPersonName

        FROM delivery_history dh

        LEFT JOIN users dp
            ON dp.id = dh.delivery_person_id

        WHERE dh.order_id = ?

        ORDER BY dh.event_time DESC, dh.id DESC
    `, [id]));

    // 4. Order status history
    const statusHistory = rows(await query(`
        SELECT
            osh.*,
            u.full_name AS changedByName

        FROM order_status_history osh

        LEFT JOIN users u
            ON u.id = osh.changed_by

        WHERE osh.order_id = ?

        ORDER BY osh.created_at DESC, osh.id DESC
    `, [id]));

    // 5. COD collections
    const codCollections = rows(await query(`
        SELECT
            cc.*,
            dp.full_name AS deliveryPersonName,
            dp.mobile AS deliveryPersonMobile

        FROM cod_collections cc

        LEFT JOIN users dp
            ON dp.id = cc.delivery_person_id

        WHERE cc.order_id = ?

        ORDER BY cc.id DESC
    `, [id]));

    // 6. Settlements associated with this order
    const settlementHistory = rows(await query(`
        SELECT

            csi.id AS settlementItemId,
            csi.amount AS itemAmount,
            csi.cod_collection_id,

            cs.id AS settlementId,
            cs.settlement_number,
            cs.settlement_type,
            cs.from_user_id,
            cs.to_user_id,
            cs.total_amount,
            cs.submitted_amount,
            cs.received_amount,
            cs.difference_amount,
            cs.settlement_status,
            cs.submitted_at,
            cs.confirmed_at,
            cs.confirmed_by,
            cs.receipt_number,
            cs.remarks,

            sender.full_name AS senderName,
            receiver.full_name AS receiverName,
            confirmer.full_name AS confirmedByName

        FROM cash_settlement_items csi

        INNER JOIN cash_settlements cs
            ON cs.id = csi.settlement_id

        LEFT JOIN users sender
            ON sender.id = cs.from_user_id

        LEFT JOIN users receiver
            ON receiver.id = cs.to_user_id

        LEFT JOIN users confirmer
            ON confirmer.id = cs.confirmed_by

        WHERE csi.order_id = ?

        ORDER BY cs.id DESC
    `, [id]));

    // 7.refund histru
    const refundResult = await query(
    `SELECT
        r.*,
        u.full_name AS processed_by_name
     FROM order_refunds r
     LEFT JOIN users u
        ON u.id = r.processed_by
     WHERE r.order_id = ?
     ORDER BY r.created_at DESC`,
    [orderId]
);
const paymentTransactions =   await getAdminOrderPaymentTransactions(id);

    return {

        order,

        assignments,

        deliveryHistory,

        statusHistory,
        paymentTransactions,

        codCollections,

        settlementHistory,
        refunds: rows(refundResult)

    };
}


async function adminCancelOrder({
    orderId,
    adminId,
    reason
}) {
    const id = requiredId(orderId, 'orderId');
    const admin = requiredId(adminId, 'adminId');
    const cancellationReason = requiredText(reason, 'reason');

    const orderRows = rows(await query(`
        SELECT id, order_status
        FROM orders
        WHERE id = ?
        LIMIT 1
    `, [id]));

    if (!orderRows.length) {
        throw httpError('Order not found', 404);
    }

    const order = orderRows[0];
    const status = String(order.order_status || '').toLowerCase();

    const blockedStatuses = [
        'delivered',
        'cancelled',
        'returned'
    ];

    if (blockedStatuses.includes(status)) {
        throw httpError(
            `Cannot cancel an order with status ${status}`,
            400
        );
    }

    await withTransaction(async (connection) => {
        await connection.query(`
            UPDATE orders
            SET order_status = 'cancelled'
            WHERE id = ?
        `, [id]);

        await connection.query(`
            INSERT INTO order_status_history
                (order_id, status, changed_by, remarks, created_at)
            VALUES (?, 'cancelled', ?, ?, NOW())
        `, [id, admin, cancellationReason]);

        await connection.query(`
            UPDATE delivery_assignments
            SET assignment_status = 'cancelled',
                remarks = ?
            WHERE order_id = ?
              AND assignment_status IN (
                'pending',
                'accepted',
                'picked_up'
              )
        `, [
            `Order cancelled by Admin: ${cancellationReason}`,
            id
        ]);
    });

    return {
        success: true,
        message: 'Order cancelled successfully',
        orderId: id
    };
}


async function adminAssignOrder({
    orderId,
    deliveryPersonId,
    adminId,
    remarks
}) {
    const id = requiredId(orderId, 'orderId');
    const personId = requiredId(
        deliveryPersonId,
        'deliveryPersonId'
    );
    const admin = requiredId(adminId, 'adminId');

    const assignmentRemarks = optionalText(remarks);

    const orderRows = rows(await query(`
        SELECT id, order_status
        FROM orders
        WHERE id = ?
        LIMIT 1
    `, [id]));

    if (!orderRows.length) {
        throw httpError('Order not found', 404);
    }

    const order = orderRows[0];

    const blockedStatuses = [
        'delivered',
        'cancelled',
        'returned'
    ];

    if (blockedStatuses.includes(
        String(order.order_status || '').toLowerCase()
    )) {
        throw httpError(
            'This order cannot be assigned in its current status',
            400
        );
    }

    const personRows = rows(await query(`
        SELECT id, full_name, user_role, status
        FROM users
        WHERE id = ?
          AND deleted_at IS NULL
        LIMIT 1
    `, [personId]));

    if (!personRows.length) {
        throw httpError('Delivery person not found', 404);
    }

    const person = personRows[0];

    if (person.user_role !== 'delivery_person') {
        throw httpError(
            'Selected user is not a delivery person',
            400
        );
    }

    if (
        person.status &&
        String(person.status).toLowerCase() !== 'active'
    ) {
        throw httpError(
            'Delivery person is not active',
            400
        );
    }

    const activeRows = rows(await query(`
        SELECT id, delivery_person_id
        FROM delivery_assignments
        WHERE order_id = ?
          AND assignment_status IN (
            'pending',
            'accepted',
            'picked_up'
          )
        ORDER BY id DESC
    `, [id]));

    if (
        activeRows.length &&
        Number(activeRows[0].delivery_person_id) === personId
    ) {
        throw httpError(
            'This order is already assigned to this delivery person',
            400
        );
    }

    const assignmentNumberRows = rows(await query(`
        SELECT COALESCE(MAX(assignment_number), 0) AS maxNumber
        FROM delivery_assignments
        WHERE order_id = ?
    `, [id]));

    const nextAssignmentNumber =
        Number(assignmentNumberRows[0]?.maxNumber || 0) + 1;

    const assignmentId = await withTransaction(
        async (connection) => {

            await connection.query(`
                UPDATE delivery_assignments
                SET assignment_status = 'cancelled',
                    reassignment_reason = ?
                WHERE order_id = ?
                  AND assignment_status IN (
                    'pending',
                    'accepted',
                    'picked_up'
                  )
            `, [
                assignmentRemarks || 'Reassigned by Admin',
                id
            ]);

            const [result] = await connection.query(`
                INSERT INTO delivery_assignments (
                    order_id,
                    delivery_person_id,
                    assigned_by,
                    assignment_number,
                    assignment_status,
                    assigned_at,
                    remarks
                )
                VALUES (?, ?, ?, ?, 'pending', NOW(), ?)
            `, [
                id,
                personId,
                admin,
                nextAssignmentNumber,
                assignmentRemarks
            ]);

            const newAssignmentId = result.insertId;

            await connection.query(`
                INSERT INTO delivery_history (
                    order_id,
                    assignment_id,
                    delivery_person_id,
                    event_type,
                    attempt_number,
                    remarks,
                    event_time
                )
                VALUES (
                    ?, ?, ?, 'assigned', ?, ?, NOW()
                )
            `, [
                id,
                newAssignmentId,
                personId,
                nextAssignmentNumber,
                assignmentRemarks || 'Assigned by Admin'
            ]);

            return newAssignmentId;
        }
    );

    return {
        success: true,
        message: 'Delivery person assigned successfully',
        assignmentId,
        assignmentNumber: nextAssignmentNumber,
        deliveryPerson: person.full_name
    };
}


async function getAdminDeliveryExceptions() {

    return rows(await query(`
        SELECT
            dh.*,
            o.order_number,
            o.order_status,
            o.contact_name,
            o.contact_mobile,
            dp.full_name AS deliveryPersonName,
            dp.mobile AS deliveryPersonMobile
        FROM delivery_history dh
        LEFT JOIN orders o
            ON o.id = dh.order_id
        LEFT JOIN users dp
            ON dp.id = dh.delivery_person_id
        WHERE dh.event_type IN (
            'rejected',
            'delivery_attempted',
            'rescheduled',
            'return_initiated',
            'returned'
        )
        ORDER BY dh.event_time DESC, dh.id DESC
    `));
}



function refundNumber() {
    return 'REF-' + Date.now() + '-' +
        Math.floor(Math.random() * 1000);
}



exports.adminUpdateRefundStatus = async ({
    refundId,
    refundStatus,
    refundReference,
    refundMethod,
    remarks,
    adminId
}) => {
    refundId = requiredId(refundId, 'refundId');
    adminId = requiredId(adminId, 'adminId');

    const allowedStatuses = [
        'processing',
        'failed',
        'refunded'
    ];

    if (!allowedStatuses.includes(refundStatus)) {
        throw httpError('Invalid refund status', 400);
    }

    const refundResult = await query(
        `SELECT
            id,
            order_id,
            refund_amount,
            refund_status
         FROM order_refunds
         WHERE id = ?
         LIMIT 1`,
        [refundId]
    );

    const refund = rows(refundResult)[0];

    if (!refund) {
        throw httpError('Refund record not found', 404);
    }

    if (refund.refund_status === 'refunded') {
        throw httpError(
            'This refund is already marked as refunded',
            400
        );
    }

    if (
        refundStatus === 'refunded' &&
        !refundReference
    ) {
        throw httpError(
            'Refund reference is required to confirm refund',
            400
        );
    }

    await query(
        `UPDATE order_refunds
         SET refund_status = ?,
             refund_reference = COALESCE(?, refund_reference),
             refund_method = COALESCE(?, refund_method),
             remarks = COALESCE(?, remarks),
             processed_by = ?,
             processed_at = CASE
                 WHEN ? = 'refunded' THEN NOW()
                 ELSE processed_at
             END
         WHERE id = ?`,
        [
            refundStatus,
            optionalText(refundReference),
            optionalText(refundMethod),
            optionalText(remarks),
            adminId,
            refundStatus,
            refundId
        ]
    );

    return {
        success: true,
        refundId,
        orderId: refund.order_id,
        refundStatus,
        message: refundStatus === 'refunded'
            ? 'Refund marked as successfully refunded'
            : `Refund updated to ${refundStatus}`
    };
};

exports.getAdminOrderRefunds = async (orderId) => {
    orderId = requiredId(orderId, 'orderId');

    const result = await query(
        `SELECT
            r.*,
            u.full_name AS processed_by_name
         FROM order_refunds r
         LEFT JOIN users u
            ON u.id = r.processed_by
         WHERE r.order_id = ?
         ORDER BY r.created_at DESC`,
        [orderId]
    );

    return rows(result);
};
 

async function getAdminOrderPaymentTransactions(orderId) {
    const id = requiredId(orderId, "orderId");

    const result = rows(await query(`
        SELECT
            pt.id,
            pt.order_id,
            pt.attempt_number,

            pt.gateway_name,
            pt.gateway_order_id,
            pt.gateway_payment_id,

            pt.amount,
            pt.currency,
            pt.payment_method,
            pt.collection_type,

            pt.transaction_status,
            pt.settlement_status,
            pt.settlement_id,

            pt.failure_reason,

            pt.initiated_at,
            pt.completed_at,
            pt.created_at,
            pt.updated_at,

            pt.collected_by,

            u.full_name AS recorded_by_name

        FROM payment_transactions pt

        LEFT JOIN users u
            ON u.id = pt.collected_by

        WHERE pt.order_id = ?

        ORDER BY pt.created_at DESC, pt.id DESC
    `, [id]));

    return result;
}


module.exports = { getDeliveryDashboard,getManagerDashboard,getAdminDashboard,
  getAdminDeliveryPersons,
getAdminDeliveryPersonDetails,
getAdminManagerPersons,
getAdminManagerPersonDetails,
getAdminOrders,
getAdminOrderDetails,

adminCancelOrder,
adminAssignOrder,
getAdminDeliveryExceptions,
getAdminOrderPaymentTransactions,
  getDeliveryHistoryByPerson,getManagerCashHistory,getAdmins,listMyCODCollections,getAvailableCollectionsForManager,
  listMyAssignedOrders, assignOrder, respondAssignment, deliveryAction, recordCOD, createSettlement, confirmSettlement, getSettlementList, getOrderHistory, getUsersByRole, updateOrderStatus ,listMyAllAssignedOrders};
