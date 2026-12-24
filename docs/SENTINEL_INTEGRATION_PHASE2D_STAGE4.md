# Integration Phase 2D Stage 4 — Controlled live incident and anomaly activation

**Date:** 24 December 2026  
**Status:** Live incident and anomaly retrieval is active on the lab console. Investigation execution, remediation, dashboard/Explorer backend integration and the live telemetry proxy remain disabled. AI investigation Phase 3 was not started.  
**Kubernetes context:** `kubernetes-admin@kubernetes`  
**Active Directory modified:** temporary validation users only; they were removed after validation. Leftover Keycloak imports of `stg4-operator` and `stg4-admin` were removed after LDAP sync. `rkiran` and `gsupre` remain.  
**Frontend flags:** Vite build-time `VITE_SERVICE_MODE` and `VITE_LIVE_API_ENABLED`  
**Gateway flags:** runtime ConfigMap `SENTINEL_LIVE_PROXY_ENABLED=true`, `SENTINEL_TELEMETRY_PROXY_ENABLED=false`

## Images

Images were built on `linux-jumpbox01` (`192.168.0.12`) with Docker 29.9.3 for `linux/amd64`. Publication used a temporary project-scoped Harbor robot, `robot$sentinel+stage4-release-push`, which was revoked after each push. Runtime pulls use `sentinel-ai-sre/sentinel-registry`.

| Image | Digest |
| --- | --- |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.5.2` | `sha256:1846fc5189c1c23ad80d504b3d0686c55333912e66b397bed3190db2bda4f941` |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.2` | `sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.2` | `sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

Frontend `1.5.0` enabled live mode but loaded only the backend default page of 100 incidents. `1.5.1` added paging with `limit=500`. `1.5.2` labels remaining simulated surfaces and keeps live incident pages free of the demonstration `DEMO DATA` badge.

A temporary pull-check pod confirmed the frontend and gateway digests with `sentinel-registry` and was deleted.

## Configuration recorded before activation

Stage 3 left the lab on frontend `1.4.0`, gateway `0.1.1`, `SENTINEL_LIVE_PROXY_ENABLED=false` and `SENTINEL_TELEMETRY_PROXY_ENABLED=false`. Local and test builds still default to demo mode.

Frontend mode flags are **build-time**. `src/services/boundary.ts` reads `import.meta.env.VITE_SERVICE_MODE`, and `src/services/live/access.ts` reads `import.meta.env.VITE_LIVE_API_ENABLED`. Changing a Kubernetes ConfigMap cannot switch the deployed console between demo and live. The lab image was built with `--build-arg VITE_SERVICE_MODE=live --build-arg VITE_LIVE_API_ENABLED=true`. The Dockerfile defaults remain demo and false.

Gateway live proxying is **runtime**. nginx authenticates through the gateway and forwards only the existing authenticated `/api/v1` routes. The gateway ConfigMap enables read-only incident and anomaly retrieval. Non-GET backend proxy calls return 503 `live_api_disabled` even when the live proxy is on.

## Deployment

| Item | Value |
| --- | --- |
| Frontend | `sentinel-frontend` 2/2 Ready, image `1.5.2` above |
| Gateway | `sentinel-auth-gateway` 2/2 Ready, image `0.1.2` above |
| Backend | `sentinel` 1/1 Ready, `/health` and `/ready` 200 |
| Keycloak | StatefulSet `identity/keycloak` 2/2 Ready |
| CNPG | `postgresql/postgresql-cluster` 3/3 healthy, primary `postgresql-cluster-2` |
| Live proxy | `SENTINEL_LIVE_PROXY_ENABLED=true` |
| Telemetry proxy | `SENTINEL_TELEMETRY_PROXY_ENABLED=false` |
| Investigation execution | `POST /investigate` and `POST /api/v1/analysis/run` remain blocked |
| Dashboards and Explorer | remain on demo or the existing Prometheus explorer path |

The console pages backend incidents with `limit=500` and successive offsets so Command Centre and incident lists show the full backend set. Demonstration incident identifiers such as `INC-2041` are rejected in live mode. Failed live requests show an error or unavailable state and do not load simulated incidents.

## Validation

Existing backend records were used. No faults were injected into the live cluster. Temporary users `stg4-viewer`, `stg4-operator`, `stg4-admin` and `stg4-unmap` were created for role checks.

| Check | Result |
| --- | --- |
| Administrator incidents | Authenticated Administrator retrieved real UUID incidents |
| Viewer access | Viewer retrieved the same incident identifiers and was denied writes with 403 |
| Unauthenticated | `/api/v1/incidents` and `/api/v1/anomalies` returned 401 |
| Unmapped user | Keycloak login succeeded and Sentinel returned `/login?error=unauthorised`. No session was issued, so later API calls returned 401 |
| Unsupported writes | Operator and Administrator `POST` investigation or analysis returned 503 `live_api_disabled`. Viewer writes returned 403 |
| Identifier match | Console and backend lists matched: 2053 incidents, 813 open, 1204 resolved, 36 retired. First open incident `f5252b73-fb56-4685-b5cb-fd0eb22f537d` |
| Anomalies | 3 current anomalies, all with evidence, displayed on Command Centre and Copilot anomalies |
| Empty, unavailable, error, stale | Live UI unit tests cover unavailable and no-demo-fallback states. The live cluster currently has open incidents, so the empty list was not observed against production records |
| Persistence | Backend collection continued; CNPG remained healthy |
| Credentials | Session and API bodies contained no bearer token. Browser storage checks found no access token. Gateway logs contained no bearer or client-secret hits |
| Telemetry proxy | Authenticated `/api/telemetry/live` remained 503 `live_api_disabled` |

Playwright live screenshots were captured at `test-results/stage4-overview.png`, `test-results/stage4-incidents.png`, `test-results/stage4-incident-detail.png` and `test-results/stage4-anomalies.png`. Local `npm run build`, `npm run test` (69 tests) and `npm run test:e2e` (14 passed, 2 skipped) succeeded. Gateway and auth preparation tests also passed.

## Rollback

1. Set `SENTINEL_LIVE_PROXY_ENABLED` back to `"false"` in ConfigMap `sentinel-auth-gateway-config` and restart `sentinel-auth-gateway`. Keep `SENTINEL_TELEMETRY_PROXY_ENABLED=false`.
2. Point `sentinel-frontend` back to Stage 3 image `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.4.0@sha256:ef74014f0398ac061a074f612b11e36bb7cdba3e2da0e151c7a22634eba32b63`.
3. Point `sentinel-auth-gateway` back to `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.1@sha256:5b2e626787ae8dc2df8cdf5bb6671bf8b96daaade0da0c07baee91bb44f322ed` if the write-block gateway image must also be withdrawn.
4. Leave Keycloak, Active Directory groups, CNPG, backend `0.2.2` and the existing Prometheus explorer route unchanged.

## Stop

Stage 4 live incident and anomaly activation is complete. The later login and brand deployment is recorded in `docs/SENTINEL_INTEGRATION_PHASE2D_BRAND.md`. Do not start AI investigation implementation, enable the live telemetry proxy, or connect dashboards and Explorer to backend incident data until a later approval.
