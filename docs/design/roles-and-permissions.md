# Roles, Scoping, and Permission Matrix

**Status:** Approved design — Phase 1 backend in progress; later permissions gated

## 1. Role Definitions and Scope

The service operates one company. Each account has one role.
`CompanySettings` is a single record managed by `ADMIN`.

| Role | Scope | Branch assignment | Purpose |
| --- | --- | --- | --- |
| `ADMIN` | Company-wide | None | Manages company settings, staff access, branches, and audit records. |
| `HUB_MANAGER` | Own hub and its child service points | Required `HUB` branch | Manages hub operations, local task assignment, service-point close review, and permitted delivery overrides. |
| `COUNTER_STAFF` | Own service point | Required `SERVICE_POINT` branch | Creates counter bookings and Party contacts, records counter payments, prints receipts/labels, and submits the daily close. |
| `OPS` | Company-wide operations | None | Coordinates cross-hub shipment operations and assignments; cannot resolve cash discrepancies or delivery-OTP overrides. |
| `FINANCE` | Company-wide financial records | None | Reviews closes and financial records; resolves any discrepancy with an adjusting entry; cannot transition shipments. |
| `AGENT` | Active assignments and own hub tasks | Required `HUB` branch | Performs assigned pickup/delivery work and records pickup collections. |
| `CUSTOMER` | Own shipments | None | Books online shipments, tracks them, and authenticates with either password or email OTP. |

`Party` is a contact record, not an account. Counter lookup may use a phone
number also used by a staff account, but must never link the Party to that
staff user. Staff phone numbers are allowed contact data.

## 2. Scoping Rules

1. `ADMIN`, `OPS`, and `FINANCE` have company-wide scope only for the
   capabilities listed below; this does not grant every role every action.
2. `HUB_MANAGER` reads and operates on the assigned hub and its child
   service points. Out-of-scope object IDs return `404`.
3. `COUNTER_STAFF` reads and operates on its assigned service point's counter
   bookings, receipts, and `CashClose`. Out-of-scope object IDs return `404`.
4. `AGENT` reads shipment data only for active assignments and tasks at the
   agent's hub.
5. `CUSTOMER` reads only shipments owned by that customer. The recipient
   contact is distinct from the booking customer.
6. A role-gated action by an otherwise authenticated but ineligible role
   returns `403`.

## 3. Permission Matrix

Legend: **Company** = company-wide; **Hub** = own hub and child service
points; **SP** = own service point; **Asgn** = active assignment;
**Own** = customer's own shipment; **403** = denied by role;
**404** = object outside that role's scope.

| Capability | `ADMIN` | `HUB_MANAGER` | `COUNTER_STAFF` | `OPS` | `FINANCE` | `AGENT` | `CUSTOMER` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Staff password + TOTP when required / recovery-code login | Yes | Yes | Yes | Yes | Yes | Yes | 403 |
| Customer password login | 403 | 403 | 403 | 403 | 403 | 403 | Yes |
| Customer email-OTP login | 403 | 403 | 403 | 403 | 403 | 403 | Yes |
| Manage `CompanySettings` | Company | 403 | 403 | 403 | 403 | 403 | 403 |
| Manage staff accounts and roles | Company | 403 | 403 | 403 | 403 | 403 | 403 |
| Read company audit log | Company | 403 | 403 | 403 | 403 | 403 | 403 |
| Create/edit `HUB` and `SERVICE_POINT` branches | Company | 403 | 403 | 403 | 403 | 403 | 403 |
| View branches / request quote | Company | Hub | SP | Company | 403 | Own hub / quote | Quote |
| Create `ONLINE` booking | 403 | 403 | 403 | 403 | 403 | 403 | Own |
| Look up/create walk-in `Party` | Company | Hub | SP | 403 | 403 | 403 | 403 |
| Create `COUNTER` booking and record counter payment | Company | Hub (child SP) | SP | 403 | 403 | 403 | 403 |
| View/print counter receipt | Company | Hub | SP | 403 | Company | 403 | 403 |
| Print A6 shipment label | Company | Hub | SP | Company | 403 | 403 | Own |
| Submit service-point daily cash close | 403 | 403 | SP | 403 | 403 | 403 | 403 |
| View daily cash closes | Company | Hub | SP | 403 | Company | 403 | 403 |
| Resolve discrepancy up to configured threshold | 403 | Hub | 403 | 403 | Company | 403 | 403 |
| Resolve discrepancy above threshold | 403 | 403 | 403 | 403 | Company | 403 | 403 |
| Record a cash-close adjustment | 403 | Hub (authorized resolution) | 403 | 403 | Company | 403 | 403 |
| List shipment operations | Company | Hub | SP | Company | Company (financial read only) | Asgn | Own |
| View shipment detail | Company | Hub | SP | Company | Company (OTP masked) | Asgn | Own |
| View live shipment location | Company | Hub | 403 | Company | 403 | 403 | Own |
| Cancel before pickup | Company | Hub | SP | Company | 403 | 403 | Own |
| Assign / replace pickup or delivery agent | Company | Hub | 403 | Company | 403 | 403 | 403 |
| Transition pickup / transit / delivery lifecycle | Company | Hub (hub scans) | 403 | Company | 403 | Asgn (per state machine) | 403 |
| Complete delivery with recipient-shared OTP | 403 | 403 | 403 | 403 | 403 | Asgn (delivery) | 403 |
| Approve OTP override for unreachable recipient / lockout | 403 | Hub (reason + audit; shipment flagged) | 403 | 403 | 403 | 403 | 403 |
| Request/resend delivery OTP | 403 | Hub | 403 | 403 | 403 | Asgn (rate-limited) | Recipient (rate-limited) |
| View/operate hub dashboard | Company | Own hub | 403 | Company | 403 | 403 | 403 |
| Create / assign / claim `HubTask` | Company | Hub | SP (own tasks) | Company | 403 | Claim own-hub eligible task | 403 |
| Agent tasks and location ping | 403 | 403 | 403 | 403 | 403 | Own | 403 |
| Reset staff TOTP and recovery access | Company (audited) | 403 | 403 | 403 | 403 | 403 | 403 |

Every cash discrepancy resolution requires a non-empty reason and an
append-only adjusting entry. A resolution never edits the submitted close or
payment. `HUB_MANAGER` is limited to the configured threshold; `FINANCE` may
resolve discrepancies above it.

## 4. Permission Test Coverage

The backend permission tests should exercise each role against its allowed
and denied endpoints, including:

- Hub and service-point boundaries, with out-of-scope IDs returning `404`.
- Party lookup that does not reveal account history or link to a staff user,
  even when the phone numbers match.
- Counter payment and cash-close access limited to the assigned service
  point.
- `HUB_MANAGER` resolution at or below the configured threshold, `FINANCE`
  resolution above it, and rejection of missing reasons or missing adjusting
  entries.
- Delivery override denied to `AGENT`, `OPS`, and all roles except
  `HUB_MANAGER`; approved overrides audited and flagged for review.
- `ADMIN`-only settings changes, TOTP reset audit events, and recovery-code
  use.
