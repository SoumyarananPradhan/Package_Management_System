# Security Threat Model and Transition Plan

**Status:** Approved design — Phase 1 backend in progress; later phases gated  
**Scope:** `accounts`, `shipments`, `tracking`, `notifications`

## 1. Abuse Cases and Controls

| Threat | Risk | Controls |
| --- | --- | --- |
| OTP bombing | Repeated login or delivery sends harass recipients and exhaust provider quotas. | Per-email login cap (5 sends/hour), per-attempt delivery cooldown (60 seconds) and resend cap (3), attempt limits, IP throttles, and delivery-volume alerts. SMS remains unverified until a provider and required registrations are confirmed. |
| Email/account enumeration | Public requests reveal whether a customer account exists. | Equivalent login-OTP response body/status for known and unknown addresses; avoid timing differences; do not expose challenge state. |
| OTP guessing or replay | Parallel guesses or replay can authorize a login or delivery. | Atomic challenge attempt/consume updates, 5-attempt limit, expiry, one-time consumption, and delivery binding to a shipment attempt. |
| Staff account compromise | A stolen password could grant operational access. | Password plus TOTP when `REQUIRE_STAFF_TOTP` is enabled; no grace window; hashed single-use recovery codes; ADMIN reset path is audited. |
| Delivery override abuse | An agent or operations user bypasses recipient verification. | Only the responsible `HUB_MANAGER` can approve an unreachable-recipient or locked-OTP override; mandatory reason, audit record, and shipment review flag. |
| Counter cash skimming or receipt alteration | A user alters a receipt or omits collected funds. | Append-only payments and receipts, server-calculated amounts, locked receipt sequence, immutable adjustment entries, daily service-point close, and audited discrepancy resolution. |
| Pickup cash diversion | Agent claims collection without a verified handoff to the hub. | Record agent collection as pending custody; require a second-party `HUB_MANAGER` confirmation before it is eligible for cash close; preserve each event in an immutable ledger. |
| Party-to-user identity confusion | A staff contact number could expose or reuse a staff login account. | Counter walk-ins are separate `Party` records. A phone match never links to a user or exposes that user's account or shipment history. |
| Cross-branch object access | A user guesses an identifier for another hub or service point. | Scope selectors by role and assigned branch; return `404` for out-of-scope objects and `403` for role-denied actions. |
| Secret leakage | Codes or contact details reach persistent logs, queues, caches, or error reporting. | Delivery OTPs are HMAC-derived at send time; login OTP plaintext exists only in process memory during inline post-commit send. Outbox carries identifiers only. Scrub logs and ensure OTP endpoints are `no-store`. |
| Concurrent money/state changes | Duplicate booking, claim, collection, or close resolution corrupts records. | Idempotency keys, row locks, conditional updates, transaction boundaries, append-only ledgers, and PostgreSQL concurrency tests. |

## 2. Transition and Rollout Requirements

Phase 1 uses an expand-only schema transition. It does not remove legacy
organization tables or columns, and it does not use them for authorization.
Existing organization references are preserved; new company-wide records may
leave those compatibility references null.

### Accounts and authorization

- The target role set is exactly `ADMIN`, `HUB_MANAGER`, `COUNTER_STAFF`,
  `OPS`, `FINANCE`, `AGENT`, and `CUSTOMER`.
- Map existing administrator privileges to `ADMIN`; do not retain an
  additional administrator role or compatibility alias in the target design.
- Keep existing OPS users as OPS unless an administrator explicitly assigns a
  different role and branch. Never infer a new branch role from OPS.
- Snapshot each existing user's legacy role and AGENT hub before conversion.
  Reverse migration restores the snapshot and refuses users with new roles or
  branch assignments but no snapshot. Rollback also stops if newly written
  company-wide records cannot satisfy required legacy organization references.
- `REQUIRE_STAFF_TOTP` is true in production and false in the public demo.
  When enabled, there is no grace window; un-enrolled staff cannot use
  operational endpoints.
- Customer email OTP is added alongside password login. Password login
  remains available.
- Walk-in contact creation uses Party records, including for contacts whose
  phone number is also used by a staff account.

### Branches and active delivery attempts

- Preserve existing shipment and assignment references when introducing
  `HUB` / `SERVICE_POINT` branch semantics.
- Backfill each existing branch as a HUB and each existing AGENT's assigned
  branch from its AgentProfile hub. Stop for explicit remediation if an AGENT
  lacks a profile or if global branch keys collide.
- Keep migrations additive: do not drop legacy tables/columns or delete
  historical rows. Validate migration up/down on a PostgreSQL copy before
  rollout; rollback must refuse to reinterpret service points as hubs.
- Before enabling the new delivery OTP flow, explicitly handle shipments
  already out for delivery. Do not silently invalidate active customer codes
  or add an unreviewed alternate verification path.
- Verify that data and selectors preserve service-point origin rules and
  hub-scoped authorization before cutover.

### Money controls

- Do not rewrite historical payment or receipt rows to resolve a variance.
  Record adjustments as new immutable entries with actor, reason, amount,
  timestamp, and the affected close.
- A `HUB_MANAGER` resolution is limited to the configured discrepancy
  threshold; larger discrepancies require `FINANCE`.
- Include the pickup-cash custody ledger and second-party hub receipt
  confirmation in the money-phase data model and tests.
- Decide the service-point close allocation for confirmed hub pickup cash
  before money-phase implementation.

### Verification gates

- Test authorization boundaries for every role and branch scope.
- Test repeated/concurrent OTP attempts, send throttles, code secrecy, TOTP
  recovery, audited resets, and delivery override restrictions.
- Test cash-close uniqueness by service point and Asia/Kolkata date,
  immutable adjustments, discrepancy threshold enforcement, and two-party
  pickup cash confirmation.
- Verify email provider terms and production configuration before activation.
  Live SMS remains unverified until provider and DLT prerequisites exist.

The current implementation authorization is limited to Phase 1 backend work.
Counter booking, money, UI, notification, OTP, and production/provider
configuration remain outside this phase.
