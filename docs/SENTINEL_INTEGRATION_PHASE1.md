# Integration Phase 1 — Engineering foundations and secure API connectivity

**Date:** 23 December 2026  
**Status:** approved  
**Skill-pack checkpoint:** `13095d7`  
**Deployed:** no  
**Live API enabled:** no  
**Pages connected to live backend data:** no

This phase prepares typed adapters, a fail-closed demo/live boundary, allowlisted nginx routes and NetworkPolicy amendments. It does not deploy, enable live API access, switch pages to live data or add remediation.

## Skill-pack checkpoint

Approved skills remain in `.cursor/skills/`. Discovery currently finds 22 `SKILL.md` files, including `sentinel-ui` and the existing frontend skills. `.agents/skills/` is absent. Canonical lock file: `skills-lock.json`.

## Changes

### Engineering boundaries

- `AGENTS.md` now records the approved frontend/backend split, server-side token rule, UUID and lifecycle preservation, and the ban on silent demo fallback.
- `backend/AGENTS.md` allows later same-origin `/api/v1` reads and keeps simulated frontend incident data separate until a later phase.
- `README.cursor.md` points to the adapter, live client and contract documents.

### Contracts and adapters

- `docs/SENTINEL_API_CONTRACTS.md` records the existing FastAPI endpoints and frontend mapping requirements.
- `src/services/backend/schemas.ts` validates health, readiness, metrics status, anomalies, incidents, investigations and analysis runs with Zod strict objects.
- `src/services/backend/adapters.ts` preserves backend UUIDs, `open|resolved|retired` states, RCA evidence references and empty `executed_actions`.
- Demo incident IDs such as `INC-2041` and UI statuses such as `Investigating` are rejected.

### Demo/live boundary

- `SERVICE_MODE` remains `"demo"`.
- `LIVE_API_ENABLED` remains `false`.
- Pages continue to import mock services. Browser checks confirmed Overview, Incidents, Explorer and Copilot still use demonstration data.
- `src/services/live/client.ts` calls same-origin allowlisted paths, strips `Authorization`, and throws on denial, HTTP failure or contract mismatch. It does not import mock services.

### Gateway and network preparation

- `k8s/deployment.yaml` keeps `/api/telemetry/live` unchanged.
- Allowlisted backend routes currently return `503 live_api_disabled`.
- Unknown `/api/` paths, including `/api/v1/query`, remain `404`.
- `nginx.conf` applies the same fail-closed backend routes for the Docker image. Local Docker still has no live Prometheus proxy.
- `k8s/nginx-backend-proxy.prepared.conf` describes the later authenticated proxy. It is not mounted.
- `k8s/networkpolicy-frontend-backend.prepared.yaml` adds frontend pod ingress to backend port 8000. It is marked `apply: "false"` and was not applied.
- Active `backend/deploy/networkpolicy.yaml` is unchanged.

## Validation

| Check | Result |
| --- | --- |
| `npm run build` | Passed |
| `npm run test` | 18 files, 54 tests passed |
| `npm run test:e2e` | 10 passed, 1 skipped (`SENTINEL_LIVE_E2E` not set) |
| `python -m unittest discover -s tests -q` from `backend/` | 165 tests, OK, 2 skipped |
| Browser: `/overview`, `/incidents`, `/incidents/INC-2041`, `/explore`, `/copilot` | Demo UI unchanged |
| Cluster deploy / NetworkPolicy apply / live API enablement | Not performed |

Backend tests used a local `backend/.venv` created for this validation. PostgreSQL integration tests remain skipped without `SENTINEL_TEST_POSTGRES_URL`.

## Outstanding risks

1. There is still no authenticated and authorised user session. Demonstration administration users cannot authorise live API access. Live enablement must wait for that boundary.
2. The prepared nginx proxy is illustrative. Token injection, `auth_request` and secret mounting are not implemented in the active ConfigMap.
3. Backend NetworkPolicy still admits only `sentinel-client: "true"`. Frontend pods cannot reach port 8000 until the prepared amendment is approved and applied.
4. The frontend image digest in `k8s/deployment.yaml` is unchanged. The ConfigMap edits are source-only until a later authorised deployment.
5. Local Vite does not serve the nginx allowlist. Gateway behaviour is covered by static tests, not by the local browser session.
6. Live Prometheus browser validation remains outstanding.
7. Mapping backend incidents onto the current UI `Incident` type is documented but not implemented. Owner, notes and UI lifecycle actions have no backend equivalent.
8. `/health` and `/ready` are public on the backend. The frontend gateway still fail-closes `/api/sentinel/health` and `/api/sentinel/ready` until enablement.

## Stop

Integration Phase 1 stops here. Do not start Phase 2, enable live API access, connect pages to live data, apply NetworkPolicy or deploy until this phase is approved.
