# Outbox and notifications

Notification delivery is at-least-once. A send can succeed remotely and fail
before the local `SENT` update is committed, so replay can occur. Consumers
must treat repeated event identifiers as duplicates.

The dispatcher leases due `PENDING` rows for 60 seconds using
`select_for_update(skip_locked=True)`, sends outside the database transaction,
and then records `SENT` or backoff. The fifth failed attempt sets `FAILED`.

Outbox payloads contain only identifiers and status/event identifiers. OTP
values are never serialized into payloads or idempotency responses. If an event
requires an OTP, the send-time code derives it locally and does not include or
log the value.

Inline dispatch uses `transaction.on_commit(..., robust=True)` and a small
batch. It never changes the result of the originating request. Celery mode
enqueues a sweep after commit and uses Beat every 60 seconds. Celery and Beat
require Redis in Compose.
