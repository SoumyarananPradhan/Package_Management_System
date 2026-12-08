# Courier Tracker v2 Design Package

**Status:** Approved design — Phase 1 backend implementation authorized  
**Date:** 2026-12-04

This package records the approved product decisions. Phase 1 backend
implementation has been authorized; later phases remain gated by their
individual approvals. The target is a single-company service with `ADMIN` as
the sole administrator role and company-wide configuration in one
`CompanySettings` record.

## Package Contents

1. **[Branches, Channels, and Counter Booking](branches-and-counter.md)**
   - `Branch` hierarchy (`HUB` / `SERVICE_POINT`) and `ONLINE` / `COUNTER`
     bookings
   - Walk-in senders are `Party` records, not user accounts; the booking
     service point's parent hub is always the origin
   - `PAY_AT_PICKUP` / `PAY_AT_COUNTER`; online gateway deferred
   - Money phase design includes counter payments, immutable receipts and
     adjustments, daily cash closes, and a pickup-cash custody ledger
2. **[Roles, Scoping, and Permission Matrix](roles-and-permissions.md)**
   - Seven roles: `ADMIN`, `HUB_MANAGER`, `COUNTER_STAFF`, `OPS`, `FINANCE`,
     `AGENT`, `CUSTOMER`
   - Company-wide ADMIN, branch/hub scoping, and endpoint permissions
3. **[Hub Dashboard and Task Assignment](hub-dashboard-and-tasks.md)**
   - Hub queues, workload, exceptions, and configurable 4h / 6h / 12h SLAs
   - Shipment assignments and race-safe `HubTask` claiming
4. **[Notification Service and Unified OTP](notifications-and-otp.md)**
   - `EmailAdapter`, `ConsoleAdapter`, and DLT-ready `SmsAdapter`; SMS is
     unverified because no provider or DLT registration is selected
   - WhatsApp and in-app notification UI deferred
   - Customer email-OTP login alongside passwords; recipient-shared delivery
     OTP; staff TOTP and recovery
5. **[Security Threat Model and User Migration Plan](security-and-migration.md)**
   - Abuse cases, immutable money records, OTP secrecy, manager override, and
     audited ADMIN recovery
6. **[Phased Implementation & Rollout Plan](phased-plan.md)**
   - Staged work, with money/custody ledger and OTP/security work explicitly
     sequenced

## Recorded Decisions

- Defer payment gateways. Support `PAY_AT_PICKUP` and `PAY_AT_COUNTER`.
- The initial payment release records counter payments only. Do not enable
  agent pickup collection before the money-phase custody ledger and
  two-party hub receipt confirmation are implemented.
- An agent may collect only for an `ONLINE` shipment with
  `PAY_AT_PICKUP`. Record the collection in a custody ledger; a
  `HUB_MANAGER` must confirm receipt before it is eligible for the hub cash
  close. Build this ledger in the money phase.
- There is one `CashClose` per `SERVICE_POINT` per `Asia/Kolkata` business
  date. No shift closes in v1.
- `CompanySettings` stores the cash discrepancy threshold (default `5000`
  paise) and pickup, dispatch, and out-for-delivery SLA defaults (4h, 6h,
  12h). `ADMIN` manages company settings.
- A `HUB_MANAGER` may resolve a cash discrepancy up to the configured
  threshold. Larger discrepancies require `FINANCE`. Every resolution
  requires a reason and creates an adjusting entry; never edit a submitted
  close or payment.
- Counter walk-ins are `Party` records and are never auto-linked to staff
  users. Staff phone numbers are valid party contact numbers. Counter origin
  is always the booking service point's parent hub; pincodes validate
  serviceability only.
- Delivery is normally completed with the recipient-shared OTP and
  `received_by_name` / `recipient_relation`. On lockout or an unreachable
  recipient, only `HUB_MANAGER` may approve an audited, reasoned override;
  flag the shipment for review. `AGENT` and `OPS` cannot override. No
  delegate-phone OTP in v1.
- Delivery OTP: 12h validity, 5 attempts, 60s resend cooldown, 3 resends per
  delivery attempt. Login email OTP: 10m validity, 5 attempts, 60s cooldown,
  at most 5 sends per hour per email address.
- Delivery OTP is HMAC-derived at send time. Outbox records carry identifiers
  only. Login OTP is sent inline after commit with a 3–5s timeout. Plaintext
  codes must never enter a database, Redis, outbox, or logs.
- Staff TOTP is required without a grace window when
  `REQUIRE_STAFF_TOTP` is true: true in production, false in the public demo.
  Recovery codes and an audited ADMIN reset path are required.
- Email uses an HTTPS API adapter. Resend is a researched candidate, not a
  selected production vendor; current free-tier limits and relevant terms
  are documented in [notifications-and-otp.md](notifications-and-otp.md).

## Approval Boundary

The design is approved as written. Current authorization is limited to the
Phase 1 backend scope. Counter booking, money, UI, notifications, OTP, and
other later phases are not authorized by this approval.

The service-point allocation for manager-confirmed online pickup
collections is deferred to the money phase. A collection is received at a
hub, while the only `CashClose` is per service point; the design intentionally
does not invent a hub-level or shift close.

**Approval recorded:** 2026-12-04 — approved as written, with the
pickup-cash close allocation deferred to the money phase.
