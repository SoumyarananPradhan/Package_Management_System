# Branches, Channels, and Counter Booking Design

**Status:** Approved design — implementation not authorized  
**Scope:** `tracking`, `shipments`, `accounts`

## 1. Branch Hierarchy

Use one `Branch` model with `branch_type = HUB | SERVICE_POINT`. A hub has no
parent; a service point must name a parent branch of type `HUB`. Branches
are company-wide.

| Field | Type and constraints | Notes |
| --- | --- | --- |
| `id` | BigAutoField PK | Stable branch identifier |
| `branch_type` | `CharField(16)` (`HUB` / `SERVICE_POINT`) | Required |
| `parent_hub` | Self-FK, nullable | Null for hubs; required for service points |
| `code` | `CharField(16)`, unique | Company-wide branch code |
| `name` | `CharField(100)` | Display name |
| `city` | `CharField(100)` | Public tracking city |
| `pincode_prefix` | `CharField(3)`, nullable | Hub serviceability/routing prefix |
| `address` | `CharField(300)` | Branch address |
| `lat`, `lng` | `Decimal(9, 6)` | Branch coordinates |
| `is_active` | Boolean | Retire branches without deleting historical references |
| `created_at` | UTC timestamp | Creation time |

Database checks enforce that only hubs have no parent and service points
have one. Service-point parent type is validated by the service layer.
Shipment origin/destination references always point to hubs.

## 2. Booking Channels and Party Contacts

`Shipment.booking_channel` is `ONLINE` or `COUNTER`. Counter bookings record
their service-point `booking_branch` and `booked_by` staff account. Online
bookings have no `booking_branch` and are booked by the customer.

A walk-in sender is represented by a `Party` record with a name and contact
details (phone required; email optional). A Party is not a user account and
must never be auto-linked to a staff user. A staff phone number may be used
as a Party contact. Phone lookup returns only the minimum fields needed to
complete a booking and never exposes account data or shipment history.

Counter origin is always `booking_branch.parent_hub`. Pincodes validate
serviceability only; the sender's pincode never changes the counter booking's
origin hub. Recipient routing follows the approved destination routing rules.

## 3. Counter Booking and Payment Flow

Within one idempotent transaction:

1. Validate that the staff member is assigned to an active
   `SERVICE_POINT`.
2. Resolve `origin_hub` from `booking_branch.parent_hub`; validate sender and
   recipient pincodes for serviceability and resolve the destination.
3. Calculate the price on the server.
4. Create a `COUNTER` shipment and its Party contacts.
5. In the money phase, record a counter payment and immutable receipt. Phase
   1 records counter payments only; it does not implement a payment gateway.
6. Emit the initial tracking event and permitted booking notification.
7. Reuse the A6 label view for counter staff scoped to their service point.

Payment timings are `PAY_AT_COUNTER` and `PAY_AT_PICKUP`. A counter booking
is paid at the counter. Online prepayment and gateway integration are
deferred. The remaining payable amount/status must be represented explicitly
by the money ledger, not inferred from shipment status.

### Counter payment and receipt records (money phase)

- Record payment method (`CASH` or `UPI`), amount in paise, collector,
  service point, timestamp, and UPI reference when applicable.
- Derive the amount from the server-calculated shipment price.
- Make payment and receipt records append-only. Corrections use adjustment
  entries, not edits or deletion.
- Allocate unique sequential receipt numbers under a database transaction
  lock. A receipt stores an immutable snapshot of shipment, amount, payment
  method, branch, collector, and issue time.

## 4. Pickup Collection Custody Ledger (money phase)

The design permits agent collection only when both conditions hold:
`booking_channel = ONLINE` and `payment_timing = PAY_AT_PICKUP`. The agent
records a `PickupCollection` with shipment, assigned agent, amount, method,
and collection time. It starts as pending custody and does not count as
received cash or as a completed cash-close line.

Do not enable agent pickup collection in the initial counter-payment release.
It becomes operational only with the money-phase custody ledger and
two-party confirmation.

A `HUB_MANAGER` at the origin hub must record a second-party receipt
confirmation. Confirmation creates an immutable custody-ledger event and
makes the collection eligible for the hub cash-close process. Rejection or
dispute is also recorded as an append-only event; neither the collection nor
its history is edited in place. The collection amount must reconcile to the
shipment's outstanding balance, and duplicate collection/confirmation
requests must be idempotent.

**Close-allocation detail for approval:** `CashClose` is defined per
`SERVICE_POINT` per day, while pickup cash is received at a hub. The exact
service-point close to which a confirmed hub collection is posted has not
been specified. Preserve the two-party custody ledger now; settle this
allocation rule before implementation of the money phase rather than
silently creating a hub-level or shift-level close.

## 5. Daily Cash Close and Discrepancy Resolution

There is exactly one `CashClose` per `SERVICE_POINT` and
`Asia/Kolkata` business date. Shifts are out of scope. A close contains
server-computed expected cash, counted cash, expected UPI totals, a
submission timestamp, and an immutable submission snapshot. Submitting a
close prevents later payment entries from being backdated into that close.

`CompanySettings` stores the discrepancy threshold, initially `5000` paise.
A non-zero discrepancy requires a reason. `HUB_MANAGER` may resolve a
discrepancy up to the configured threshold; `FINANCE` is required above it.
Every resolution also requires a reason and writes an append-only adjusting
entry and audit event. A close or payment is never edited to make the
numbers match.

Cash-close submission and resolution are idempotent and serialized against
concurrent payment recording. The assigned `HUB_MANAGER` reviews closes for
service points beneath that hub; `FINANCE` may review company-wide.
