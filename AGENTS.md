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
