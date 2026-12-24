# Integration Phase 3A — Stored RCA deployment

**Date:** 24 December 2026  
**Status:** Phase 3A stored RCA is deployed on frontend `1.7.0` and validated against existing lab incidents. Gateway `0.1.2`, backend `0.2.2`, Keycloak and PostgreSQL were unchanged. Investigation and analysis POST endpoints remain blocked. Phase 3B local evaluation is documented in `docs/SENTINEL_INTEGRATION_PHASE3B.md`.  
**Kubernetes context:** `kubernetes-admin@kubernetes`  
**Active Directory modified:** temporary validation users `p3a-viewer`, `p3a-operator` and `p3a-admin`; they were removed after validation. `rkiran` and `gsupre` remain.  
**Frontend flags:** Vite build-time `VITE_SERVICE_MODE=live` and `VITE_LIVE_API_ENABLED=true`  
**Gateway flags:** runtime ConfigMap `SENTINEL_LIVE_PROXY_ENABLED=true`, `SENTINEL_TELEMETRY_PROXY_ENABLED=false`

## Images

The frontend image was built on `linux-jumpbox01` (`192.168.0.12`) with Docker 29.9.3 for `linux/amd64` from checkpoint `ec93ab4`. Publication used a temporary project-scoped Harbor robot, `robot$sentinel+phase3a-release-push`, which was revoked after the push. Runtime pulls use `sentinel-ai-sre/sentinel-registry`.

| Image | Digest |
| --- | --- |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.7.0` | `sha256:34ee645d6883b506866a2d19aac65b9a355597a5ac8999ab630a44d916212dcf` |
| Rollback `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.6.0` | `sha256:ae829c63b4f695c28e9d89b12d193ec00a8331a6dacdc36eb46d2e14ece97187` |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.2` | `sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.2` | `sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

A temporary pull-check pod confirmed the frontend digest with `sentinel-registry` and was deleted. Only `sentinel-frontend` was rolled out.

## Deployment

| Item | Value |
| --- | --- |
| Frontend | `sentinel-frontend` 2/2 Ready, image `1.7.0` above |
| Gateway | `sentinel-auth-gateway` 2/2 Ready, image `0.1.2` above |
| Backend | `sentinel` 1/1 Ready, image `0.2.2` above |
| Live proxy | `SENTINEL_LIVE_PROXY_ENABLED=true` |
| Telemetry proxy | `SENTINEL_TELEMETRY_PROXY_ENABLED=false` |
| Investigation execution | `POST /investigate` and `POST /api/v1/analysis/run` remain blocked |

## Validation

Existing backend records were used. No faults were injected. The lab store contained 2054 incidents: 2 confirmed, 1 probable, 2032 insufficient evidence and 19 not investigated.

| Check | Result |
| --- | --- |
| Confirmed deterministic RCA | Incident `064d858d-7292-42e6-afe4-75d9e31d0e96`, revision 58, investigated `2026-11-21T18:25:41.473Z`. Incident detail and Copilot both showed Confirmed finding, Deterministic finding, the same root-cause statement, supporting evidence and related infrastructure |
| Probable LLM RCA | Incident `07b81568-6064-40bf-9f32-86481beeb164`, revision 1. Incident detail showed Probable cause and LLM-generated hypothesis with the advisory label |
| Insufficient evidence | Incident `f5252b73-fb56-4685-b5cb-fd0eb22f537d`, revision 7. Incident detail showed Insufficient evidence and Deterministic finding, with revision history |
| LLM advisory record | Incident `3d4bdf56-f5c6-4f32-92c6-d2ccbbefdaf3`, revision 2. Copilot labelled the stored record as an LLM-generated hypothesis |
| Empty state | Incident `acdfbdf2-8ea5-4a6e-affb-4965a454514e` returned `not_investigated`. Incident detail and Copilot showed No stored investigation and did not load simulated hypotheses |
| Simulated fallback | Live pages did not show `INC-2041`, `Memory pressure on worker-03` or `SIMULATED · READ ONLY` |
| SSO roles | Viewer, Operator and Administrator sessions read the confirmed investigation. Session bodies contained no token |
| Unauthenticated | `GET /api/v1/incidents` and `GET /api/v1/incidents/{uuid}/investigation` returned 401 |
| Writes | Administrator and Operator `POST` investigation returned 503 `live_api_disabled`. Administrator `POST` analysis returned 503 `live_api_disabled`. Viewer writes returned 403 |
| Backend health | `/health` alive, `/ready` ready, `last_scan` advanced during validation. Collector scans continued |
| CNPG | `postgresql-cluster` 3/3 Ready, Cluster in healthy state |
| Keycloak | StatefulSet 2/2 Ready |
| Themes | Live incident detail and Copilot screenshots were captured in dark and light themes |
| Storage | Browser storage contained no bearer token, access token or session cookie value |

Local `npm run build`, `npm run test` (79 tests), gateway authentication tests (14) and `npm run test:e2e` (17 passed, 6 skipped) succeeded. Opt-in live RCA coverage is `e2e/live-phase3a.spec.ts` with `SENTINEL_PHASE3A_E2E=1`. The digest pin test passed.

## Rollback

1. Point `sentinel-frontend` back to brand image `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.6.0@sha256:ae829c63b4f695c28e9d89b12d193ec00a8331a6dacdc36eb46d2e14ece97187`.
2. Leave gateway `0.1.2`, backend `0.2.2`, Keycloak, PostgreSQL, Active Directory groups, live proxy flags and telemetry proxy flags unchanged.

## Stop

Phase 3A stored RCA is deployed and validated. Phase 3B local evaluation is documented separately. Do not start Phase 3C or enable on-demand AI investigation until that work is approved.
