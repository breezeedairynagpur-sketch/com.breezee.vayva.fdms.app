# manageOrderandCash module (VAYVA FDMS)

Express module for order delivery, COD collection, and cash settlement custody. Uses CommonJS.

## Files
- `manageOrderandCash.routes.js`: endpoints
- `manageOrderandCash.controller.js`: HTTP handlers and role checks
- `manageOrderandCash.service.js`: DB/business logic
- `manageOrderandCash.constants.js`: statuses/transitions
- `manageOrderandCash.validation.js`: basic input checks
- `manageOrderandCash.db.js`: DB adapter and transaction wrapper

## Mount
In your main router/server, mount your existing auth middleware and this router. Example:
```js
const manageOrderandCashRoutes = require('./modules/manageOrderandCash/manageOrderandCash.routes');
app.use('/api/manage-order-cash', authMiddleware, manageOrderandCashRoutes);
```
Update the DB import in `manageOrderandCash.db.js` if your pool is not at `src/config/db.js`. The module expects a mysql2/promise-compatible pool or a query-compatible DB object. `req.user` should contain `id` and `employee_role` (or `role`).

## API endpoints
| Method | Endpoint | Role |
|---|---|---|
| GET | `/delivery/assigned-orders` | delivery |
| POST | `/assignments` | manager |
| PATCH | `/assignments/:assignmentId/respond` | delivery |
| PATCH | `/orders/:orderId/delivery-action` | delivery |
| POST | `/orders/:orderId/cod-collection` | delivery |
| POST | `/settlements` | delivery or manager |
| PATCH | `/settlements/:settlementId/confirm` | manager or admin |
| GET | `/settlements` | delivery/manager/admin |
| GET | `/orders/:orderId/history` | manager/admin |
| GET | `/users/role/:role` | manager/admin |
| PATCH | `/orders/:orderId/status` | authenticated (validate permitted status in service) |

## Payload examples

### Assign
`POST /assignments`
```json
{ "orderId": 42, "deliveryPersonId": 8, "remarks": "Route A" }
```

### Accept/reject
`PATCH /assignments/12/respond`
```json
{ "accept": true }
```
Reject:
```json
{ "accept": false, "reason": "Vehicle issue" }
```

### Delivery action
`PATCH /orders/42/delivery-action`
```json
{ "status": "out_for_delivery", "remarks": "Leaving depot" }
```
Allowed actions in the transition matrix include `picked_up`, `out_for_delivery`, `delivery_attempted`, `rescheduled`, `return_initiated`, `delivered`, and `returned`, subject to the order's current state. Reschedule:
```json
{ "status": "rescheduled", "rescheduledDate": "2026-12-01", "reason": "Customer unavailable" }
```

### COD collection
`POST /orders/42/cod-collection`
```json
{ "amount": 750, "method": "cash", "remarks": "Collected at doorstep" }
```
`method` currently accepts values stored by your table; use `cash`, `upi`, or `other`.

### Settlement submission
`POST /settlements`
Delivery person to manager:
```json
{ "settlementType": "delivery_to_manager", "fromUserId": 8, "toUserId": 3, "collectionIds": [14, 15], "amount": 1250, "remarks": "Evening cash handover" }
```
Manager to admin:
```json
{ "settlementType": "manager_to_admin", "fromUserId": 3, "toUserId": 1, "collectionIds": [14, 15], "amount": 1250, "remarks": "Daily cash deposit" }
```

### Confirm settlement
`PATCH /settlements/7/confirm`
```json
{ "receivedAmount": 1250, "remarks": "Counted and received" }
```

## Important integration notes
1. The controller reads the authenticated actor from `req.user` or `req.auth`. Adapt it to your existing auth middleware.
2. Role names in this starter use `delivery`, `manager`, and `admin`. If your DB uses `delivery_person`, update role checks consistently.
3. `orders.total_amount`, `orders.payment_method`, `orders.payment_collection_status`, `orders.settlement_id`, `orders.updated_at`, and `orders.delivery_agent_id` are assumed.
4. `users` is assumed to contain `id`, `full_name`, `mobile`, `employee_role`, and optionally `status`.
5. The starter references `cod_collections.settlement_id`; add that column if missing. `cash_settlements.settlement_type` must allow `delivery_to_manager` and `manager_to_admin` (or map these to your enum).
6. Table columns for `order_status_history` and `delivery_history` must match insert statements. Adjust column names to your actual schema.
7. COD collection insert expects `cod_collections` as described in your draft. Ledger and settlement tables must likewise match the columns used here.
8. This is a scaffold, not production-ready until adapted and tested against the actual schema. Add OTP verification, idempotency, audit checks, authorization for manager/admin relationships, discrepancy reconciliation, and integration tests before live use.
9. Avoid arbitrary order status updates. Tighten the generic status endpoint with a role-specific transition matrix; the current dedicated delivery endpoint already checks delivery transitions.
10. If a transaction-capable pool is not available, transaction wrapper currently invokes the function without a DB transaction. Configure a mysql2/promise pool for atomic operations.
