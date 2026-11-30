FROM node:22-alpine AS frontend-build

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/backend \
    FRONTEND_DIST_DIR=/app/frontend/dist \
    STATIC_ROOT=/app/staticfiles

WORKDIR /app

COPY requirements.lock /app/requirements.lock
RUN pip install --no-cache-dir --requirement /app/requirements.lock

RUN groupadd --system --gid 10001 courier \
    && useradd --system --uid 10001 --gid courier --create-home courier

COPY --chown=courier:courier backend/ /app/backend/
COPY --from=frontend-build --chown=courier:courier /frontend/dist/ /app/frontend/dist/
COPY --chown=courier:courier entrypoint.sh /app/entrypoint.sh

RUN SECRET_KEY=collectstatic-build-only-placeholder \
    DATABASE_URL=postgresql://build:build@localhost:5432/build \
    python /app/backend/manage.py collectstatic --noinput \
    && sed -i 's/\r$//' /app/entrypoint.sh \
    && chmod 0555 /app/entrypoint.sh

USER courier
EXPOSE 8000
ENTRYPOINT ["/app/entrypoint.sh"]
