# ADR 0005: Shared-schema multi-tenancy

**Status:** Superseded by ADR 0006  
**Date:** 2026-12-03

## Context

The current model has globally scoped users, hubs, assignments and shipments.
Authorization distinguishes customer ownership, agent assignment and OPS
access, but it does not establish an organization boundary. Adding
organizations therefore changes the data model, query scope, account lifecycle
and every endpoint that reads or writes tenant-owned data.

The product requires a shared database schema, one organization per user for
now, globally unique tracking numbers, organization-scoped operations and no
organization disclosure from public tracking.

## Decision

### Organization and membership

- Add `Organization` with a required name and unique slug. Branding is a
  future setting, not part of the initial implementation.
- Each `User` has exactly one required organization. Store the user's
  organization-specific role on that user: `OWNER`, `OPS`, `AGENT` or
  `CUSTOMER`. Do not add a many-to-many membership model until users may
  belong to multiple organizations.
- Public organization sign-up creates the organization and its initial
  `OWNER` atomically. An `OWNER` may invite `OPS` and `AGENT` users into that
  organization using expiring, single-use invitation tokens. Store only a
  token hash and consume a token atomically.
- Resolve customer sign-up from the organization's portal slug/host. Never
  accept an arbitrary organization ID from a customer request.
- `OWNER` receives the current OPS operational permissions plus invitation
  and member-role management. `OPS` retains operational permissions but
  cannot manage organization membership or settings.

### Tenant ownership and relational integrity

Every tenant-owned row carries a non-null `organization_id`.
This includes users, hubs, agent profiles, shipments, assignments, tracking
events, outbox messages, idempotency keys and location pings. Future
organization-owned tokens and operational records must follow the same rule.

Tenant relationships must remain within one organization: for example,
shipment/customer/hubs, assignment/shipment/agent/assigner,
event/shipment/actor, outbox/shipment, profile/user/hub, location ping/agent,
and idempotency key/user. Keep ordinary foreign keys and enforce matching
organization IDs with PostgreSQL composite foreign-key constraints where
feasible. Add the required unique `(organization_id, id)` targets and manage
any constraints that Django cannot represent with reversible database
migrations. Do not rely on application validation alone for these invariants.

Tracking numbers remain globally unique; do not change their uniqueness to a
per-organization constraint. Public tracking may resolve a shipment by that
number, but its response must retain the exact public allowlist in
`docs/spec.md` and must never include an organization ID, name, slug, branding,
or other tenant metadata.

### Central tenant scoping

Use the existing `selectors.py` layer as the single application-level
tenant-scoping mechanism, consistent with the repository's scoped-read rule.
Every tenant-scoped selector requires an authenticated organization (or
explicit organization ID for trusted background work) and applies that scope
before returning a queryset or object. Services require the organization
explicitly and validate it against related objects before writes.

Views must not query tenant-owned models directly. Add architecture tests
that enforce the selector boundary, and permission tests for the endpoint
matrix. Do not introduce an unscoped fallback when tenant context is absent.
Cross-organization object IDs return 404, including IDs reached through
assignments and idempotency keys. Authentication and role failures retain
their documented 403 behavior.

Background jobs and management commands must receive or derive an explicit
organization; they must not assume a process-wide default tenant. Add
organization-leading indexes for tenant-scoped lists and relationships. Keep
the global tracking-number unique index and update the active-assignment
constraint to include organization scope where required by the final schema.

## Consequences

- All API selectors, services, serializers, background jobs, seed commands,
  dashboards and permission rules must be audited for organization scope.
- Organization context comes from the authenticated user or a resolved
  organization portal, never from an untrusted request body.
- Existing production deployment assumptions must be revisited: the current
  deploy guide describes one Render service and Neon database, and its
  entrypoint runs migrations at web startup. Tenant cutover requires a
  separately controlled migration/release step and a defined old-image
  rollback boundary.
- A legacy organization and an explicitly selected legacy owner are required
  before backfill. Do not promote an arbitrary OPS user automatically.
- The data backfill can be reversed before tenant activation. Once
  organization-specific data or writes exist, merging tenants back into one
  global scope is not a safe automatic rollback.

## Alternatives considered

- **Database/schema per organization:** rejected for the initial product
  because it multiplies migration, connection and operational management.
- **Optional organization IDs with view-by-view filtering:** rejected because
  one missed filter would expose another organization's data.
- **Multi-organization users and a membership table:** deferred because the
  requirement explicitly limits each user to one organization for now.
- **Rely only on PostgreSQL row-level security:** not selected as the sole
  mechanism. The application still needs an explicit tenant selector and
  service boundary; database relationship constraints provide additional
  protection without introducing connection-local tenant state in this
  decision.

## Approval record

Approved on 2026-12-03 for implementation of the full tenancy design.
Bootstrap-owner selection remains a deployment precondition and must be
explicit; this ADR does not promote an arbitrary existing account.
