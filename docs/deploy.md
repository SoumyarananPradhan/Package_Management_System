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
| `SECRET_KEY` | Generate a unique secret in Render; keep it private. |
| `DEBUG` | `false` |
| `DATABASE_URL` | The Neon pooled connection string from step 1, including `sslmode=require`. |
| `ALLOWED_HOSTS` | The service hostname shown by Render, without `https://` (for example `courier-tracker-example.onrender.com`). |
| `CSRF_TRUSTED_ORIGINS` | `https://` followed by that service hostname. |
| `SECURE_SSL_REDIRECT` | `true` |
| `SESSION_COOKIE_SECURE` | `true` |
| `CSRF_COOKIE_SECURE` | `true` |
| `TRUST_PROXY_SSL` | `true` |
| `SECURE_HSTS_SECONDS` | `31536000` |
| `SECURE_HSTS_INCLUDE_SUBDOMAINS` | `false` |
| `SECURE_HSTS_PRELOAD` | `false` |
| `NUM_PROXIES` | `1` for Render, so the client IP is derived from the proxy chain. |
| `LOGIN_THROTTLE_RATE` | Optional; default `5/min`. |
| `REGISTER_THROTTLE_RATE` | Optional; default `5/min`. |
| `SEED_PASSWORD` | Required when running `seed_demo`; do not set by default in production unless seeding is intended. |
| `OTP_SECRET` | Private random HMAC secret required for delivery OTP derivation. |

Set `NUM_PROXIES` to the number of trusted reverse proxies in front of the app.
Render places the app behind at least one proxy; `NUM_PROXIES=1` lets the
throttle derive the client IP from `X-Forwarded-For` instead of sharing the
proxy's address. Never set a larger value than the actual trusted proxy chain,
and never trust `X-Forwarded-For` from a directly reachable untrusted client.

Login and register throttles use Django's cache for counters. This starter
uses the local-memory cache, so counts are process-local and reset when a
worker restarts or when traffic is distributed across multiple instances.
They are abuse-rate controls, not a substitute for an application/database
rate-limit service. Run one instance when relying on these in-memory limits.

The two `false` HSTS flags are intentional for a Render-provided hostname:
you do not control its subdomains or the `onrender.com` preload domain.
Django's `check --deploy` will report W005 and W021 for those choices; these
warnings are expected and explained. For a domain you own, enable subdomains
only if every subdomain is HTTPS-only, and enable preload only after reviewing
the browser preload requirements.

Set `ALLOWED_HOSTS` and `CSRF_TRUSTED_ORIGINS` to the exact hostname Render
assigns to the service. If you add a custom domain later, add its hostname to
`ALLOWED_HOSTS` and its HTTPS origin to `CSRF_TRUSTED_ORIGINS`.

## 4. Deploy and verify

1. Save the environment variables and deploy the latest commit.
2. Wait for the Render health check at `/readyz` to pass. The first deploy
   applies the initial Django migrations.
3. Open the Render service URL. The starter page displays the `/healthz`
   application status.
4. To inspect deployment logs, open the service's **Logs** page. Django and
   Gunicorn logs are written to stdout/stderr.

Neon and Render free-tier limits and availability can change. Review each
provider's current plan details before relying on this setup for production
traffic. Do not use the local credentials in `docker-compose.yml` in a hosted
environment.
