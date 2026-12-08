# Notification Service and OTP Design

**Status:** Approved design — implementation not authorized  
**Scope:** `notifications`, `accounts`, `shipments`

## 1. Notification Service and Secret Handling

Use one notification service with typed templates and channel adapters. The
outbox is a delivery-work record, not a secret store: payloads contain only
identifiers and non-secret template metadata. Never put a plaintext OTP,
password, access token, or recipient secret in a database row, Redis, outbox,
logs, or error reports.

- **Delivery OTP:** Derive the code at send time from the HMAC and the
  shipment/delivery-attempt identifiers. The outbox carries identifiers only;
  the dispatcher derives the code in memory at the point of sending. Do not
  persist the derived code or put it in Redis.
- **Login email OTP:** Persist only a keyed code hash and challenge metadata.
  Send the code inline after the challenge transaction commits, with a
  provider timeout of 3–5 seconds. Keep the plaintext code in process memory
  only for that send; do not enqueue it or cache it. Return a generic response
  that does not enumerate customer accounts.
- **Adapter errors:** Record sanitized delivery status and provider error
  categories. Never log request bodies, raw codes, email addresses, or phone
  numbers.

The adapter contract accepts a rendered message plus non-secret delivery
metadata and returns a provider result or an explicit delivery error. Tests
use fake adapters; no live provider call is required for design validation.

## 2. Initial Adapters and Provider Status

Build the adapter interface and these initial adapters:

1. **`ConsoleAdapter`** for local development and tests; production output
   must not include OTPs or contact details.
2. **`EmailAdapter`** using a provider's HTTPS API. Resend is a researched
   candidate, not an irrevocable production selection.
3. **`SmsAdapter`** with a provider-neutral, DLT-ready interface. No SMS
   provider has been chosen and no DLT registration exists. Do not assume a
   provider API, entity ID, sender header, approved template, or telemarketer
   chain. Mark live SMS sending **unverified** until the provider and all
   applicable registrations and tests are confirmed.

WhatsApp and the in-app notification UI are deferred. Do not add a WhatsApp
or in-app adapter in this phase. Keep channel-neutral template and adapter
boundaries so they can be added later without making them available now.

### Email provider candidate: current limits and terms

Resend's official pricing page currently lists a free transactional plan of
**3,000 emails/month, limited to 100/day**, and 30-day data retention. The
provider's current Terms say it may change or discontinue free-tier
features/limits without notice; they also make the sender responsible for
message content, recipient data, legal compliance, and obtaining necessary
recipient consent. Its Acceptable Use Policy says mail must go to recipients
who explicitly opted in, prohibits unsolicited mail, and requires complaint
rates below 0.08% and bounce rates below 4%; accounts may be shut down if
those limits are exceeded. The opt-in requirement must be confirmed as
compatible with user-requested login codes before adopting the provider. The
API reference documents an email-send API.

These pages were checked on 2026-12-04:

- [Resend pricing](https://resend.com/pricing)
- [Resend Terms of Service](https://resend.com/legal/terms-of-service)
- [Resend Acceptable Use Policy](https://resend.com/legal/acceptable-use)
- [Resend Send Email API](https://resend.com/docs/api-reference/emails/send-email)

The free tier is suitable only for a constrained demo/test evaluation, not a
production commitment. Before adopting Resend, confirm that its current terms,
recipient-consent requirements, data-processing terms, regional handling,
and operational limits fit the company's transactional OTP use. Do not
assume free-tier availability or production suitability. Use a verified
sending domain with SPF, DKIM, and DMARC; keep credentials in deployment
secrets.

### SMS activation gate

The `SmsAdapter` contract remains provider-neutral. Before live Indian SMS
traffic, select a provider and verify current operator/TRAI requirements,
registration status, sender identifiers, approved content templates, and any
required provider/operator chain binding. No registration state or provider
configuration is represented as already existing. Until then, SMS tests use
fakes and the production SMS path is unverified.

## 3. Customer and Staff Authentication

### Customer login

Email-OTP login runs alongside existing password login; passwords are not
removed. Request and confirmation responses must avoid account enumeration.
For unknown or non-customer addresses, return the same public status/body as
for an eligible account.

### Staff TOTP and recovery

Staff authenticate with password plus TOTP. `REQUIRE_STAFF_TOTP` is true in
production and false in the public demo. There is no enrollment grace
window: when enforcement is enabled, staff without enrolled TOTP cannot use
operational endpoints until enrollment is complete.

Recovery codes are high-entropy, single-use, and stored only as hashes.
`ADMIN` may reset staff TOTP/recovery access only through an audited reset
path. Record actor, target, time, and request identifier; never record the
TOTP secret or recovery-code values.

## 4. OTP Challenge Rules

| Purpose | Validity | Failed attempts | Resend cooldown | Send cap |
| --- | --- | --- | --- | --- |
| `DELIVERY` | 12 hours from the active delivery attempt | 5 | 60 seconds | 3 resends per delivery attempt |
| `LOGIN_EMAIL` | 10 minutes | 5 | 60 seconds | At most 5 sends per hour per normalized email address |

Count the initial login email send toward the five-send hourly cap. Apply
rate limits atomically and consistently across workers. An expired,
consumed, or locked challenge cannot be used. Do not expose challenge state
that reveals whether an email belongs to an account.

### Delivery confirmation

- Send the delivery code to the named recipient's contact number; do not
  disclose the code to the booking customer unless they are the recipient.
- The recipient may share the code with the person accepting the parcel. The
  agent records `received_by_name` and `recipient_relation` (`SELF`,
  `FAMILY`, `NEIGHBOR`, `RECEPTION`, or `OTHER`) with successful delivery.
- If the recipient is unreachable or the challenge is locked, only the
  shipment's `HUB_MANAGER` may approve an override. Require a reason, write
  an audit event, and flag the shipment for review. `AGENT` and `OPS` cannot
  approve overrides. No delegate-phone OTP is supported in v1.
- Resends are restricted to the recipient, assigned delivery agent, or
  responsible `HUB_MANAGER`, subject to the cooldown and attempt cap.

### Login email OTP

Use a cryptographically secure random code and persist only a keyed hash for
verification. Sending is inline after commit as described above; provider
latency is bounded to 3–5 seconds. A failed or timed-out send is surfaced as
a delivery failure without logging the code or treating it as successfully
delivered.
