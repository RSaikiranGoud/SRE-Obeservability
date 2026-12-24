# Bounded Prometheus and Thanos catalogue

**Date:** 24 December 2026  
**Status:** Implemented locally. `SENTINEL_TELEMETRY_QUERY_ENABLED` remains false. The existing six-query `/api/telemetry/live` path is unchanged. No live monitoring queries were issued from this workstation.

## Design

The backend owns a named query catalogue in `backend/sentinel/telemetry_query.py`. Browsers send a catalogue id, source, mode and time bounds. They cannot supply PromQL, upstream URLs or credentials.

| Control | Value |
| --- | --- |
| Sources | `prometheus`, `thanos` from server settings |
| Modes | `instant`, `range` |
| Steps | `30`, `60`, `300`, `900` |
| Maximum range | 30 days |
| Maximum points | 2000 |
| Environment | Must match `SENTINEL_CLUSTER` |
| Flags | Backend and gateway `telemetry_query_enabled` default false |

Missing sources, disabled flags, empty results and query failures stay labelled. Live mode does not fall back to mock telemetry.

`liveStep()` now returns only allowlisted steps. The previous 15-second and 1800-second values were rejected by nginx and the gateway.

## Console

- Demo Explorer remains simulated.
- Live `/explore` uses the catalogue.
- `/explore?view=live` keeps the existing six-query Live Prometheus view.
- Kubernetes Operations panels titled Node CPU utilization, Node memory utilization and Pod restart rate use the catalogue in live mode.
- Unmapped live dashboard panels show no mock series.

## Validation

- Backend: 234 tests, 4 skipped
- Gateway: 15 tests
- Frontend unit tests: 88
- `npm run build`: succeeded
- `npm run test:e2e`: 19 passed, 6 skipped

Activation requires `SENTINEL_TELEMETRY_QUERY_ENABLED=true` on backend and gateway after deployment approval. Do not enable the flag overnight.
