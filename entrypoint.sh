#!/bin/sh
set -eu

if [ "$#" -gt 0 ]; then
  exec "$@"
fi

python /app/backend/manage.py migrate --noinput
if [ "${SEED_DEMO:-false}" = "true" ]; then
  python /app/backend/manage.py seed_demo
fi
python /app/backend/manage.py prune_location_pings
exec gunicorn config.wsgi:application \
  --chdir /app/backend \
  --bind "0.0.0.0:${PORT:-8000}" \
  --workers 1 \
  --threads 4 \
  --access-logfile - \
  --error-logfile /dev/stdout
