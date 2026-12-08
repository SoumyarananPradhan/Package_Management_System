# Tenant migration plan

**Status:** Approved plan; not yet executed  
**Related decision:** [ADR 0005: Shared-schema multi-tenancy](decisions/0005-shared-schema-multitenancy.md)

This plan describes a controlled migration from the current single global
data set to organization-scoped rows. It is not evidence that a backup,
restore, migration or production cutover has been run.

## Safety rules

- Take and verify a restorable backup before touching the source database.
- Develop and rehearse against a separate, non-production PostgreSQL database
  with synthetic or appropriately masked data. Never copy production PII to a
  developer machine.
- Keep organization creation, invitations and tenant writes disabled until
  data validation, database constraints, tenant selectors and authorization
  tests pass.
- Do not deploy the tenant-unaware image after tenant activation. Its global
  queries could cross organization boundaries.
- Do not automatically reverse the migration after non-legacy tenant data has
  been created. Use a forward fix or an explicitly approved restore instead.

## Phase 0: Inventory and release readiness

1. Confirm the deployment's bootstrap-owner selection and maintenance
   window. ADR 0005 is approved; do not promote an arbitrary existing account.
2. Inventory every model, table, write path, selector, serializer, task,
   management command, export, admin action and endpoint that reads or writes
   user, hub, shipment, assignment, event, outbox, idempotency or location
   data. Record row counts, foreign-key constraints, unique constraints,
   indexes and orphan checks.
3. Confirm which existing OPS account becomes the legacy organization's
   `OWNER`; require an explicit operator selection and verify it before
   migration.
4. Measure table sizes and representative query plans. Estimate backfill
   duration and lock impact on a non-production copy.
5. Rehearse the existing PostgreSQL backup/restore procedure into a scratch
   database and record the measured dump size, dump duration, restore
   duration and verification results required by `docs/spec.md`.
6. Prepare a release image and a distinct migration job. Do not rely on the
   current web entrypoint's automatic migration behavior for this cutover.

**Gate:** no production migration until the inventory, owner selection,
backup/restore rehearsal, release procedure and rollback boundary are
approved.

## Phase 1: Schema expansion

1. Add the `Organization` table and unique slug constraint.
2. Add nullable organization foreign keys to each tenant-owned table:
   users, hubs, agent profiles, shipments, assignments, tracking events,
   outbox messages, idempotency keys and location pings.
3. Add supporting unique `(organization_id, id)` indexes and
   organization-leading query indexes using an online/concurrent approach
   where PostgreSQL and the deployment platform permit it.
4. Preserve global tracking-number uniqueness. Prepare the replacement
   organization-aware active-assignment constraint without dropping the
   existing constraint until data and code are ready.
5. Keep the existing application stopped or in maintenance mode during the
   production cutover. If a rehearsal requires the old image to remain
   running, prove that all writes receive the bootstrap organization before
   relying on that compatibility.

## Phase 2: Reversible legacy backfill

1. Create one explicitly named legacy organization with an approved slug.
2. In a resumable, batched data migration, attach every existing user and hub
   to it.
3. Derive agent-profile organization from its user and verify the profile hub
   has the same organization.
4. Derive shipment organization from its customer and verify both route hubs
   belong to it.
5. Derive assignment organization from its shipment and verify the agent and
   assigning user belong to it.
6. Derive tracking-event and outbox organization from their shipment;
   derive location-ping organization from its agent; derive idempotency-key
   organization from its user. Verify every non-null actor/owner reference
   belongs to the same organization.
7. Map existing `OPS`, `AGENT` and `CUSTOMER` roles without granting new
   privileges. Promote only the explicitly selected legacy owner to `OWNER`.
8. Preserve all primary keys, global tracking numbers, shipment statuses,
   assignments, events, outbox payloads and idempotency response data.
9. Implement the reverse data migration to detach only rows belonging to the
   legacy organization. Make reversal fail with a clear error if other
   organizations or non-legacy tenant data exist.

**Validation before constraints:** old/new row counts match; there are no
null organization IDs; every cross-table relationship has matching
organization IDs; global tracking numbers remain unique; active assignment
counts and the existing permission fixtures are unchanged.

## Phase 3: Enforce tenant invariants

1. Make organization foreign keys non-null.
2. Add and validate same-organization composite foreign keys for supported
   relationships. Use reversible database operations and verify Django's
   migration state matches the actual schema.
3. Add organization-leading indexes for selector filters, assignment
   lookups, event histories, outbox claims and location queries.
4. Replace global active-assignment uniqueness with the approved
   organization-aware constraint while preserving the one-active-assignment
   rule.
5. Run PostgreSQL constraint validation and representative query plans before
   accepting traffic.

## Phase 4: Tenant-aware application and cutover

1. Deploy the tenant-aware image with organization sign-up and invitations
   feature-flagged off. Bind authenticated users to exactly one organization
   and apply tenant-scoped selectors to every read; require organization
   context in every tenant write service and background task.
2. Run migration and application smoke checks using the release image. Verify
   public tracking still returns only the documented allowlist.
3. Run a data-driven permission matrix across endpoint, role, ownership and
   organization. Include guessed IDs from another organization for shipments,
   hubs, assignments, events, outbox records and idempotency keys; verify
   cross-organization requests return 404 without side effects or response
   data.
4. Run concurrent assignment, transition, idempotency and background-worker
   tests with separate organizations. Check for deadlocks and unique-constraint
   violations.
5. Confirm logs, telemetry, cache/throttle keys, exports, admin paths and
   email/invitation links do not cross tenant boundaries.
6. Enable organization creation and invitations only after all checks pass.
   Monitor 404/403 rates, database constraint errors, selector query
   performance and background-task failures.

## Rollback boundary

Before tenant activation, if only the legacy organization exists and no
tenant-specific data has been written, stop the tenant-aware release, reverse
the backfill/schema migration, verify the restored single-tenant counts and
constraints, then redeploy the previous image.

After another organization or tenant-specific data exists, do not point the
old global-scope image at the database and do not merge organizations
automatically. Stop writes and choose between a forward fix and restoring a
verified pre-cutover backup to a separate database. A database restore may
discard subsequent writes and requires an explicit recovery decision.

## Required test evidence

- Forward migration, backfill idempotency/resume, validation failure and
  guarded reverse migration on PostgreSQL.
- Two-organization endpoint matrix for `OWNER`, `OPS`, `AGENT` and
  `CUSTOMER`, including ownership and guessed cross-tenant IDs.
- Direct no-leak tests through assignment paths and idempotency replay/key
  collisions.
- Global tracking-number uniqueness and exact public response allowlist.
- Existing shipment/assignment concurrency tests plus cross-organization
  concurrency coverage.
- Query-count and index-plan checks for tenant selectors and operational
  lists.
- Measured scratch-database backup/restore rehearsal and readiness smoke test.

No migration, backup/restore rehearsal, tenant isolation test or deployment
has been performed as part of this proposal.
