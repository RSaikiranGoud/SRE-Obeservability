# Aurowise Sentinel — Phase 1

**v0.2.0 is deployed and Ready in the private lab**, with context-aware investigation, structured RCA and persisted revision history. The deployed API confirms the demo's intentional `exit 1` cause; all 18 retired Calico incidents and prior audit history were preserved. Logs remain disabled. See [v0.2.0 live evidence, tests and rollback](docs/RELEASE_0_2_0.md).

Standalone FastAPI SRE service for the private Aurowise lab. Infrastructure access is read-only. Sentinel writes its own incident database and returns investigation/remediation recommendations as text. It has no command executor or workload mutation API.

Implemented: incremental historical collection, configurable robust detectors, optional Kubernetes event/log aggregates, bounded LiteLLM investigation, PostgreSQL incident/audit persistence, authenticated API, scheduler, discovery CLI, Docker and Kubernetes manifests. Deployed to the private lab on 18 November 2026, using a dedicated database inside the existing CNPG cluster. See [current release evidence](docs/RELEASE_0_2_0.md) and [initial setup/access](docs/RELEASE_0_1_0.md).

## Run locally

Python 3.11+ is required. From this directory:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e .
```

Configure variables documented in [.env.example](.env.example). The file is a template; it is not loaded automatically. Set `SENTINEL_PROMETHEUS_URL` to a verified Prometheus/Thanos query endpoint, `SENTINEL_DATABASE_URL` to a dedicated Sentinel PostgreSQL database, and `SENTINEL_API_TOKEN` to a dedicated random bearer token through your secret manager. Never reuse Fathom credentials. Model configuration is optional; detection continues with deterministic playbooks when it is absent or fails.

For local development only, `SENTINEL_DATABASE_URL=sqlite:///sentinel.db` is supported. Production uses PostgreSQL, not SQLite. Start a single worker:

```powershell
.\.venv\Scripts\python.exe -m uvicorn sentinel.main:app --host 127.0.0.1 --port 8000 --workers 1
```

Readiness remains 503 until storage, authentication configuration and the first usable collection succeed. Liveness does not depend on the LLM or Prometheus. Use TLS termination for any non-loopback client access. API incident evidence and advisory commands are sensitive authenticated content; a future UI must escape them as plain text.

## Discover before configuring the lab

```powershell
python -m sentinel.discover
python -m sentinel.history --category cpu --window 1h
python -m sentinel.history --category memory --window 24h
python -m sentinel.history --category cpu --window 7d
python -m sentinel.history --category disk --window 30d
```

Discovery uses only GETs. It reports sanitized build data, retention flags, target counts, available metric families, historical `up` boundary probes, optional Kubernetes service candidates, and optional Alertmanager readiness. Service candidates are unverified until their query API is tested. Thanos should be supplied as the compatible query endpoint; its retention flags may be unavailable. No endpoints or retention have been assumed or contacted in this implementation session.

History queries check the chosen metric at the requested boundary before fetching that window. Availability does not prove uninterrupted retention. Exporter installation dates, gaps and label churn affect the observed history independently of backend retention. The scan uses seven days when returned; baseline evidence reports its actual sample extent. It never claims seven complete days merely because seven were requested.

## API

| Method | Path | Access |
|---|---|---|
| GET | `/health` | Public liveness |
| GET | `/ready` | Public dependency readiness |
| GET | `/api/v1/metrics/status` | Bearer token |
| GET | `/api/v1/anomalies` | Bearer token; limit/offset |
| GET | `/api/v1/incidents` | Bearer token; limit/offset/status (`open`, `resolved`, `retired`) |
| GET | `/api/v1/incidents/{id}` | Bearer token; latest 100 audit entries |
| GET | `/api/v1/incidents/{id}/investigation` | Bearer token; current RCA/evidence and revision metadata |
| POST | `/api/v1/incidents/{id}/investigate` | Bearer token; open incidents, read-only investigation, 60s cooldown |
| POST | `/api/v1/analysis/run` | Bearer token; concurrent scan returns 409 |

The POST performs observation, analysis and Sentinel incident writes only. It accepts no arbitrary PromQL, commands, endpoint overrides or infrastructure operations. OpenAPI: `/docs`.

## Configuration and boundaries

Defaults: 300-second scan cadence, seven-day trend baseline, 300-second recent resolution and 1800-second older baseline resolution, 15-second request timeout, two retries, four concurrent metric HTTP reads. The lab sets a 30-second timeout and a larger bounded cache after measuring cardinality. A successful scan updates overlapping recent samples; the complete baseline is not downloaded every five minutes. Caches are bounded in memory and rebuilt after restart. High-cardinality queries fail explicitly instead of silently truncating evidence; narrow `SENTINEL_METRIC_FILTER` (source label matchers such as `cluster="lab"`) or choose `SENTINEL_CATEGORIES` after discovery. Filters apply to source metrics before aggregation; use labels present on all relevant exporters.

Model budgets default to three calls per scan, 1,200 output tokens per call and a 24,000-byte complete request cap. No automatic model retry. Numeric summaries and fixed event/log signal counts may be shared; arbitrary metric labels, logs, messages, secrets and configuration are excluded. Evidence references are validated, but semantic claims from a model remain unverified advisory hypotheses.

Optional Kubernetes reads use a projected service account token and verified CA. Raw logs are disabled by default. Enabling aggregate log signals requires approved namespace-scoped `pods/log` read access; raw lines are discarded locally. No event message or raw log is stored or sent to LiteLLM.

## Tests

The v0.2.1 [database recovery fix](docs/DATABASE_RECOVERY.md) adds startup
retries and recovery of stale PostgreSQL connections without replaying writes.

```powershell
python -m unittest discover -s tests -v
python -m compileall -q sentinel tests
python -m sentinel.evaluation
```

The default evaluation run is deterministic and writes `artifacts/evaluation/evaluation-results.json` plus `artifacts/evaluation/evaluation-report.md`. Live LiteLLM evaluation stays off unless `SENTINEL_EVAL_LITELLM=1`.

The default suite uses mocked HTTP, synthetic seven-day datasets, in-memory SQLite, and in-process FastAPI requests. An optional test uses `SENTINEL_TEST_POSTGRES_URL`; point it only to a dedicated disposable database (it creates Sentinel tables and writes a test incident). Do not point it at the existing CNPG service without separately provisioning an approved test database/role.

See [validation evidence and limitations](docs/VALIDATION.md), [architecture](docs/ARCHITECTURE.md), [deployment prerequisites and rollback](docs/DEPLOYMENT.md), and the [original Phase 1 brief](docs/PHASE1_SPEC.md).
