# Split Observatory login and Sentinel brand consolidation

**Date:** 24 December 2026  
**Status:** The approved Split Observatory login and Sentinel brand consolidation are deployed on frontend `1.6.0`. Gateway `0.1.2`, backend `0.2.2`, live incident and anomaly retrieval, and the blocked investigation writes remain unchanged. Visual restyling is complete. Integration Phase 3 is prepared and not started.  
**Kubernetes context:** `kubernetes-admin@kubernetes`  
**Active Directory modified:** temporary validation user `brand-admin` only; it was removed after validation. `rkiran` and `gsupre` remain.  
**Frontend flags:** Vite build-time `VITE_SERVICE_MODE=live` and `VITE_LIVE_API_ENABLED=true`  
**Gateway flags:** runtime ConfigMap `SENTINEL_LIVE_PROXY_ENABLED=true`, `SENTINEL_TELEMETRY_PROXY_ENABLED=false`

## Images

The frontend image was built on `linux-jumpbox01` (`192.168.0.12`) with Docker 29.9.3 for `linux/amd64` from checkpoint `7b15ca5`. Publication used a temporary project-scoped Harbor robot, `robot$sentinel+brand-release-push`, which was revoked after the push. Runtime pulls use `sentinel-ai-sre/sentinel-registry`.

| Image | Digest |
| --- | --- |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.6.0` | `sha256:ae829c63b4f695c28e9d89b12d193ec00a8331a6dacdc36eb46d2e14ece97187` |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.2` | `sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.2` | `sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

A temporary pull-check pod confirmed the frontend digest with `sentinel-registry` and was deleted. Only `sentinel-frontend` was rolled out.

## Visual baseline

The approved login remains the 55/45 Split Observatory layout. The main console now uses the same navy, emerald and teal tokens from `src/styles/globals.css`. The shell shows the official Aurowise lockup and Sentinel mark from `public/brand/`. Primary buttons, active navigation, selected tabs, links and interactive accents follow the brand tokens. Critical, warning, healthy and informational colours stay semantic. Purple remains the AI investigation accent. IBM Plex, compact operational density and existing layouts are unchanged. Operational dashboards do not take the login illustration or decorative gradients.

## Deployment

| Item | Value |
| --- | --- |
| Frontend | `sentinel-frontend` 2/2 Ready, image `1.6.0` above |
| Gateway | `sentinel-auth-gateway` 2/2 Ready, image `0.1.2` above |
| Backend | `sentinel` 1/1 Ready, image `0.2.2` above |
| Live proxy | `SENTINEL_LIVE_PROXY_ENABLED=true` |
| Telemetry proxy | `SENTINEL_TELEMETRY_PROXY_ENABLED=false` |
| Investigation execution | `POST /investigate` and `POST /api/v1/analysis/run` remain blocked |

## Validation

Existing backend records were used. No faults were injected. Temporary user `brand-admin` was created in `sentinel-administrators` for SSO and live reads.

| Check | Result |
| --- | --- |
| Login | Deployed `/login` shows Welcome back, Work email and Sign in with SSO in dark and light themes |
| SSO | `brand-admin` completed Keycloak sign-in and received an Administrator session. The session body contained no token |
| Unauthenticated | `/api/v1/incidents`, `/api/v1/anomalies` and `/api/sentinel/session` returned 401 |
| Incidents | Console and backend lists matched: 2053 incidents, 813 open, 1204 resolved, 36 retired. Identifiers were backend UUIDs. First open incident `f5252b73-fb56-4685-b5cb-fd0eb22f537d` |
| Anomalies | 3 current anomalies, all with evidence, displayed on Command Centre and Copilot anomalies |
| Themes | Dark tokens `--bg #07111c`, `--accent #00c47a`, `--teal #2dd4bf`, `--ai #8b82f0`. Light tokens `--accent #08724f`, `--teal #0f766e`, `--ai #5b52d6`. Severity colours remained distinct |
| Shell | Official Aurowise lockup and Sentinel name were visible after sign-in |
| Writes | Authenticated `POST` investigation and analysis returned 503 `live_api_disabled` |
| Telemetry proxy | Authenticated `/api/telemetry/live` remained 503 `live_api_disabled` |
| Storage | Browser storage contained no bearer token, access token or session cookie value |

Local `npm run build`, `npm run test` (70 tests), gateway authentication tests (14) and `npm run test:e2e` (15 passed, 2 skipped) succeeded. The digest pin test passed.

## Rollback

1. Point `sentinel-frontend` back to Stage 4 image `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.5.2@sha256:1846fc5189c1c23ad80d504b3d0686c55333912e66b397bed3190db2bda4f941`.
2. Leave gateway `0.1.2`, backend `0.2.2`, Keycloak, Active Directory groups, live proxy flags and telemetry proxy flags unchanged.

## Stop

Login and brand consolidation are complete. Do not start another visual restyle. Integration Phase 3 preparation is recorded in `docs/SENTINEL_INTEGRATION_PHASE3.md`. Do not enable investigation execution until that phase is approved.
