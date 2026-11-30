# ADR 0004: Transactional outbox

## Decision

Use an outbox to record messages transactionally with the shipment changes
that produce them.

## Rationale

The specification includes OutboxMessage records and asynchronous message
delivery statuses, attempts, and availability timestamps.
