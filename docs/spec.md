> **Legacy v1 baseline:** The approved source of truth is the package in
> [`docs/design/README.md`](design/README.md), as recorded by ADR 0006.
> This file is retained as a historical description of the superseded
> organization-based implementation; it is not the current product contract.

Roles are organization-scoped: OWNER, OPS, AGENT and CUSTOMER. A user belongs
to exactly one organization. Customer registration requires the organization's
portal slug; organization registration creates an OWNER. OWNER invites OPS and
AGENT using expiring, single-use tokens stored hashed. Never accept a role from
customer registration input.
Money is integer paise. Store UTC, display Asia/Kolkata.

Models:
- Organization: name, unique slug, created_at
- User: organization, email (globally unique, case-insensitive), full_name,
  phone, organization role
- OrganizationInvitation: organization, email, role (OPS|AGENT), inviter,
  token hash, expiry, accepted_at, created_at
- Hub: organization, code, name, city, pincode_prefix (3 digits, unique per
  organization), lat, lng
- AgentProfile: organization, user (1:1), hub, is_available, last_lat, last_lng,
  last_seen_at
- Shipment: organization, tracking_number (globally unique), customer, status, sender and
  recipient name/phone/address/pincode, origin_hub, destination_hub,
  weight_grams (1-30000), declared_value_paise, price_paise,
  delivery_attempts, otp_failed_tries, out_for_delivery_at, timestamps
- Assignment: organization, shipment, agent, kind (PICKUP|DELIVERY),
  status (ACTIVE|COMPLETED|CANCELLED), assigned_by, created_at, closed_at.
  Only one ACTIVE row per (shipment, kind), enforced by the database.
- TrackingEvent: organization, shipment, from_status (nullable), to_status, actor, hub,
  public_note, internal_note, created_at. Append-only.
- LocationPing: organization, agent, lat, lng, recorded_at (server time)
- IdempotencyKey: organization, user, key, request_hash, response_status,
  response_body, created_at. Unique (user, key). Expires after 24 hours;
  expired keys may be reused and a periodic cleanup removes expired rows.
- OutboxMessage: organization, event_type, shipment, payload (no secrets),
  status (PENDING|SENT|FAILED), attempts, available_at, sent_at, last_error
- AuditEvent: organization, actor (nullable for unidentified login failures),
  action, target type and ID, server-generated request ID, created_at. It has
  no free-form details field and never stores OTPs or contact details. Audit
  events are append-only in application code. Retain for 365 days; purge older
  rows with `python manage.py purge_audit_events`.

All tenant-owned records have a required organization foreign key. Selectors
scope reads by the authenticated organization, services require and validate
organization context, and PostgreSQL composite foreign keys enforce
same-organization references where feasible. Cross-organization object access
returns 404. Organization-leading indexes support tenant-scoped operations.
Tracking numbers remain globally unique; public tracking returns only the
allowlisted fields below and no organization metadata.

Tracking number: "CT" + 12 Crockford base32 characters from `secrets`.
Price: 5000 paise up to 500 g; +2000 per further started 500 g;
+4000 if origin and destination hubs differ. Hubs come from the first
3 pincode digits. An unknown prefix is a validation error.

Allowed transitions (everything else is illegal):
CREATED -> PICKUP_ASSIGNED          OPS/OWNER, only by creating pickup assignment
CREATED|PICKUP_ASSIGNED -> CANCELLED   owning customer or OPS/OWNER
PICKUP_ASSIGNED -> PICKED_UP        assigned pickup agent
PICKED_UP -> IN_TRANSIT             OPS/OWNER, hub required
IN_TRANSIT -> OUT_FOR_DELIVERY      assigned delivery agent
OUT_FOR_DELIVERY -> DELIVERED       assigned delivery agent + valid OTP
OUT_FOR_DELIVERY -> DELIVERY_FAILED assigned delivery agent + reason
DELIVERY_FAILED -> OUT_FOR_DELIVERY assigned delivery agent, attempts < 3
DELIVERY_FAILED -> RTO_IN_TRANSIT   OPS/OWNER
RTO_IN_TRANSIT -> RETURNED          OPS/OWNER

Effects: PICKED_UP completes the pickup assignment. DELIVERED completes
the delivery assignment. CANCELLED and RTO_IN_TRANSIT cancel active ones.
Entering OUT_FOR_DELIVERY increments delivery_attempts, resets
otp_failed_tries and sets out_for_delivery_at.

Assignments: PICKUP is allowed in CREATED or PICKUP_ASSIGNED; the agent
belongs to the origin hub. DELIVERY is allowed in IN_TRANSIT or
DELIVERY_FAILED; the agent belongs to the destination hub and status does
not change. The request sends replaces_assignment_id (null if none).
If it does not match the current active assignment, return 409.

OTP: 6 digits derived with HMAC-SHA256(OTP_SECRET,
"shipment_id:delivery_attempts"). Never stored or logged. Valid 12 hours.
Validity is measured from out_for_delivery_at. After 5 wrong tries in one
attempt it can only be marked failed. Return delivery_otp only in shipment
detail to the owning customer while OUT_FOR_DELIVERY, before expiry and while
otp_failed_tries is below 5. Do not include it in list, transition,
idempotency, outbox, or log data. Shipment detail responses containing this
field must use Cache-Control: no-store.

API under /api/v1:
auth/csrf, auth/register, auth/register-organization, auth/login, auth/logout,
auth/me, auth/invitations/accept
org/invitations, org/members/{id}/role (OWNER only)
org/audit-events (OWNER only; paginated, filterable by action, actor ID,
target type, and time range)
POST quotes
GET|POST shipments              customer's own; POST needs Idempotency-Key
GET shipments/{id}              owner, actively assigned agent, or OPS;
                                includes allowed_transitions for this user
                                and, for OPS, active assignments
Shipment label UI route         /app/shipments/{id}/label; owner or OPS only.
                                 Print A6 with shipment addresses and hubs;
                                 QR contains only the public tracking URL.
POST shipments/{id}/transitions  needs Idempotency-Key;
                                 {to_status, otp?, reason?, hub_id?, note?}
POST shipments/{id}/assignments  OPS
GET shipments/{id}/live          owner or OPS
GET ops/shipments, ops/agents, ops/hubs, ops/summary (OPS and OWNER)
POST ops/assignments/bulk        OPS and OWNER; requires Idempotency-Key and accepts one
                                 kind/agent with 1-50 unique shipment items.
                                 Each item succeeds or fails independently;
                                 shipments lock in ID order before the agent.
GET agent/tasks ; POST agent/location
GET public/track/{tracking_number}
Outside /api: GET /healthz (no database), GET /readyz (checks database)

OPS summary metrics:
- `counts` and `total` are a current shipment snapshot and include zeroes
  for every defined status.
- `delivered_today` counts distinct shipments with a DELIVERED event during
  the Asia/Kolkata calendar day. `failed_attempts_today` counts each
  DELIVERY_FAILED event in that day.
- `success_rate_7d_percent` and `success_rate_30d_percent` use DELIVERED
  events divided by DELIVERED plus DELIVERY_FAILED events over the current
  and preceding six or 29 Asia/Kolkata calendar dates. They are null when
  there are no outcomes.
- `stale_shipments_count` counts non-terminal shipments whose latest
  tracking event is at least 24 elapsed hours old, falling back to shipment
  creation time when there are no events. `stale_shipments` contains up to
  20 oldest such shipments.
- `active_assignments` is the overall active assignment count. `agents`
  includes every profiled agent with active, pickup and delivery totals;
  `?hub=<id>` filters these agent rows by profile hub. The same `hub`
  parameter on shipment lists matches either route endpoint, not current
  custody.

Serializers differ by role. Agents see contact details only for active
tasks. Page size 20, maximum 100.
Errors: {"error": {"code", "message", "details"}}.
400 validation or wrong OTP; 403 unauthenticated (DRF session behaviour)
or wrong role; 404 for objects the user may not see; 409 illegal
transition or stale assignment; 422 idempotency key reused with another
request; 429 throttled.

Public tracking returns only: tracking_number, status, origin city,
destination city, timeline (status, public_note, time). Never names,
phones, addresses, agent data, location or OTP.

Production authentication:
- Self-registered customers must verify their email before login. Verification
  and password-reset requests accept an email and always return the same
  status and response body whether the address exists or not.
- Add email-verification request/confirmation and password-reset
  request/confirmation endpoints. Generate high-entropy, single-use tokens;
  persist only their cryptographic hashes, purpose, user, expiry and consumed
  time. Consume a valid token atomically. Never log or include a raw token in
  API responses.
- Proposed token lifetimes, pending approval: email verification 24 hours;
  password reset 30 minutes. Expired, consumed, malformed and unknown tokens
  must not change account state.
- Password reset and authenticated password change invalidate all sessions
  for that user; the user must authenticate again. Add a logout-other-sessions
  endpoint that invalidates every session except the caller's current session.
- Throttle verification and reset request and confirmation endpoints. Apply
  the same generic response to request throttling and processing for existing
  and unknown email addresses.

Production operations:
- Use Redis for Django cache and DRF throttles in staging and production.
  Local-memory cache is permitted only in tests; local development must use
  Redis as well. Redis failure must be visible and must not silently disable
  production throttling.
- Add optional error tracking controlled by an explicit environment flag.
  When enabled, require its DSN and scrub names, email addresses, phone
  numbers, sender/recipient addresses, OTPs, raw auth tokens, session
  cookies, authorization headers and request bodies before transmission.
- Emit structured JSON application logs. Generate a server-side request ID
  for each request, include it in application log records and audit events,
  and return it in the `X-Request-ID` response header. Do not log credentials,
  tokens, OTPs or
  personal shipment data.
- `/healthz` remains a process-only check. `/readyz` checks PostgreSQL and
  Redis independently; return 200 only when both are ready, otherwise return
  503 with per-dependency status (`database` and `redis`) and no connection
  details or credentials.
- Use a real email provider API over HTTPS in staging and production.
  Provider credentials come from deployment secrets, never source control.
  The console email backend is for local development and tests only.
- Provide separate staging and production settings, sharing common defaults
  but not secrets or mutable environment configuration. Staging and
  production startup must fail closed when required secrets are missing or
  use known development/default values. Production also requires `DEBUG`
  off, explicit hosts and trusted origins, secure session/CSRF cookies and
  HTTPS security settings.

Backup and restore:
- Add documented, non-interactive scripts for PostgreSQL custom-format
  `pg_dump` backups and `pg_restore` into a newly created scratch database.
  Read credentials from environment/secret injection, not command-line
  arguments or logs. A restore must never target the source database.
- Verify the restored database with `pg_restore --exit-on-error`, Django
  migration/system checks, and representative row-count/integrity checks.
  Before production sign-off, run the scripts against a non-production
  database and record the dump size, dump duration, restore duration, and
  verification results without recording credentials or personal data.

CI/CD and release:
- CI runs backend and frontend checks and builds an immutable container image
  tagged with the source revision and release version. Push the versioned
  image to the approved registry.
- Deployment is a separate, manually approved release job targeting the
  approved staging/production environments. Run migrations as a distinct
  release step using the same image version; smoke-test `/readyz` after
  deployment before marking the release healthy.
- Migrations must be backward compatible with the previous image. Use
  expand/contract changes: add compatible schema first, deploy code that can
  work with both schemas, and defer destructive schema changes until the
  previous image is retired.
- Document rollback to the previous image and readiness smoke-test procedure.
  Do not assume database migrations can be reversed; include a forward-fix or
  restore decision where schema changes make image rollback unsafe.

Production-readiness acceptance:
- Test verification and reset request privacy for known and unknown emails,
  successful confirmation, token reuse and expiry, password/session
  invalidation, logout-other-sessions, and endpoint throttling.
- Test Redis-backed throttling/cache configuration, readiness dependency
  failures, request-ID response/log correlation, error-tracker redaction,
  provider delivery behavior, and backup/restore verification.
- Run all backend and frontend checks on their supported databases/runtimes;
  report actual outcomes and any production operation that could not be
  verified.

Audit-log acceptance:
- Record successful and failed logins, role changes, invitation creation and
  acceptance, shipment assignments and replacements, cancellations, and OPS
  shipment transitions. Failed logins for unknown organization slugs are
  system-level rows with no organization and are never exposed to owners.
- Audit rows store only actor ID, action code, target type/ID, organization,
  timestamp and server-generated request ID. Never store names, email
  addresses, phone numbers, addresses, OTPs, raw invitation tokens or request
  bodies in audit rows.
- Only OWNER can read its own organization's audit events. Use the standard
  page size (20, max 100) and filters listed above. The response includes no
  actor contact details.
- Test cross-organization scoping, append-only application behavior, retention
  purge behavior, login/role/invitation/assignment/cancellation/OPS action
  recording, and a query count that does not grow per event.

Decisions pending approval before implementation:
- Confirm or change the proposed verification and reset token lifetimes.
- Select the HTTPS email provider (Resend is a proposed option).
- Confirm the image registry and deployment platform/environment mechanism.
- Set backup cadence and retention, and identify a non-production database
  suitable for the required measured restore exercise.
