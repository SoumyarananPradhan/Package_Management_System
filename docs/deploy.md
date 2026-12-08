# Deploy to Render with Neon

This deployment uses one Render free web service and a Neon PostgreSQL
database. The free web service can spin down when idle, and the first request
after a spin-down can be slow. The entrypoint runs migrations before Gunicorn;
keep this deployment to one web-service instance so only one process performs
startup migrations at a time.

## 1. Create a Neon database

1. Sign in to the [Neon Console](https://console.neon.tech/) and create a
   project in a region close to the Render service.
2. Open **Connect**, select the branch, database, and role, then choose the
   pooled connection string. The pooled endpoint is suitable for the app's
   single Gunicorn worker.
3. Keep the connection string private. Ensure it includes `sslmode=require`;
   Neon requires TLS for remote connections.

## 2. Create the Render service

1. Push this repository to a Git provider connected to your Render account.
2. In the Render Dashboard, choose **New → Web Service**, connect the
   repository, and select the `Docker` runtime.
3. Use the repository root as the Docker build context and leave the Dockerfile
   path as `./Dockerfile`.
4. Set the health check path to `/readyz`.
5. Choose the **Free** instance type. Do not configure multiple instances.

The Docker image builds the frontend, installs the locked Python dependencies,
collects static files, and starts the web process. At runtime the entrypoint
runs `manage.py migrate` and then starts Gunicorn on Render's `$PORT`.

## 3. Configure environment variables

In the service's **Environment** settings, add:

| Key | Value |
| --- | --- |
| `SECRET_KEY` | Generate a unique, high-entropy secret; keep it private. |
| `DEBUG` | `false` |
| `DATABASE_URL` | The Neon pooled connection string from step 1, including `sslmode=require`. |
| `ALLOWED_HOSTS` | The service hostname shown by Render, without `https://` (for example `courier-tracker-example.onrender.com`). |
| `CSRF_TRUSTED_ORIGINS` | `https://` followed by that service hostname. |
| `SECURE_SSL_REDIRECT` | `true` |
| `SESSION_COOKIE_SECURE` | `true` |
| `CSRF_COOKIE_SECURE` | `true` |
| `TRUST_PROXY_SSL` | `true` |
| `SECURE_HSTS_SECONDS` | `3600` |
| `SECURE_HSTS_INCLUDE_SUBDOMAINS` | `false` |
| `SECURE_HSTS_PRELOAD` | `false` |
| `NUM_PROXIES` | Set to the verified number of trusted proxies in the live request chain. |
| `LOGIN_THROTTLE_RATE` | Optional; default `5/min`. |
| `REGISTER_THROTTLE_RATE` | Optional; default `5/min`. |
| `OTP_SECRET` | Private random HMAC secret required for delivery OTP derivation. |
| `ENABLE_ADMIN` | `false` for the public demo. |
| `SEED_DEMO` | `true` to restore demo accounts and status fixtures at startup. |
| `SEED_PASSWORD` | `Seed@123` for the intentionally public demo accounts only. |
| `NOTIFICATION_DISPATCH` | `inline` for this single web-service demo. |
| `NOTIFICATION_CHANNEL` | `console` for this demo. |

Generate `SECRET_KEY` outside the repository, for example with
`python -c "import secrets; print(secrets.token_urlsafe(64))"`. Do not reuse
the local example value or commit the generated secret.

Set `NUM_PROXIES` only after verifying the live request chain and the
`X-Forwarded-For` values supplied by the hosting proxy. The value `1` is an
unverified deployment assumption until checked against a live Render request;
this repository has not been deployed. Never set a larger value than the
actual trusted proxy chain, and never trust `X-Forwarded-For` from a directly
reachable untrusted client.

The demo credentials are public and intentionally shared by the seeded
customer, agent, and OPS accounts. The records are fictional; do not enter
real personal or shipment data. `SEED_DEMO=true` idempotently restores the
demo users, hubs, and missing status fixtures whenever the web container
starts. It does not create a superuser, and `ENABLE_ADMIN=false` keeps `/admin/`
unavailable. Keep authentication throttles enabled. To deploy without the
public demo, set `SEED_DEMO=false` and omit `SEED_PASSWORD`.

Login and register throttles use Django's cache for counters. This starter
uses the local-memory cache, so counts are process-local and reset when a
worker restarts or when traffic is distributed across multiple instances.
They are abuse-rate controls, not a substitute for an application/database
rate-limit service. Run one instance when relying on these in-memory limits.

Start HSTS with `SECURE_HSTS_SECONDS=3600`, and keep both
`SECURE_HSTS_INCLUDE_SUBDOMAINS=false` and `SECURE_HSTS_PRELOAD=false`. This
one-hour value allows a cautious initial rollout. Django's
`check --deploy` still reports W005 because subdomain coverage is disabled and
W021 because preload is disabled; these are intentional for a Render-provided
hostname, whose subdomains and `onrender.com` preload eligibility you do not
control. The schema check may also report drf-spectacular W001 for duplicate
choice-set naming. A local `check --deploy` with representative production
settings exited successfully with these warnings; that is not verification of
a live deployment. The short max-age is not an excuse to enable either HSTS
flag. For a domain you own, consider increasing the duration only after HTTPS
is verified, and enable subdomains or preload only after reviewing all
affected hosts and the browser preload requirements.

Set `ALLOWED_HOSTS` and `CSRF_TRUSTED_ORIGINS` to the exact hostname Render
assigns to the service. If you add a custom domain later, add its hostname to
`ALLOWED_HOSTS` and its HTTPS origin to `CSRF_TRUSTED_ORIGINS`.

## 4. Deploy and verify

1. Save the environment variables and deploy the latest commit.
2. Wait for the Render health check at `/readyz` to pass. The first deploy
   applies the initial Django migrations.
3. Open the Render service URL. The Courier Tracker page displays the
   `/healthz` application status.
4. The live demo URL is not deployed yet. Once deployed, publish the Render
   URL and the demo logins described in the repository README.
5. To inspect deployment logs, open the service's **Logs** page. Django and
   Gunicorn logs are written to stdout/stderr.

Neon and Render free-tier limits and availability can change. Review each
provider's current plan details before relying on this setup for production
traffic. Do not use the local credentials in `docker-compose.yml` in a hosted
environment. For recovery procedures, see [rollback guidance](rollback.md).
