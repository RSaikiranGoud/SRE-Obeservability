# Database recovery fix (v0.2.1)

On 24 November 2026, the existing CNPG cluster reported three ready instances
and a healthy primary. A fresh connection from the Sentinel pod using its
existing role, service address, and verified TLS succeeded. Incident, audit,
and investigation tables were accessible with the expected ownership.
Nevertheless, Sentinel returned `503 database_unavailable`, with no completed
scan in its current process.

Sentinel restarted at 19:43:50 UTC on 21 November; CNPG's Ready condition
transitioned to true at 19:46:40 UTC. These observations support an initial
database outage during startup. The old application attempted initialization
once and permanently skipped its scheduler on failure. It also reused one
database connection without recovery after a later disconnect. The original
driver error and the cause of the earlier container exit are not established.

## Changed behavior

- Failed initialization retries in the background after 1, 2, 4, 8, 16, then
  30 seconds, capped at 30 seconds between subsequent attempts. Connection
  attempts retain the five-second connection timeout.
- Liveness remains available during the outage. Readiness stays unavailable
  until initialization and a successful scan complete. Retrying initialization
  also works when scheduling is disabled.
- Successful initialization starts the existing scheduler once. Its five-minute
  cadence and seven-day baseline remain unchanged.
- PostgreSQL transactions check the idle connection before starting caller work.
  A missing, closed, or disconnected connection is replaced, with at most one
  retry of that check per operation. The existing URL and TLS settings are reused.
- Connection failure during caller work or commit is surfaced, and the broken
  connection is discarded. The operation is **not automatically replayed**:
  an interrupted commit may already have succeeded. A subsequent operation can
  reconnect; the scheduler can try its next scan at the normal interval.
- Failed initialization closes partial connections. Shutdown waits for any
  in-flight initialization worker before closing the store. Driver exception
  text and credentials are not returned by health endpoints.

No schema migration, data deletion, connection pool, new database cluster,
infrastructure permissions, log access, or model integration changes are included.

## Validation

Validated locally on 24 November 2026: **158 tests passed, none skipped**,
including the opt-in PostgreSQL tests against a disposable local PostgreSQL 17
container. No live CNPG connection was used by these tests.

`tests/test_database_recovery.py` covers startup backoff, readiness recovery,
scheduled detection and incident persistence, shutdown during initialization,
closed and stale connections, outage/restoration, schema initialization failure,
and avoiding write replay. The opt-in PostgreSQL test disconnects only its own
backend and checks that incident identity, audit history, and investigation
revisions survive reconnection.

Run the normal suite with:

```powershell
python -m unittest discover -s tests -q
```

The PostgreSQL tests additionally require `SENTINEL_TEST_POSTGRES_URL` pointing
to a dedicated **disposable local test database**. Never point these tests at
the live Sentinel database: they write synthetic incidents and terminate their
own test connection.

## Deployment status

Deployed with explicit user approval on 24 November 2026. Only the Sentinel
Deployment image was changed, to
`harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.1@sha256:79e945865c52c19d2be07ba09e95b73bbf3662021329fb211fbb7c3a2af3689c`.

The new pod became ready, `/health` reported v0.2.1, and `/ready` returned 200.
Its scheduled scan completed with no error or collection failures. TLS remained
enabled, the interval remained 300 seconds, the baseline remained seven days,
and all log flags remained disabled. Fingerprints verified preservation of all
277 pre-existing incident identities, 25,417 audit records, and 1,081 immutable
investigation revision records. These are pre-deployment counts, not current
totals after resumed scans.

Protected-resource checks confirmed the existing CNPG cluster, LiteLLM, Fathom,
Prometheus, node exporter, and Sentinel configuration, CA, and application secret
were unchanged. CNPG remained healthy. The exact Linux image passed 156 tests
with two opt-in PostgreSQL tests skipped; those PostgreSQL tests had already
passed in the full 158-test local run against disposable PostgreSQL.

Evidence and the previous Deployment are saved under `artifacts/release-0.2.1/`.
If rollback is required, restore the image from `rollback-deployment.json` using
the normal approved deployment process; retain all database records. No live
failure was deliberately induced during deployment verification.
