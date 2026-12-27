#!/usr/bin/env bash
# Disposable PostgreSQL adapter check. Not for production or the Sentinel incident store.
set -euo pipefail

ROOT="${1:-/tmp/sentinel-pg}"
NETWORK=sentinel-pg-test
PG_NAME=sentinel-postgresql-test
PG_PASSWORD="${SENTINEL_POSTGRESQL_TEST_PASSWORD:-Sentinel_Test_1}"

cleanup() {
  docker rm -f "$PG_NAME" >/dev/null 2>&1 || true
  docker network rm "$NETWORK" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker rm -f "$PG_NAME" >/dev/null 2>&1 || true
docker network rm "$NETWORK" >/dev/null 2>&1 || true
docker network create "$NETWORK" >/dev/null
docker run -d --network "$NETWORK" --name "$PG_NAME" -e "POSTGRES_PASSWORD=$PG_PASSWORD" postgres:16-alpine >/dev/null

for _ in $(seq 1 30); do
  if docker exec "$PG_NAME" pg_isready -U postgres >/dev/null 2>&1; then
    break
  fi
  sleep 2
done
docker exec "$PG_NAME" pg_isready -U postgres >/dev/null

docker run --rm --network "$NETWORK" \
  -v "$ROOT/backend:/app" -w /app \
  -e "SENTINEL_POSTGRESQL_TEST_DSN=postgresql://postgres:${PG_PASSWORD}@${PG_NAME}:5432/postgres" \
  python:3.13-slim \
  bash -lc "pip install --no-cache-dir -r requirements.lock >/tmp/pip.log && python3 -m unittest tests.test_platform_live.LivePostgresqlTests tests.test_platform_intelligence.PostgresqlAdapterTests -q"

echo "postgresql_disposable_validate_ok"
