# Hub Dashboard and Task Assignment Design

**Status:** Approved design — implementation not authorized
**Scope:** `shipments`, `tracking`

---

## 1. Hub Dashboard (`GET /api/v1/hub/dashboard`)

### 1.1 Access & Scoping

- **Allowed roles:** `HUB_MANAGER` (automatically locked to `user.branch_id`), `OPS` and `ADMIN` (must pass `?hub=<branch_id>` where `branch_type = HUB`; missing or non-`HUB` branch returns `400`, unknown branch returns `404`). If a `HUB_MANAGER` passes `?hub=<other_hub_id>`, return `404` (never leak another hub's existence or metrics).
- **Hub scope predicate (`hub_scope_q`):**
  A shipment belongs to hub `H` if `origin_hub_id = H` OR `destination_hub_id = H` OR `booking_branch__parent_hub_id = H`.
  Queue cards split cleanly by operational responsibility so a hub only sees actionable work at *its* dock:
  - `awaiting_pickup_assignment`: `origin_hub_id = H AND status = 'CREATED'`
  - `awaiting_hub_dispatch`: `origin_hub_id = H AND status = 'PICKED_UP'`
  - `awaiting_delivery_assignment`: `destination_hub_id = H AND status IN ('IN_TRANSIT', 'DELIVERY_FAILED')` without an `ACTIVE` `DELIVERY` assignment
  - `out_for_delivery`: `destination_hub_id = H AND status = 'OUT_FOR_DELIVERY'`
  - `failed_or_rto`: `(origin_hub_id = H OR destination_hub_id = H) AND status IN ('DELIVERY_FAILED', 'RTO_IN_TRANSIT')`

### 1.2 Payload Sections

1. **`shipments_by_status`:** Snapshot counts across all 10 `Shipment.Status` values (including zeroes) for shipments in `hub_scope_q`.
2. **`queues`:** Actionable dock queue counts (`awaiting_pickup_assignment`, `awaiting_hub_dispatch`, `awaiting_delivery_assignment`, `out_for_delivery`, `failed_or_rto`) + bounded top-20 preview items per queue or tab-filtered list via `/api/v1/hub/shipments?queue=...`.
3. **`staff_workload`:**
   - **Agents (`AgentProfile` where `hub_id = H`):** active `PICKUP` assignments, active `DELIVERY` assignments, active claimed `HubTask`s, availability flag, and `last_seen_at`.
   - **Counter & Hub Staff (`User` where `branch_id = H OR branch__parent_hub_id = H`):** active claimed `HubTask` count and overdue task count.
4. **`exceptions_and_sla_breaches`:**
   - **Stale shipments:** Non-terminal shipments in `hub_scope_q` whose `Coalesce(latest_event_at, created_at) <= now - 24h` (count + top 20 oldest).
   - **SLA breaches (per-stage thresholds read from `CompanySettings`; defaults accepted as 4h / 6h / 12h and configurable by `ADMIN`):**
     - `PICKUP_SLA_BREACH`: `status IN ('CREATED', 'PICKUP_ASSIGNED') AND created_at <= now - 4h`
     - `DISPATCH_SLA_BREACH`: `status = 'PICKED_UP' AND picked_up_at <= now - 6h`
     - `DELIVERY_SLA_BREACH`: `status = 'OUT_FOR_DELIVERY' AND out_for_delivery_at <= now - 12h`
   - **Operational & Cash Exceptions:**
     - `DELIVERY_FAILED` shipments with `delivery_attempts >= 2` (approaching max 3 attempts)
     - `HubTask` rows with `status IN ('OPEN', 'CLAIMED', 'IN_PROGRESS') AND due_at < now`
     - `CashClose` rows for child `SERVICE_POINT`s with `status = 'DISCREPANCY_PENDING'`

### 1.3 Fixed Query-Count Plan (7 Bounded Queries, Constant $O(1)$)

Following `ops_summary_for` in `apps/shipments/selectors.py`, `hub_dashboard_for` runs a **fixed number of SQL queries (7)** regardless of shipment or staff row count—verified by `assertNumQueries(7)` in `test_query_counts.py`:

| Query # | Target | Purpose |
| --- | --- | --- |
| **Q1** | `Branch` | Fetch and validate the target `HUB` (`id`, `code`, `name`, `city`, child `SERVICE_POINT` IDs). |
| **Q2** | `CompanySettings` | Read pickup, dispatch, out-for-delivery, and cash discrepancy thresholds. |
| **Q3** | `Shipment` `.aggregate(...)` | Single-pass conditional `Count(..., filter=Q(...))` computing all 10 `shipments_by_status` counts, the 5 `queues` counts, three SLA breach counts, and `high_attempt_failures`. |
| **Q4** | `User` (hub & child SP staff) + `AgentProfile` | Single `select_related("agent_profile", "branch")` query with annotated assignment and task counts for workload breakdown. |
| **Q5** | `Shipment` + `Subquery(latest TrackingEvent)` + `Window(Count("pk"))` | Bounded (`[:20]`) stale-shipment list + exact `stale_shipments_count` in one query. |
| **Q6** | `HubTask` | Bounded overdue task list (`[:20]`) with total and open task counts. |
| **Q7** | `CashClose` | Fetch pending discrepancy closes for child `SERVICE_POINT`s (`select_related("branch", "closed_by")`, bounded `[:20]`). |

> **Index note:** Add `shipment_origin_status_idx (origin_hub, status)` alongside `shipment_dest_status_idx` and `hubtask_branch_status_due_idx (branch, status, due_at)` so shipment and task queue reads stay index-backed.

---

## 2. Task Assignment: Shipment Assignments + `HubTask` Model

### 2.1 Keeping Shipment `Assignment`

Keep `shipments.Assignment` (`kind = PICKUP | DELIVERY`, `status = ACTIVE | COMPLETED | CANCELLED`) for courier legs, preserving:
- Partial unique constraint `assignment_one_active_per_shipment_kind` (`(shipment, kind)` where `status = 'ACTIVE'`).
- Optimistic `replaces_assignment_id` check (`409` on stale replacement).
- Lock ordering in bulk assignment (`select_for_update` shipments in ascending `id` order before locking the target agent).

### 2.2 Lightweight `HubTask` Model (`shipments.HubTask` or `tracking.HubTask`)

For hub floor and counter work (inbound bag sorting, weighing/relabeling, customer callback on failed delivery, RTO staging, counter cash recount):

| Field | Type & Constraints | Notes |
| --- | --- | --- |
| `id` | BigAutoField PK | Task ID |
| `branch` | FK -> `tracking.Branch` (`PROTECT`) | Must be a `HUB` or child `SERVICE_POINT` |
| `shipment` | FK -> `shipments.Shipment` (`CASCADE`, nullable) | Optional link when task concerns a specific parcel |
| `task_type` | `CharField(32)` | `INBOUND_SORT` \| `REWEIGH_CHECK` \| `FAILED_DELIVERY_FOLLOWUP` \| `RTO_PREP` \| `CASH_RECOUNT` \| `GENERAL` |
| `title` | `CharField(140)` | Short imperative summary (no raw customer PII in title) |
| `required_role` | `CharField(16)` | `HUB_MANAGER` \| `COUNTER_STAFF` \| `OPS` \| `AGENT` |
| `assignee` | FK -> `accounts.User` (`PROTECT`, nullable) | Null while `OPEN`; must match branch scope and `required_role` |
| `assigned_by` | FK -> `accounts.User` (`PROTECT`, nullable) | Set when directly assigned or equal to `assignee` when self-claimed |
| `created_by` | FK -> `accounts.User` (`PROTECT`) | Task creator |
| `status` | `CharField(16)` | `OPEN` \| `CLAIMED` \| `IN_PROGRESS` \| `COMPLETED` \| `CANCELLED` |
| `due_at` | `DateTimeField` | SLA deadline used for overdue detection on Hub Dashboard |
| `claimed_at`, `completed_at`, `created_at`, `updated_at` | `DateTimeField` | UTC timestamps |

Constraints:
- `CheckConstraint`: `(status = 'OPEN' AND assignee_id IS NULL)` OR `(status IN ('CLAIMED', 'IN_PROGRESS', 'COMPLETED') AND assignee_id IS NOT NULL)` OR `(status = 'CANCELLED')`.
- Validate that the branch, assignee, and optional shipment are valid company records and that role/branch scopes agree.

### 2.3 Assignment Rules: Who May Assign Whom

| Actor | Can Create For | Can Direct-Assign / Reassign To | Can Self-Claim (`OPEN` -> `CLAIMED`) |
| --- | --- | --- | --- |
| `ADMIN` | Any branch | Any active staff user whose `role == task.required_role` (and matching branch if branch-scoped role) | No |
| `OPS` | Any branch | Any `OPS` or `AGENT` matching `required_role` | Yes, if `required_role == OPS` |
| `HUB_MANAGER` | Own `HUB` + child `SERVICE_POINT`s | Any `COUNTER_STAFF` at child `SERVICE_POINT`s or `AGENT` at own `HUB` (matching `required_role`) | Yes, if `required_role == HUB_MANAGER` at own `HUB` |
| `COUNTER_STAFF` | Own `SERVICE_POINT` (or escalation task to `parent_hub`) | Cannot direct-assign others (`403`) | Yes, open `COUNTER_STAFF` tasks at own `SERVICE_POINT` |
| `AGENT` | Cannot create (`403`) | Cannot direct-assign others (`403`) | Yes, open `AGENT` tasks at own `HUB` |
| `FINANCE` / `CUSTOMER` | `403` | `403` | `403` |

### 2.4 Concurrency Mechanism Preventing Double Claiming

Two staff members clicking "Claim" on the same `OPEN` task concurrently must never both succeed:

1. **Row-level pessimistic lock + conditional transition inside `transaction.atomic()`:**
   ```sql
   SELECT * FROM ..._hubtask
   WHERE id = %s
   FOR UPDATE NOWAIT; -- or FOR UPDATE
   ```
   Alternatively (and even cheaper when paired with an atomic update):
   - Execute `HubTask.objects.select_for_update().filter(pk=task_id).first()`.
   - Verify branch scope (return `404` if outside caller's hub/SP) and `user.role == task.required_role` (`403` otherwise).
   - Verify `task.status == OPEN` and `task.assignee_id is None`. If already `CLAIMED` (even if just committed by a concurrent worker waiting on the lock!), raise `TaskAlreadyClaimed` -> **`409 Conflict`**.
   - As defense-in-depth, perform a conditional `UPDATE` checking `status='OPEN', assignee_id__isnull=True` and assert `updated_rows == 1`.
2. **Idempotency protection:** `POST /api/v1/tasks/{id}/claim` requires `Idempotency-Key` so a legitimate client retry after a network drop replays the user's own successful claim rather than returning a false `409`.
3. **Audit trail:** Every claim, direct assignment, reassignment, completion, and cancellation writes an `AuditEvent` (`HUB_TASK_CLAIMED`, `HUB_TASK_ASSIGNED`, `HUB_TASK_COMPLETED`).
