# Integration Phase 2 — Live incidents and anomalies

**Date:** 23 December 2026  
**Status:** approved; live activation remains disabled pending Phase 2B authentication  
**Phase 1 checkpoint:** `b93579e`  
**Default `SERVICE_MODE`:** `demo`  
**Default `LIVE_API_ENABLED`:** `false`  
**Deployed:** no  
**Live API activated:** no

This phase connects incident list, incident detail and anomaly views to the existing FastAPI endpoints behind an explicit live mode. Default configuration remains demo. Dashboards, Explorer, Copilot investigation, alerts and `/api/telemetry/live` are unchanged.

## Implementation

- Live loaders: `src/services/incidents/live.ts`
- Mapping that preserves UUIDs, `open|resolved|retired`, timestamps, severity and RCA evidence refs: `src/services/incidents/mapping.ts`
- Gateway session probe: `src/services/live/session.ts` and fail-closed `/api/sentinel/session`
- Incident surfaces: `src/features/incidents/Incidents.tsx` keeps the demo page; live mode renders `LiveIncidents.tsx`
- Anomaly surface: Copilot `?view=anomalies` uses `LiveAnomalies.tsx` in live mode
- Overview in live mode shows the live incident list and does not mix demonstration incidents
- Unsupported live actions are disabled with an explanation: owner changes, acknowledgements, notes, manual resolution and console lifecycle buttons
- Loading, empty, error, unavailable and stale states use the existing design-system primitives

Live requests use mocked HTTP in tests. Pages never fall back to `src/services/mock` when a live request fails. Demonstration `INC-*` identifiers are rejected by the live incident loader.

## Authenticated user boundary

The backend service token authenticates the gateway to FastAPI. It does not authenticate browser users.

Required sequence before live activation:

1. A real user session exists at the gateway.
2. `GET /api/sentinel/session` returns `{ authenticated, authorised, role }` and never returns a token.
3. nginx `auth_request` succeeds for an authorised role before any backend `Authorization` header is added.
4. `SENTINEL_API_TOKEN` is injected only from a server-side secret.
5. Demonstration administration users remain insufficient.

Until that boundary exists, `/api/sentinel/session` and `/api/v1/*` stay `503 live_api_disabled`.

## Deployment configuration

Do not apply this configuration until live activation is approved.

| Item | Current source state | Activation requirement |
| --- | --- | --- |
| Frontend mode flags | `SERVICE_MODE="demo"`, `LIVE_API_ENABLED=false` | Both must be changed in an approved enablement commit |
| nginx ConfigMap | Allowlisted backend routes return `503` | Replace fail-closed locations with the prepared authenticated proxy |
| Prepared proxy | `k8s/nginx-backend-proxy.prepared.conf` | Mount only after `auth_request` and secret injection exist |
| Session route | `503 live_api_disabled` | Gateway session handler, no backend token in the response |
| NetworkPolicy | Active policy still allows only `sentinel-client: "true"` | Apply `k8s/networkpolicy-frontend-backend.prepared.yaml` after approval |
| Image digest | Unchanged | Rebuild and pin only in an authorised deployment |
| Backend | Existing FastAPI `0.2.1` | No detector, store or API changes |

Prepared files remain unmounted. This phase did not run `kubectl`, change cluster state or inject credentials.

## Security prerequisites

- Browser bundles and storage contain no `SENTINEL_API_TOKEN`
- Live client strips `Authorization`
- Shared backend token must not grant unauthenticated browser access
- CORS stays closed
- Unknown `/api/` paths, including `/api/v1/query`, remain `404`
- `/api/telemetry/live` stays on the six-query Prometheus allowlist
- Live mode must not display demonstration incidents or anomalies

## Live validation procedure

Run only after explicit authorisation to enable live access in a non-production validation window:

1. Confirm the user session endpoint rejects anonymous browsers with `401` and unauthorised roles with `403`.
2. Confirm an authorised session can read `/api/v1/incidents`, `/api/v1/incidents/{uuid}` and `/api/v1/anomalies`.
3. Confirm incident IDs are UUIDs and statuses are `open`, `resolved` or `retired`.
4. Confirm RCA evidence references match backend `supporting_evidence[].reference`.
5. Confirm owner, note, acknowledge and manual resolve controls stay disabled.
6. Stop the backend or revoke the session and confirm the UI shows an error or unavailable state, not demonstration incidents.
7. Confirm `/api/telemetry/live` still serves the six allowlisted Prometheus queries.
8. Confirm dashboards, Explorer and Copilot investigation remain on their current paths.

Local automated checks for this phase used mocked HTTP and did not call a live cluster.

## Rollback plan

1. Set `SERVICE_MODE` back to `demo` and `LIVE_API_ENABLED` back to `false`.
2. Restore the fail-closed nginx locations that return `503 live_api_disabled`.
3. Leave the prepared proxy and NetworkPolicy amendment unapplied, or revert the NetworkPolicy to `backend/deploy/networkpolicy.yaml` if it was applied later.
4. Redeploy the previous frontend image digest only if an authorised deployment had occurred.
5. Confirm `/incidents` again shows demonstration `INC-*` records and Copilot anomalies again show the demonstration table.

Rollback does not modify the backend detector, incident store or Prometheus proxy.

## Validation

Recorded after the Phase 2 implementation run on 23 December 2026. Default flags remained `SERVICE_MODE="demo"` and `LIVE_API_ENABLED=false`. No cluster commands, credential injection or live API activation were performed.

| Suite | Result |
| --- | --- |
| `npm run build` | Passed |
| `npm run test` | 20 files, 65 tests passed |
| `npm run test:e2e` | 10 passed, 1 skipped (`live-prometheus`, requires authorised cluster endpoint) |
| `python -m unittest discover -s tests -q` from `backend/` | 165 tests, OK, 2 skipped |

Local browser checks on `http://127.0.0.1:5173` confirmed the default demo surfaces still show demonstration incidents and anomalies: `/incidents`, `/incidents/INC-2041`, `/incidents?view=history`, `/copilot?view=anomalies`, `/overview`, `/explore` and `/dashboards`. Live-mode unavailable states are covered by unit tests with mocked HTTP.

## Stop

Do not activate live API access, apply NetworkPolicy, inject credentials or deploy until this phase is approved.
