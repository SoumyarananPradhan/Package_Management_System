Roles: CUSTOMER (self-registers), AGENT, OPS (created only by seed command
or admin). Never accept a role from client input.
Money is integer paise. Store UTC, display Asia/Kolkata.

Models:
- User: email (unique, case-insensitive), full_name, phone, role
- Hub: code, name, city, pincode_prefix (3 digits, unique), lat, lng
- AgentProfile: user (1:1), hub, is_available, last_lat, last_lng,
  last_seen_at
- Shipment: tracking_number (unique), customer, status, sender and
  recipient name/phone/address/pincode, origin_hub, destination_hub,
  weight_grams (1-30000), declared_value_paise, price_paise,
  delivery_attempts, otp_failed_tries, out_for_delivery_at, timestamps
- Assignment: shipment, agent, kind (PICKUP|DELIVERY),
  status (ACTIVE|COMPLETED|CANCELLED), assigned_by, created_at, closed_at.
  Only one ACTIVE row per (shipment, kind), enforced by the database.
- TrackingEvent: shipment, from_status (nullable), to_status, actor, hub,
  public_note, internal_note, created_at. Append-only.
- LocationPing: agent, lat, lng, recorded_at (server time)
- IdempotencyKey: user, key, request_hash, response_status,
  response_body, created_at. Unique (user, key). Expires after 24 hours;
  expired keys may be reused and a periodic cleanup removes expired rows.
- OutboxMessage: event_type, shipment, payload (no secrets),
  status (PENDING|SENT|FAILED), attempts, available_at, sent_at, last_error

Tracking number: "CT" + 12 Crockford base32 characters from `secrets`.
Price: 5000 paise up to 500 g; +2000 per further started 500 g;
+4000 if origin and destination hubs differ. Hubs come from the first
3 pincode digits. An unknown prefix is a validation error.

Allowed transitions (everything else is illegal):
CREATED -> PICKUP_ASSIGNED          OPS, only by creating pickup assignment
CREATED|PICKUP_ASSIGNED -> CANCELLED   owning customer or OPS
PICKUP_ASSIGNED -> PICKED_UP        assigned pickup agent
PICKED_UP -> IN_TRANSIT             OPS, hub required
IN_TRANSIT -> OUT_FOR_DELIVERY      assigned delivery agent
OUT_FOR_DELIVERY -> DELIVERED       assigned delivery agent + valid OTP
OUT_FOR_DELIVERY -> DELIVERY_FAILED assigned delivery agent + reason
DELIVERY_FAILED -> OUT_FOR_DELIVERY assigned delivery agent, attempts < 3
DELIVERY_FAILED -> RTO_IN_TRANSIT   OPS
RTO_IN_TRANSIT -> RETURNED          OPS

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
auth/csrf, auth/register, auth/login, auth/logout, auth/me
POST quotes
GET|POST shipments              customer's own; POST needs Idempotency-Key
GET shipments/{id}              owner, actively assigned agent, or OPS;
                                includes allowed_transitions for this user
                                and, for OPS, active assignments
POST shipments/{id}/transitions  needs Idempotency-Key;
                                 {to_status, otp?, reason?, hub_id?, note?}
POST shipments/{id}/assignments  OPS
GET shipments/{id}/live          owner or OPS
GET ops/shipments, ops/agents, ops/hubs, ops/summary (OPS only)
GET agent/tasks ; POST agent/location
GET public/track/{tracking_number}
Outside /api: GET /healthz (no database), GET /readyz (checks database)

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
