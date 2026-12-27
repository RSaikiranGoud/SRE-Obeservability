# Sentinel overlay for Postgres practices

Read this file before applying `SKILL.md` or any file under `references/`.

Sentinel uses the existing CNPG cluster and the dedicated `sentinel` database. This skill is a Postgres engineering reference, not permission to adopt Supabase.

- Do not add Supabase, a second database, pgvector, pg_cron, pgmq, or a hosted Postgres product.
- Do not create a replacement CNPG cluster or change monitoring infrastructure as part of routine backend work.
- Keep parameterized SQL. The current adapter is `backend/sentinel/storage.py`.
- Schema today is `sentinel_incidents`, `sentinel_audit` and `sentinel_investigations`. Additive migrations need architectural approval.
- RLS, Auth and PostgREST patterns in the upstream references do not apply unless a later approved design introduces tenant isolation in Postgres.
- PostgreSQL integration tests use `SENTINEL_TEST_POSTGRES_URL` against a disposable database. Never point tests at the live Sentinel database.
- SQLite remains the local unit-test adapter.
- Query, index, connection and locking guidance may be used when changing Sentinel-owned tables. Live `EXPLAIN ANALYZE` against production is out of scope unless the user authorises it.
