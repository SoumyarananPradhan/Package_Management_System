# Three-minute demo walkthrough

Use the public demo accounts in the repository README. All records and
credentials are fictional and public; never enter real personal data.

## 0:00–0:30 — Book a shipment

1. Sign in as `customer-1@courier.test`.
2. Open **New shipment**.
3. Enter a Hyderabad sender pincode (`500001`) and Bengaluru recipient
   pincode (`560001`), then request a quote and book.
4. Point out the generated tracking number and the initial `CREATED` event.

## 0:30–1:10 — Assign pickup and scan the parcel

1. Sign in in another browser context as `ops@courier.test`.
2. Find the new shipment, assign pickup to the Hyderabad agent, and open the
   shipment detail.
3. Sign in as `hyd-agent-1@courier.test`, open **My tasks**, and mark the
   parcel picked up. The completed task returns to the task list.
4. As OPS, record the Hyderabad hub scan to move it to `IN_TRANSIT`.

## 1:10–2:10 — Start delivery and show customer OTP

1. As OPS, assign delivery to `blr-agent-1@courier.test`.
2. Sign in as that agent, open **My tasks**, and start delivery.
3. Return to the customer session. The shipment detail shows the time-limited
   delivery OTP only to its owner while the status is `OUT_FOR_DELIVERY`.
4. Point out that the live-location panel is available during active delivery.

## 2:10–3:00 — Confirm delivery and public tracking

1. As the Bengaluru delivery agent, enter the customer's OTP and confirm
   delivery. The task closes and the agent returns to the task list.
2. Show the customer's final `DELIVERED` timeline.
3. Open public tracking with the tracking number and note that its response
   exposes only the tracking number, status, hub cities, and public timeline.

The seed also creates service-generated examples across every shipment
status. Use those fixtures to inspect transitions and the public tracking
allowlist without altering the walkthrough shipment.
