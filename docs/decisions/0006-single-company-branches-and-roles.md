# ADR 0006: Single company, branches, and staff roles

**Status:** Accepted  
**Date:** 2026-12-04  
**Supersedes:** ADR 0005

## Context

The approved design is for one company, with operational access scoped to
branches rather than organizations. The existing implementation has
organization-owned data, organization registration, and an `OWNER` role.
Removing those records immediately would risk historical data and make
rollback unsafe.

## Decision

- The application has one company. `CompanySettings` is a singleton managed
  by `ADMIN`; organizations are not a product concept or authorization
  boundary.
- `HUB` and `SERVICE_POINT` are represented by the branch hierarchy.
  `SERVICE_POINT` has one parent `HUB`.
- The roles are `ADMIN`, `OPS`, `HUB_MANAGER`, `COUNTER_STAFF`, `AGENT`,
  `CUSTOMER`, and `FINANCE`. `OWNER` is removed. Existing `OWNER` accounts
  migrate to `ADMIN`; existing `OPS` accounts remain `OPS`. No OPS account
  is automatically assigned a new branch role.
- Branch-scoped reads use centralized selectors. Views do not implement
  ad-hoc branch filters.
- Legacy organization tables, foreign-key columns, and their existing values
  are retained during Phase 1. Organization foreign keys become nullable so
  new company-wide records need not invent an organization. New code does
  not use these fields for authorization or require organization context.
- A durable migration snapshot records each pre-existing user's legacy role
  and branch before role conversion. Reverse migration restores those values.
  Downgrade must stop if it encounters a user without a snapshot; it must
  never guess a legacy role for newly created staff.
- Phase 1 adds branch structure, role/branch assignment, and company
  settings only. Counter booking and payment records remain in Phase 2.

## Consequences

- Existing organization data remains available for compatibility and audit,
  but organization registration, invitations, and membership management are
  no longer exposed as product workflows.
- Existing views, services, background tasks, and tests must stop depending
  on organization filters for single-company authorization.
- Rollback is safe for users with a durable legacy snapshot. Data created
  after migration that has no legacy equivalent requires an explicit
  conversion or restore before downgrade.
