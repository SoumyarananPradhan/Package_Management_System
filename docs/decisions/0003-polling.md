# ADR 0003: Polling

## Decision

Use polling for live shipment and agent task updates; do not introduce a
push-transport requirement.

## Rationale

The API specifies read endpoints for live shipment data and agent tasks.
Polling fits these endpoints without adding a separate real-time transport.
