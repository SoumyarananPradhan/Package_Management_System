- Stack: Python 3.13, Django 5.2 LTS, DRF 3.18.x, PostgreSQL, psycopg 3;
  React, Vite, TypeScript (strict), Tailwind, TanStack Query, React Router.
- Check library APIs against official docs for the installed version.
  Commit lock files with exact versions. Never invent an API.
- Layout: backend/config, backend/apps/{accounts,shipments,tracking,
  notifications}, frontend/, docs/.
- Business rules live in services.py, scoped reads in selectors.py,
  views stay thin. No business logic in signals. No repository layer.
- Before coding, show a short plan. Make focused changes only.
- Add tests with every behaviour. Tests run on PostgreSQL, never SQLite.
- Before finishing, run ruff, pytest, frontend lint, type check and build
  where they exist. Report each command and its real result.
  Never say a check passed unless you ran it.
- No secrets in the repository. Keep .env.example current.
- Explain why before adding any dependency.

## Backend PostgreSQL tests

The backend test suite requires PostgreSQL; do not use SQLite. Run the
database and tests in separate terminals.

Terminal 1, from the repository root:

```powershell
docker compose up -d db
docker compose port db 5432
```

Terminal 2, also from the repository root. Derive the mapped host port rather
than assuming localhost port 5432. The connection preflight stops with an
explicit error before pytest starts if the database is unreachable:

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

Keep terminal 1 running while tests execute. `db:5432` is the Compose-internal
address and must not be used by pytest running on the host. Do not treat results
from an assumed `localhost:5432` as valid for this project.
