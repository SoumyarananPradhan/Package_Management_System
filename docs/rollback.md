# Rollback and recovery

This deployment uses a single Render web service and Neon PostgreSQL. No
deployment has been performed from this audit.

## Application rollback

1. Stop further deploys and record the failing release identifier and relevant
   Render logs.
2. In Render, roll back to the last known-good image/deploy. Do not rebuild an
   older source revision as a substitute for selecting the known-good release
   unless that revision and its image are understood.
3. Check `/healthz` and `/readyz`, then verify login, shipment creation, public
   tracking, and the OPS/agent lifecycle using fictional test data.
4. If the rollback does not restore service, keep the deployment paused and
   investigate the schema and logs before attempting another release.

## Database and migration recovery

- Application rollback does not reverse Django migrations. Migrations should
  use an expand/contract approach so the current application and the preceding
  release can both tolerate the schema during rollback.
- Do not run `migrate` backwards or delete migration records as an incident
  shortcut.
- Before a migration with destructive or non-backward-compatible effects,
  create and verify a Neon restore point or branch. Test recovery against a
  separate database before changing the service's `DATABASE_URL`.
- If data restoration is required, restore to a separate Neon branch/database,
  validate its schema and records, then deliberately switch the service
  connection string. A restore can discard writes made after its recovery
  point.
- Keep credentials private. Never copy production database contents into a
  local, test, or demo database.

## Current operational limits

The free-tier single-instance deployment, live proxy topology, restore
procedure, and rollback timing have not been verified against a deployed
service. Do not treat this document as evidence that a production rollback has
been rehearsed.
