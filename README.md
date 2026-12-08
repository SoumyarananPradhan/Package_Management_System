# Courier Tracker

Courier Tracker is a fictional parcel-booking and delivery-tracking demo. It
models a shipment from customer booking through pickup, hub transit, last-mile
delivery, and return-to-origin, with role-scoped access and an auditable
tracking timeline.

**Live demo:** Not deployed yet.

> **Public demo warning:** All seeded records are fictional. Demo logins and
> their shared password are public. Do not enter real names, contact details,
> addresses, or shipment information.

## Demo logins

The demo seed creates non-staff accounts for customer, agent, and OPS roles.
No superuser is created and the Django admin URL is disabled.

| Role | Login |
| --- | --- |
| Customer | `customer-1@courier.test` |
| Pickup agent (Hyderabad) | `hyd-agent-1@courier.test` |
| Delivery agent (Bengaluru) | `blr-agent-1@courier.test` |
| Operations | `ops@courier.test` |

**Shared demo password:** `Seed@123`

The web process restores the demo users, hubs, and missing shipment-status
fixtures on startup when `SEED_DEMO=true`. Authentication throttles remain
enabled. The free host may spin down while idle, so the first visit after
inactivity can take longer.

Follow the [three-minute demo walkthrough](docs/demo-script.md) to book a
shipment and demonstrate its delivery lifecycle.

## QORIVO landing page

The public `/` page presents the QORIVO road-scene storyboard. Desktop motion
is scroll-driven; mobile, reduced-motion, and no-JavaScript views keep the
chapters and tracking and sign-in actions available.

<table>
  <tr>
    <th>0%</th>
    <th>25%</th>
    <th>50%</th>
    <th>75%</th>
    <th>100%</th>
  </tr>
  <tr>
    <td><img src="frontend/screenshots/qorivo-stage3-1440x900-frame-000.png" width="180" alt="QORIVO landing page at the opening frame" /></td>
    <td><img src="frontend/screenshots/qorivo-stage3-1440x900-frame-025.png" width="180" alt="Truck moving through the booked chapter" /></td>
    <td><img src="frontend/screenshots/qorivo-stage3-1440x900-frame-050.png" width="180" alt="Truck passing the hub scan chapter" /></td>
    <td><img src="frontend/screenshots/qorivo-stage3-1440x900-frame-075.png" width="180" alt="Truck in the out-for-delivery chapter" /></td>
    <td><img src="frontend/screenshots/qorivo-stage3-1440x900-frame-100.png" width="180" alt="QORIVO trailer and customer, agent, and operations portals" /></td>
  </tr>
</table>

Mobile, reduced-motion, and no-JavaScript captures:

| Mobile (390 × 844) | Reduced motion (1440 × 900) | No JavaScript |
| --- | --- | --- |
| <img src="frontend/screenshots/qorivo-stage3-390x844-frame-000.png" width="220" alt="QORIVO mobile landing page" /> | <img src="frontend/screenshots/qorivo-stage3-1440x900-reduced-frame-000.png" width="220" alt="QORIVO reduced-motion storyboard" /> | [View full-page no-JavaScript capture](frontend/screenshots/qorivo-stage3-390x844-no-js.png) |

## Architecture

```mermaid
flowchart LR
    Browser["React + TypeScript SPA"] -->|same-origin session API, CSRF| Django["Django + DRF modular monolith"]
    Django --> Accounts["accounts"]
    Django --> Shipments["shipments"]
    Django --> Tracking["tracking"]
    Django --> Notifications["notifications / transactional outbox"]
    Django --> DB[(PostgreSQL)]
    Notifications -->|optional Celery dispatch| Redis[(Redis broker)]
    Django -->|WhiteNoise| Static["Vite-built static assets"]
```

The Docker image builds the SPA and serves it with Django and WhiteNoise. The
backend keeps business rules in services, scoped reads in selectors, and uses
PostgreSQL transactions for state changes and the outbox.

## Design decisions

- **Modular monolith:** one deployable application with domain boundaries,
  avoiding distributed-service overhead while the project is small. See
  [ADR 0001](docs/decisions/0001-modular-monolith.md).
- **Session authentication:** browser sessions and CSRF protection avoid
  long-lived bearer tokens in browser storage. See
  [ADR 0002](docs/decisions/0002-session-authentication.md).
- **Polling:** the UI polls live shipment data only during active delivery;
  this is simpler to operate than a push transport, at the cost of update
  latency and repeat reads. See [ADR 0003](docs/decisions/0003-polling.md).
- **Transactional outbox:** shipment events and notification intent commit
  together, then dispatch at least once. Consumers must tolerate duplicates.
  See [ADR 0004](docs/decisions/0004-transactional-outbox.md).

## Local setup

Requirements: Docker Compose, Git, and (for frontend development) Node.js 22.

```sh
cp .env.example .env
docker compose up --build
```

Open `http://localhost:8000`. `/healthz` is a liveness check that does not
query PostgreSQL; `/readyz` checks database readiness. The checked-in example
uses local-only credentials and is not suitable for a hosted environment.

For a seeded local demo, set `SEED_DEMO=true` in `.env` before startup. The
example seed password is intentionally public. To run without seeded demo
accounts, leave it `false`.

If Compose reports `unexpected end of JSON input`, check that `docker version`
shows a running **Server** section. If Docker Desktop cannot start, restart or
repair Docker Desktop before retrying Compose; do not prune images or volumes
as a first step.

Deployment steps for Render and Neon are in [docs/deploy.md](docs/deploy.md).

## Checks and test commands

The backend tests require PostgreSQL; SQLite is not supported. Run Docker and
the tests in separate terminals. In terminal 1, start only the database:

```powershell
docker compose up -d db
docker compose port db 5432
```

In terminal 2, from the repository root, derive the published host port and
point `DATABASE_URL` at the Compose database. The psycopg preflight exits with
a clear error and prevents pytest from starting if PostgreSQL is unreachable:

```powershell
$binding = docker compose port db 5432
if ($LASTEXITCODE -ne 0 -or -not $binding) {
    throw "Could not find the published PostgreSQL port. Start the db service in terminal 1."
}
$dbPort = ($binding.Trim() -split ':')[-1]
$env:DATABASE_URL = "postgresql://courier:courier@127.0.0.1:$dbPort/courier"
$env:SECRET_KEY = "local-test-only"

@'
import os
import sys
import psycopg

try:
    with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=3):
        pass
except psycopg.OperationalError as exc:
    print(f"Test PostgreSQL is unreachable: {exc}", file=sys.stderr)
    raise SystemExit(1)

print("Test PostgreSQL connection OK.")
'@ | python -
if ($LASTEXITCODE -ne 0) {
    throw "Database preflight failed; pytest was not run."
}

python -m pytest
```

Use the Compose-published host port, not `db:5432` (which is only reachable
inside the Compose network) or an assumed `localhost:5432`. Keep the Docker
terminal running while pytest runs in terminal 2. Other backend checks:

```powershell
python -m ruff check .
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run test
npm --prefix frontend run build
docker compose build
```

The browser smoke test runs against a running Compose stack with demo data:

```sh
npm --prefix frontend run test:e2e
```

The CI workflow runs backend lint/tests, frontend lint/typecheck/unit tests and
build, a booking-to-delivery Playwright test, plus a Docker image build. See
`.github/workflows/ci.yml`.

### Audit verification (2026-12-01)

Verified in the current workspace:

- `python -m ruff check .` — passed.
- An earlier `python -m pytest` attempt used `localhost:5432` instead of the
  Docker Compose-published PostgreSQL port. Its database setup errors are not
  valid test results; rerun using the PostgreSQL command above.
- Focused client-IP throttle tests — **4 passed** without database access.
- `npm --prefix frontend run lint` — passed.
- `npm --prefix frontend run typecheck` — passed.
- `npm --prefix frontend run test` — **9 files, 29 tests passed**.
- `npm --prefix frontend run build` — passed; Vite reports a 500 kB chunk-size
  advisory.
- `npm --prefix frontend audit --audit-level=moderate` — **0 vulnerabilities**
  after upgrading the locked `cross-spawn` dependency.
- `pip-audit -r requirements.lock` and `pip-audit -r requirements-dev.lock` —
  **no known vulnerabilities found**.
- `python backend/manage.py check --deploy` — exited successfully using
  representative production settings, with warnings W001, W005, and W021.
- The booking-to-delivery Playwright test is wired into CI but was not run
  locally because a disposable PostgreSQL database was unavailable.
- The 50,000-shipment seed and `EXPLAIN ANALYZE` list benchmark were **not run**;
  no shared or existing database was used.
- Docker image build, live proxy-chain verification, and deployment checks
  against a hosted service remain **unverified**.

## Known limitations

- The live service has not been deployed yet.
- The configured `NUM_PROXIES` value must be verified against the actual
  hosting proxy chain before deployment; repository tests cover selection
  logic, not the provider's live headers.
- Customer and OPS list-query plans have not been measured at 50,000 shipments.
- The Render free service can cold-start, and this one-instance setup runs
  migrations at startup. Do not scale it horizontally without changing the
  migration/startup and throttle design.
- Django's local-memory throttle counts are process-local and reset on
  restart; they are basic abuse controls, not a distributed rate limiter.
- Browser polling is intentionally not push-based. Live location is a
  short-lived demo signal, not a continuous GPS feed.
- The default demo notification channel is console; this is not a production
  email delivery configuration.
- Public tracking intentionally omits names, contact details, addresses,
  agent information, and OTPs.
- Follow [docs/rollback.md](docs/rollback.md) for rollback constraints and
  recovery steps.

## Project requirements

See [AGENTS.md](AGENTS.md) for implementation rules and
[docs/spec.md](docs/spec.md) for the application behavior contract.
