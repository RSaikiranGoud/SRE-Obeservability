---
name: sentinel-database
description: Change or review Sentinel-owned PostgreSQL and SQLite persistence. Use when editing storage, schema, migrations, incident lifecycle, audit history, or database tests.
---

# Sentinel database

Sentinel owns incident data only. `backend/sentinel/storage.py` never opens an infrastructure control connection.

## Current store

- Production: existing CNPG cluster, dedicated database, TLS as documented in `backend/docs/`
- Local/tests: `sqlite:///`
- Tables: `sentinel_incidents`, `sentinel_audit`, `sentinel_investigations`
- Startup `CREATE TABLE IF NOT EXISTS` plus additive SQL in `backend/migrations/`
- Parameterized SQL, one shared connection, reconnect-before-work
- Incident status: `open`, `resolved`, `retired`. Fingerprint deduplication. Audit is append-only.

## Rules

- Use the existing cluster. Do not create a replacement database or add another datastore.
- Keep payloads as backend incident JSON until an approved adapter maps them to the UI `Incident` type.
- Preserve audit and investigation history.
- Postgres practice reference: `.cursor/skills/supabase-postgres-best-practices/SKILL.md` plus its `SENTINEL.md` overlay. Ignore Supabase product, RLS-by-default, pgvector and pg_cron advice.
- Integration tests use a disposable database via `SENTINEL_TEST_POSTGRES_URL`. Never use the live Sentinel database.
- Schema changes, pooling, retention jobs and migration frameworks need architectural approval.

## Lifecycle reminders

- Two consecutive healthy, covered observations resolve an incident.
- Missing data does not auto-resolve.
- A later detection reopens.
