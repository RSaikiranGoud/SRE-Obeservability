# Read-only Alertmanager adapter

**Date:** 24 December 2026  
**Status:** Implemented locally. `SENTINEL_ALERTMANAGER_QUERY_ENABLED` remains false on backend and gateway. No live Alertmanager queries were issued from this workstation.

## Design

The backend owns the Alertmanager URL. Browsers call `GET /api/v1/alerts` with no query string. The adapter performs a read-only `GET /api/v2/alerts` for active, silenced and inhibited alerts. Acknowledge, silence creation, routing changes and remediation stay disabled.

| Control | Value |
| --- | --- |
| Maximum alerts | 200 |
| Response budget | `min(max_response_bytes, 2_000_000)` |
| Timeout | `query_timeout` |
| Redirects | refused |
| Sensitive labels | redacted |
| Correlation | namespace plus pod, deployment or instance overlap with open incidents |
| Flags | backend and gateway `alertmanager_query_enabled` default false |

Alertmanager `endsAt` values in year 0001 are treated as unset, so active alerts stay Firing. States are Firing, Resolved, Silenced and Inhibited. Severity maps to Critical, Warning or Info.

If the flag is off, the URL is missing, or Alertmanager is unavailable, the API returns 503. Live Command Centre and the Alerts page show a labelled unavailable state. Demonstration alerts are not mixed into live views.

## Console

- Demo `/alerts` remains simulated, including local acknowledge and silence.
- Live `/alerts` is read-only.
- Live Command Centre firing alerts use the same live payload or the unavailable empty state.

## Validation

- Backend: 240 tests, 4 skipped
- Gateway: 15 tests
- Frontend unit tests: 90
- `npm run build`: succeeded
- `npm run test:e2e`: 19 passed, 6 skipped

Activation requires `SENTINEL_ALERTMANAGER_QUERY_ENABLED=true` on backend and gateway after deployment approval. Do not enable the flag overnight.
