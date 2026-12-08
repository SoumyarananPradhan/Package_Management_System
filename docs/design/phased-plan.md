# Phased Implementation and Rollout Plan

**Status:** Approved design — Phase 1 backend implementation authorized

Each phase requires its own approved implementation scope. Database work,
where later approved, must preserve historical records and support a
reviewed release/rollback plan.

## Phase 1: Branches, Roles, and Company Settings

**Goal:** Establish `HUB` / `SERVICE_POINT`, the seven-role permission model,
and company-wide settings.

- Add branch hierarchy, branch-scoped selectors, and explicit role
  permissions.
- Add the singleton `CompanySettings`, managed only by `ADMIN`. It holds
  discrepancy threshold (default 5000 paise), pickup SLA (4h), hub dispatch
  SLA (6h), out-for-delivery SLA (12h), and
  `REQUIRE_STAFF_TOTP` (true in production, false in public demo).
- Map current administrator privileges to `ADMIN`; do not retain a second
  administrator role or compatibility alias.
- Add role/branch permission tests and company-settings authorization tests.

## Phase 2: Counter Booking and Money

**Goal:** Deliver counter payment recording, daily close, immutable financial
records, and the pickup custody ledger. Payment gateways are deferred.

- Counter payments are the only payment records in the initial release.
  Agent pickup collection remains disabled until its custody ledger and
  second-party confirmation flow are shipped.
- Add `ONLINE` / `COUNTER` booking channel and `Party` records. A counter
  booking's origin is its service point's parent hub; pincodes validate
  serviceability only.
- Record counter payments (`CASH` / `UPI`) and immutable sequential receipts.
  Keep `PAY_AT_COUNTER` and `PAY_AT_PICKUP`; do not add online prepayment.
- Add one `CashClose` per `SERVICE_POINT` per `Asia/Kolkata` business date.
  Do not add shift closes.
- Store discrepancy threshold in `CompanySettings`; require reason and an
  adjusting entry for every resolution. `HUB_MANAGER` may resolve up to the
  configured threshold; `FINANCE` resolves larger discrepancies.
- Add pickup collection custody records only for `ONLINE` +
  `PAY_AT_PICKUP`. Record the agent's collection as pending, require
  `HUB_MANAGER` confirmation, then include it in the hub cash-close process.
  Confirm the service-point allocation rule before coding this ledger.
- Test immutability, receipt concurrency, cash-close uniqueness, thresholds,
  adjustment entries, pickup custody handoff, and branch permissions.

## Phase 3: Hub Dashboard and Tasks

**Goal:** Show hub work queues and enable race-safe `HubTask` operations.

- Add hub-scoped dashboard queues, staff workload, stale shipment and cash
  exceptions.
- Use `CompanySettings` SLA thresholds, defaulting to 4h pickup, 6h hub
  dispatch, and 12h out-for-delivery.
- Add `HubTask` lifecycle and `select_for_update()` plus conditional update
  for claims.
- Test company-wide `ADMIN`/`OPS` views, hub scope, task concurrency, and
  query-count limits.

## Phase 4: Notification Adapters

**Goal:** Introduce the notification interface and initial channel adapters.

- Add `EmailAdapter`, `ConsoleAdapter`, and a provider-neutral,
  DLT-ready `SmsAdapter`.
- Use fake adapters in tests. Live SMS is unverified until a provider and
  applicable DLT registrations/templates are selected and validated.
- Evaluate the researched Resend free tier only for constrained
  demonstration/testing; confirm current terms and data-processing
  requirements before adoption.
- Defer WhatsApp and the in-app notification UI.
- Test template validation, outbox privacy, retry behavior, provider errors,
  and fake adapter calls.

## Phase 5: OTP, TOTP, and Delivery Security

**Goal:** Add customer email OTP alongside passwords, staff TOTP/recovery,
and recipient-first delivery confirmation.

- Delivery codes are HMAC-derived at send time. Outbox events carry
  identifiers only; never place plaintext codes in DB, Redis, or logs.
- Send login email OTP inline after commit with a 3–5s timeout; persist only
  a keyed hash and challenge metadata.
- Enforce the agreed expiry, attempt, cooldown, and resend/hourly limits.
- Require staff TOTP without a grace window when
  `REQUIRE_STAFF_TOTP` is enabled; include recovery codes and audited ADMIN
  reset.
- Record recipient-shared delivery OTP handoff with
  `received_by_name`/`recipient_relation`. Only `HUB_MANAGER` can approve
  audited overrides for an unreachable recipient or lockout; flag the
  shipment for review. No delegate-phone OTP.
- Test rate limits, atomic attempt counts, code secrecy, TOTP replay and
  recovery, override permissions, and recipient-vs-sender visibility.

## Phase 6: Contract and Operational Readiness

**Goal:** Remove obsolete compatibility paths only after explicit data
verification and approval.

- Complete the approved transition plan for existing account, branch,
  shipment, and financial data.
- Remove temporary compatibility behavior only after old deployments and
  active delivery attempts are accounted for.
- Reconfirm production email terms, DLT activation status, security
  settings, and rollback readiness before release.
