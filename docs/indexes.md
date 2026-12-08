# Shipment indexes

- `shipment_customer_created_idx` (`customer`, `-created_at`) accelerates
  a customer's shipment history and newest-first ordering.
- `shipment_status_created_idx` (`status`, `-created_at`) accelerates
  operations queues filtered by status and ordered newest first.
- `shipment_dest_hub_status_idx` (`destination_hub`, `status`) accelerates
  destination-hub work queues that need rows of one status.

## Disposable 50,000-shipment plan check

The customer history, OPS status queue, OPS hub-plus-status list, and four OPS
summary queries were checked with `EXPLAIN (ANALYZE, BUFFERS)` on an isolated,
non-persistent PostgreSQL 17 database containing 50,000 fictional shipments
and 50,000 tracking events. No host port or shared database was used.

- Customer history used `shipment_customer_created_idx`: 20 rows in 0.10 ms.
- The OPS status queue used `shipment_status_created_idx`: 20 rows in 0.07 ms.
- Hub-plus-status filtering used that same status index and evaluated the
  origin-or-destination hub predicate as a filter: 20 rows in 0.10 ms.
- The OPS summary executed four data queries. The shipment aggregate took
  18.0 ms; delivery-outcome aggregation used a sequential scan of 50,000
  events and took 13.7 ms; agent assignment aggregation took 3.1 ms; and the
  stale-shipment query used the existing shipment/event indexes and took
  66.5 ms.

The measured delivery-event scan was not expensive enough to justify an
additional index at this dataset size. No indexes were added. Results are
single-run, warm-cache observations—not production SLOs; remeasure with
production-scale event volume and representative traffic before changing
indexes.
