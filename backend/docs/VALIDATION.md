# Validation — 18 November 2026

**Deployment update:** The infrastructure-independent report below records the initial implementation. The user subsequently authorized deployment. Current live verification, final container tests, fixes, constraints and evidence locations are in [the release report](RELEASE_0_1_0.md). Sentinel uses the existing CNPG cluster only. The initial “not deployed/not contacted” statements below are historical, not current status.

Status: infrastructure-independent Phase 1 implementation and local verification complete. Integration/deployment qualification remains outstanding. No lab endpoints were contacted, no image was pushed, and no live resources or secrets were changed. Fathom source/configuration was not changed.

## Environment and commands actually executed

Windows, Python 3.13.9. Existing interpreter `C:\Users\gdivy\.venvs\fathom-stage10d\Scripts\python.exe` supplied installed FastAPI 0.115.12, httpx 0.28.1, psycopg 3.3.9 and Pydantic 2.14.3. It was used only to run the standalone project's code/tests; no dependencies were installed into it. A new project environment can be installed from `pyproject.toml` using the README instructions. Fresh dependency resolution has not been tested or locked.

From `C:\Users\gdivy\aurowise-sentinel`:

```powershell
& 'C:\Users\gdivy\.venvs\fathom-stage10d\Scripts\python.exe' -m unittest discover -s tests -v
& 'C:\Users\gdivy\.venvs\fathom-stage10d\Scripts\python.exe' -m compileall -q sentinel tests
```

The initial implementation run had **62 discovered, 61 passed, one skipped, zero failures/errors**. Compilation passed. The current [test-results.txt](test-results.txt) has **66 discovered, 65 passed, one skipped** after deployment fixes; the Linux-container suite has the same result. The opt-in test remains skipped because `SENTINEL_TEST_POSTGRES_URL` is not configured. Actual PostgreSQL storage was subsequently verified inside the deployed Pod using an isolated schema, as recorded in the release report.

The first run found 50 tests with three failures and four errors: SQLite cursor context management caused storage/API failures, nonfinite initial samples failed to produce a gap, and the disk forecast fixture represented an 83-hour fill time rather than the intended <=72-hour warning. Cursor handling and transaction management were corrected, nonfinite gaps recorded, and the fixture growth rate corrected. Subsequent runs passed; additional tests increased coverage to 62.

## Repeatable evidence

`tests/test_application.py::EngineTests.test_repeatable_seven_day_pipeline` synthesizes seven days at five-minute resolution, runs the real mocked-HTTP collector/detector/store pipeline, verifies CPU-spike and memory-growth incidents with >1,900 baseline points, verifies category-specific diagnosis text, runs again, and verifies incremental fetching and duplicate suppression. Synthetic timestamps are fixture data, not a live incident date.

Coverage includes periodic CPU peaks, short bursts, node/container saturation, throttling with low-activity suppression, memory/cache growth, restart/identity boundaries, exact limit identity matching, OOM risk/history, disk prediction/stability, low-traffic network errors, PG availability/connections, pod errors, stale/sparse samples, missing metrics, dedup/reopen/audit/recovery, model outage/schema/reference/input budget handling, HTTP retries/auth/redirects/partial responses, byte/series/sample/cache/concurrency bounds, metric filtering, historical boundary probes, Kubernetes event/log redaction, API authentication/pagination, scheduler cancellation and overlap exclusion. Counter reset handling is asserted through reset-aware PromQL rate/increase use and zero-reset detector inputs; a real PromQL engine has not executed these queries.

Deployment checks statically inspect read-only RBAC verbs, absence of secret/control access, private Service type, one replica/Recreate and non-root filesystem settings. These are text-based checks, not YAML schema or API-server validation. No YAML parser is installed in the test interpreter. Docker and kubectl executables are present, but no build, server dry-run, deployment or CNI test was run.

## Changed files

All changes are new files under `C:\Users\gdivy\aurowise-sentinel`; no existing application was modified. This new directory has not been initialized as a Git repository or committed.

| Files | Purpose |
|---|---|
| `TASK.md`, `docs/PHASE1_SPEC.md` | Today's task and preserved supplied specification |
| `pyproject.toml`, `.env.example`, `.gitignore`, `.dockerignore` | Packaging, configuration and artifact exclusions |
| `sentinel/config.py`, `models.py` | Validated configuration and evidence contracts |
| `sentinel/prometheus.py`, `discover.py`, `history.py` | HTTP collection, cache, discovery, requested historical windows |
| `sentinel/detectors.py` | Deterministic/statistical anomaly rules |
| `sentinel/kubernetes.py`, `investigation.py` | Read-only context aggregates and bounded advisory diagnosis |
| `sentinel/storage.py`, `engine.py`, `main.py`, `__init__.py` | Persistence, lifecycle, scheduling and FastAPI |
| `Dockerfile`, `deploy/*.yaml` | Container and reviewed-before-use Kubernetes templates |
| `tests/test_*.py` | Unit, boundary and in-process integration tests |
| `README.md`, `docs/ARCHITECTURE.md`, `DEPLOYMENT.md`, `VALIDATION.md`, `test-results.txt` | Setup, architecture, deployment plan and executed evidence |

## Remaining limitations and deployment gates

- Prometheus/Thanos/Alertmanager endpoint discovery and seven-/30-day availability have not run against the lab. Exporter labels/query compatibility and full historical continuity remain unknown. A boundary probe proves only point availability for the sampled metric.
- PostgreSQL SQL/transactions/schema and operational privileges need the optional disposable-database integration test; local tests use SQLite. Database outages produce safe failure/readiness errors, but automatic reconnection after an established connection breaks is not implemented. Restart is currently required. Schema migrations and audit data-retention policy are not implemented.
- LiteLLM/Gemini has been exercised through mocks only. Model prose remains unverified advisory output even when evidence references are valid. Existing open incidents do not automatically re-investigate when the model recovers.
- Kubernetes data and log-pattern correlation are mocked. Raw logs are disabled by default. Generic metrics do not cover every controller or all PostgreSQL latency/replication exporter variants; the initial catalog covers Deployment unavailability, pod failures, PG availability/connections/deadlocks. Adapt after discovery. No production sensitivity/false-positive calibration is claimed.
- Baselines are memory-cached and cold-start after restart; the total cap can reject categories on a large cluster. Lifecycle reconciles all stored incidents, while prior diagnosis lookup is capped at 100,000; large-scale incident retention needs further work. Deleted/scaled-away resources with absent series remain unresolved rather than being falsely marked healthy.
- Detection is heuristic: normal cache growth is suppressed when corresponding cache metrics explain it, periodic CPU peaks are conservatively suppressed, and memory growth alone never confirms a leak. Missing restart/cache identity metrics reduce certainty. Recent gaps or series identity changes can postpone recovery by design.
- One replica/worker is required. There is no distributed lock, multi-tenant authorization, automated remediation, metrics exporter for Sentinel itself, persistent baseline store, or admin UI. Long scans may exceed their requested cadence; work never overlaps.
- Image build/dependency locking/scanning, manifest schema validation, approved Secret/CA provisioning, completed destination egress, Harbor access, live health/readiness checks and rollback qualification remain deployment prerequisites. The DNS-only NetworkPolicy template blocks required egress until reviewed rules are added. Nothing is publicly exposed.

See [deployment plan](DEPLOYMENT.md) for concrete owner prerequisites and the approval boundary. Phase 2 action execution is excluded.
