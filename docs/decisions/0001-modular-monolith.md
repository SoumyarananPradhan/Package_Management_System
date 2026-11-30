# ADR 0001: Modular monolith

## Decision

Build the backend as a modular monolith, organized around the accounts,
shipments, tracking, and notifications apps.

## Rationale

The specified layout and business domains support clear internal boundaries
without requiring distributed services.
