---
name: sentinel-backend-development
description: Develop and extend the existing Sentinel FastAPI backend. Use when editing backend Python, API routes, collectors, configuration, tests, or the frontend adapter that calls /api/v1.
---

# Sentinel backend development

Work in `backend/`. Follow `backend/AGENTS.md`. Do not create a second API.

## Runtime

- FastAPI + Uvicorn, one worker, version in `backend/sentinel/__init__.py`
- Auth: HTTP Bearer `SENTINEL_API_TOKEN`, compared with `secrets.compare_digest`
- Public: `GET /health`, `GET /ready`
- Authenticated: `/api/v1/metrics/status`, `/anomalies`, `/incidents`, `/incidents/{id}`, `/incidents/{id}/investigation`, `POST .../investigate`, `POST /api/v1/analysis/run`
- POST handlers accept no PromQL, commands, endpoint overrides or infrastructure operations

## Code map

| Concern | Module |
| --- | --- |
| App and auth | `backend/sentinel/main.py` |
| Settings | `backend/sentinel/config.py` |
| Prometheus | `backend/sentinel/prometheus.py` |
| Detectors | `backend/sentinel/detectors.py` |
| Scan engine | `backend/sentinel/engine.py` |
| Kubernetes reads | `backend/sentinel/kubernetes.py`, `resource_discovery.py` |
| Investigation | `backend/sentinel/investigation.py`, `rca.py` |
| Storage | `backend/sentinel/storage.py` |

## Rules

- Keep PromQL server-owned. Reject client query text on backend routes.
- TLS verification stays on. Redirects stay refused.
- One replica / Recreate. No distributed lock exists; do not add workers without approval.
- Validate untrusted input with Pydantic (`.cursor/skills/pydantic/SKILL.md` and its Sentinel overlay).
- Frontend adapter work uses strict TypeScript and existing contracts.
- Tests: relevant backend regression tests from `backend/` with unittest. Collector changes also run `SENTINEL_EXTENDED_REGRESSION=1 python -m unittest tests.test_cache_compaction -q`. Major releases run the full suite. Do not switch the backend suite to pytest unless approved.
- PostgreSQL tests need `SENTINEL_TEST_POSTGRES_URL` and a disposable database.

## Do not

- Add CORS-open browser access to the backend token
- Call live clusters from unit tests
- Execute third-party setup scripts
- Deploy unless the user explicitly authorises it
