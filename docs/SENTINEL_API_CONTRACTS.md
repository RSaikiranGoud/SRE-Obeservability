# Sentinel API contracts and frontend mapping

**Date:** 23 December 2026  
**Phase:** Integration Phase 1  
**Backend:** FastAPI `0.2.2` in `backend/sentinel/main.py`  
**Frontend adapters:** `src/services/backend/`, `src/services/live/`

This document records the existing backend contracts. It does not add endpoints. Pages remain on demo services until a later approved phase.

## Transport and authentication

| Item | Current behaviour |
| --- | --- |
| Backend auth | HTTP Bearer `SENTINEL_API_TOKEN`, compared with `secrets.compare_digest` |
| Public backend routes | `GET /health`, `GET /ready` |
| Protected backend routes | All `/api/v1/*` routes |
| Missing token configuration | `503 api_auth_not_configured` |
| Invalid credentials | `401 invalid_credentials` |
| Browser credentials | Forbidden. The live client strips `Authorization` and never reads a backend token |
| Frontend same-origin paths | `/api/v1/*` plus `/api/sentinel/health` and `/api/sentinel/ready` |
| Phase 1 gateway | Allowlisted routes return `503 live_api_disabled`. Unknown `/api/` paths, including `/api/v1/query`, remain `404` |
| Existing telemetry | `GET /api/telemetry/live` is unchanged |

A shared backend bearer token must not grant unauthenticated browser access. Demonstration administration users are not a live session.

## Endpoint contracts

### `GET /health`

Response:

```json
{"status": "alive", "version": "0.2.2", "mode": "read_only"}
```

Frontend mapping: `adaptHealth`. Same-origin path after enablement: `/api/sentinel/health`.

### `GET /ready`

Success: `{"status": "ready"}`.  
Failure: `503` with `database_unavailable` or `dependencies_or_scan_not_ready`.

Frontend mapping: `adaptReady`. Same-origin path after enablement: `/api/sentinel/ready`.

### `GET /api/v1/metrics/status`

Auth required. Fields: `last_scan`, `error`, `failures`, `gaps`, `retired_resources`, `interface_inventories`, `unavailable`, `baseline_days_requested`, `resolution_seconds`.

Frontend mapping: `adaptMetricsStatus`. No current page consumes this payload.

### `GET /api/v1/detectors/shadow`

Auth required. Returns the latest default-off shadow-validation report. When shadow mode is disabled, `enabled` is `false` and counters are empty. The report never persists incidents. The gateway allowlist exposes this path to Viewer sessions.

### `GET /api/v1/datasources`

Auth required. Returns the read-only adapter catalogue. Each item includes `id`, `configured`, `health`, `capabilities`, `authentication`, `query_limits`, `evidence` and `error`. Credentials, DSNs and tokens are omitted. `customer_stack_required` is `false`.

### `GET /api/v1/intelligence/fixtures`

Auth required. Returns fixture evaluations for SQL Server, Kafka and Elasticsearch. Findings are read-only and `executed_actions` stays empty. Live collectors are not required.

### `GET /api/v1/investigation/models`

Auth required. Returns the server-owned model catalogue, default provider and model, token and call budgets, timeouts, evidence limits, cost controls, fallback behaviour and provider health. `cursor_subscription_required` is `false`. Grok remains experimental and unavailable unless the lab flag is enabled.

### `GET /api/v1/anomalies?limit=&offset=`

Auth required. Envelope: `{ "items": Anomaly[], "total": number }`.

Anomaly fields: `category`, `severity` (`critical|warning`), `resource` (string map), `summary`, `evidence`, `confidence`, `uncertainty`, `fingerprint`.

This is the current in-memory detector output. It is lost on process restart.

Frontend mapping: `adaptAnomalyList`. Demo Copilot anomalies use a different fixture shape (`id`, `metric`, `resource`, `deviation`, `time`) and stay on mock data in this phase.

### `GET /api/v1/incidents?limit=&offset=&status=`

Auth required. `status` is `open|resolved|retired`. Envelope: `{ "items": Incident[] }`.

Incident identity is a UUID. Lifecycle states are exactly `open`, `resolved` and `retired`. Demo incidents use `INC-*` identifiers and UI statuses such as investigating; those values are rejected by the adapter.

List payloads include: `id`, `fingerprint`, `status`, `first_detected`, `last_detected`, `last_observed`, `resolved_at`, `clean_scans`, `occurrences`, `anomaly`, and, when investigated, `diagnosis`, `last_investigated`, `investigation_revision`. Retired records may also include `retired_at`, `classification`, `diagnosis_status` and `retirement`.

Frontend mapping: `adaptIncidentList`. Do not rewrite UUIDs or lifecycle states into demo incident IDs.

### `GET /api/v1/incidents/{id}`

Auth required. Same payload as the list item, plus `history`: the latest 100 audit events `{ at, event, data }`. Unknown IDs return `404 incident_not_found`.

Frontend mapping: `adaptIncident`. Preserve `history` as backend provenance.

### `GET /api/v1/incidents/{id}/investigation`

Auth required. If no revision exists: `{ incident_id, status: "not_investigated", legacy_diagnosis, revisions: [] }`.

Otherwise: `incident_id`, `id`, `revision`, `created_at`, `status`, `supersedes`, `rca`, `diagnosis`, `evidence`, `model_source`, `observed_at`, `revisions`.

`status` is the RCA `diagnosis_status` (`confirmed|probable|insufficient_evidence`) or `superseded` on older revisions.

Frontend mapping: `adaptInvestigation`. Keep `incident_id`, revision IDs, evidence snapshot and RCA `supporting_evidence[].reference`.

### `POST /api/v1/incidents/{id}/investigate`

Auth required. No request body. Read-only reinvestigation of an open incident. Success returns the investigation payload. Errors: `404 incident_not_found`, `409 already_running|incident_not_open`, `429 investigation_rate_limited`, `503 investigation_failed|investigation_timeout`.

Frontend mapping: `adaptInvestigation`. Recommendations remain advisory. `executed_actions` must stay empty.

### `POST /api/v1/analysis/run`

Auth required. No request body, PromQL, commands or endpoint overrides. Success: `{ status: completed|degraded, detected, retired_resources, failures, unavailable, at }`. Concurrent scan: `409 analysis_already_running`. Failure: `503 analysis_failed`.

Frontend mapping: `adaptAnalysisRun`.

## Diagnosis and RCA provenance

Diagnosis objects currently include `source`, `status`, `executed_actions` and may include `impact`, `hypotheses`, `alternatives`, `investigation_steps`, `remediation_recommendations`, `uncertainty`, `rca`, `context_version`, `evidence_requests`, `investigation_passes`, `root_cause`, `evidence_version`, `facts_hash`, `recommendation_policy` and `investigation_group`.

RCA reports use `schema_version` `0.2.0` and include `supporting_evidence` references, `diagnosis_status`, `confirmed`, `missing_evidence` and empty `executed_actions`.

Adapters reject unknown fields, demo incident IDs, rewritten lifecycle states and any non-empty `executed_actions`.

## Mapping rules for later phases

| UI surface | Current source | Backend source | Phase 1 status |
| --- | --- | --- | --- |
| Overview, alerts, incidents, Copilot | `src/services/mock` | incidents, anomalies, investigation | Documented only. Pages stay on demo data |
| Demo explorer and dashboards | mock telemetry | none | Unchanged |
| Live Prometheus explorer | `/api/telemetry/live` | none | Unchanged |
| Live backend client | unused by pages | allowlisted `/api/v1` and `/api/sentinel/*` | Implemented, disabled |

When a later phase maps incidents into the current `Incident` UI type, keep the backend UUID as the durable identifier, display `open|resolved|retired` without inventing acknowledge/owner fields the backend does not store, and show RCA evidence references as verified provenance.

## Failure handling

Live requests fail closed:

- live API disabled
- unauthenticated or unauthorised session
- demonstration administration identity
- path not allowlisted
- HTTP error, invalid JSON or contract mismatch

None of these paths load `src/services/mock` as a substitute.
