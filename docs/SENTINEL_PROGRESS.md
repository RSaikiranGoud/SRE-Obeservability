# Aurowise Sentinel — programme progress

**Date:** 26 December 2026  
**Status:** Lab console is live on backend `0.2.13`, frontend `1.8.9` and gateway `0.1.5`. Detector persistence is enabled. Historical reconciliation was applied once under approval and remains disabled for ongoing scans. Kafka is activated. Grok remains disabled.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`

This document is a single history of work completed on Sentinel from the original console and backend through the current evaluation phase. Detailed evidence stays in the phase documents linked below.

## What Sentinel is

Aurowise Sentinel is a read-only SRE and AIOps platform:

- A React console at the repository root
- The existing FastAPI service in `backend/`
- An OIDC authentication gateway in `gateway/`
- Deterministic detection, bounded evidence collection, optional LiteLLM investigation, and revisioned RCA storage

The product does not execute remediation. Model recommendations stay advisory. `executed_actions` stays empty. Human approval is required before any future executor.

## Starting point

Two systems already existed before the later UI and integration programme:

| System | Starting state |
| --- | --- |
| Frontend | Compact Grafana-class operations console with dashboards, Explorer, alerts, incidents, Copilot and administration. Demo telemetry and simulated intelligence lived in `src/services/mock`. |
| Backend | FastAPI SRE agent with Prometheus collection, detectors, Kubernetes reads, optional LiteLLM investigation, PostgreSQL persistence and authenticated `/api/v1` APIs. Lab releases progressed through `0.1.0`, `0.1.1` and `0.2.0`. |

The frontend and backend were not yet one authenticated product. Live incident pages, SSO and stored RCA in the console came later.

Backend release notes: [backend/docs/RELEASE_0_1_0.md](../backend/docs/RELEASE_0_1_0.md), [backend/docs/RELEASE_0_2_0.md](../backend/docs/RELEASE_0_2_0.md), [backend/docs/DATABASE_RECOVERY.md](../backend/docs/DATABASE_RECOVERY.md).

## UI programme

The five-phase UI programme is complete. It kept existing routes, service contracts and demo persistence. It did not add a production backend or frontend model calls.

| Phase | Scope | Checkpoint |
| --- | --- | --- |
| Baseline | Compact operations console | `9fa54e0` |
| 1 | Foundations, tokens and shared primitives | `3e8bac5` |
| 2 | Command centre | `85e54e6` |
| 3 | Alerts and incident response | `758c1c5` |
| 4 | Explorer, Copilot, dashboards and Studio | `d122220` |
| 5 | Catalogue and administration | `1027597` |

Final UI consolidation on 23 December 2026: build passed, 38 unit tests passed, 10 Playwright tests passed, 1 skipped. Live Prometheus browser validation remains outstanding.

Records: [SENTINEL_UI_PROGRAMME.md](SENTINEL_UI_PROGRAMME.md), [SENTINEL_UI_RELEASE.md](SENTINEL_UI_RELEASE.md), [SENTINEL_UI_DESIGN_SYSTEM.md](SENTINEL_UI_DESIGN_SYSTEM.md).

## Integration programme

Integration connected the existing console to the existing backend without creating a second detector, incident store or LiteLLM client.

### Phase 1 — Foundations and secure API connectivity

Typed adapters, a fail-closed demo/live boundary, allowlisted nginx routes and NetworkPolicy amendments. Live API access stayed disabled. Pages were not switched to live data.

Record: [SENTINEL_INTEGRATION_PHASE1.md](SENTINEL_INTEGRATION_PHASE1.md). Checkpoint `b93579e`.

### Phase 2 — Live incidents and anomalies

Incident list, incident detail and anomaly views were prepared to read existing FastAPI endpoints in explicit live mode. Default configuration remained demo. Failed live requests do not fall back to simulated payloads. Demonstration `INC-*` identifiers are rejected by the live loader.

Record: [SENTINEL_INTEGRATION_PHASE2.md](SENTINEL_INTEGRATION_PHASE2.md). Checkpoint `cefe6c3`.

### Phase 2B — Authentication gateway

An OIDC gateway was designed and implemented. Browser sessions use `HttpOnly` cookies. Tokens are not stored in browser storage. The backend bearer token stays server-side. Live proxy flags defaulted to off.

Records: [SENTINEL_INTEGRATION_PHASE2B.md](SENTINEL_INTEGRATION_PHASE2B.md), [SENTINEL_INTEGRATION_PHASE2B_IMPLEMENTATION.md](SENTINEL_INTEGRATION_PHASE2B_IMPLEMENTATION.md). Checkpoint `86094d0`.

### Phase 2C — Lab discovery, login and readiness

Read-only home-lab discovery. Login and SSO were implemented and tested locally. Manifests were not applied in this phase.

Record: [SENTINEL_INTEGRATION_PHASE2C.md](SENTINEL_INTEGRATION_PHASE2C.md).

### Phase 2D — Controlled lab deployment

Deployment proceeded in gated stages:

| Stage | Result |
| --- | --- |
| Stage 1 | Backend `0.2.2` deployed and validated |
| Stage 2 | Keycloak 26.8.4 deployed |
| Stage 2E | Keycloak realm `aurowise` federated to Active Directory over LDAPS |
| Stage 3 | Authentication gateway and frontend `1.4.0` deployed; SSO validated; live API still disabled |
| Stage 4 | Live incident and anomaly retrieval activated on frontend `1.5.2` |
| Brand | Split Observatory login and Sentinel brand consolidation deployed on frontend `1.6.0` |

Records: [SENTINEL_INTEGRATION_PHASE2D.md](SENTINEL_INTEGRATION_PHASE2D.md), [SENTINEL_INTEGRATION_PHASE2D_STAGE2.md](SENTINEL_INTEGRATION_PHASE2D_STAGE2.md), [SENTINEL_INTEGRATION_PHASE2D_STAGE2E.md](SENTINEL_INTEGRATION_PHASE2D_STAGE2E.md), [SENTINEL_INTEGRATION_PHASE2D_STAGE3.md](SENTINEL_INTEGRATION_PHASE2D_STAGE3.md), [SENTINEL_INTEGRATION_PHASE2D_STAGE4.md](SENTINEL_INTEGRATION_PHASE2D_STAGE4.md), [SENTINEL_INTEGRATION_PHASE2D_BRAND.md](SENTINEL_INTEGRATION_PHASE2D_BRAND.md).

## Phase 3 — Investigation and RCA

Phase 3 reuses the existing Investigator, LiteLLM path, evidence collectors and RCA store. HolmesGPT, Aurora Lab and K8sGPT remain reference patterns only.

Assessment: [SENTINEL_INTEGRATION_PHASE3.md](SENTINEL_INTEGRATION_PHASE3.md).

### Phase 3A — Stored RCA

Stored RCA is deployed on frontend `1.7.0` and validated against existing lab incidents. Authenticated users can read stored investigation results. Gateway `0.1.2`, backend `0.2.2`, Keycloak and PostgreSQL were unchanged.

| Image | Digest |
| --- | --- |
| Frontend `1.7.0` | `sha256:34ee645d6883b506866a2d19aac65b9a355597a5ac8999ab630a44d916212dcf` |
| Rollback frontend `1.6.0` | `sha256:ae829c63b4f695c28e9d89b12d193ec00a8331a6dacdc36eb46d2e14ece97187` |
| Gateway `0.1.2` | `sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| Backend `0.2.2` | `sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

`POST /api/v1/incidents/{uuid}/investigate` and `POST /api/v1/analysis/run` remain blocked with 503 `live_api_disabled`.

Record: [SENTINEL_INTEGRATION_PHASE3A.md](SENTINEL_INTEGRATION_PHASE3A.md).

### Phase 3B — Evaluation framework

Phase 3B measures the existing RCA engine with synthetic fixtures. Ground truth stays outside investigator input. Default runs are deterministic.

| Sub-phase | Result |
| --- | --- |
| 3B | Evaluation framework implemented. Original measured baseline preserved. |
| 3B.1 | Storage scenario investigation, LiteLLM budget review and a five-scenario live pilot. |
| 3B.2 | Expanded 42-call Flash-Lite evaluation, quality and routing changes. Checkpoint `fa6ce53`. After-corrected run: 42/42 safety pass, fallback 4, consistency 6/13, `probable` 27, estimated cost `$0.0620416`. |
| 3B.3 | Evidence grounding implemented locally. Offline regrade of stored 3B.2 answers: `probable` 27 → 8, `insufficient_evidence` 15 → 34, unsupported fallback 14. Deterministic evaluation after grounding: 24/24. |
| 3B.4 | Grok 4.7 evaluation completed locally. Original 42-call result: 41/42 pass, fallback 21, consistency 12/13, `probable` 8, `insufficient_evidence` 34. The single miss was a forbidden-phrase false positive on an explicit denial. Original artifacts are preserved. |
| 3B.5 | Assertion-aware grading implemented. Stored Grok and Flash-Lite answers regraded under identical current rules. Both regrades: final RCA 41/42, deterministic 42/42, model improvement over deterministic 0, consistency 12/13. Grounding was not weakened. Additional Grok charges remain unverified. Phase 3B is closed at `18b6480`. |
| 3C | Investigate/Reinvestigate workflow checkpointed at `52de0de`. Release preparation reviewed provider flags, RBAC, grounding and rollback. Live investigation activation stays disabled. Live Command Centre layout restored at `85b7d5b` for visual review. |
| Overnight 1–9 | Command Centre restore `85b7d5b`, Phase 3C release prep `84daafc`, telemetry catalogue `b492030`, Alertmanager adapter `f37b3a6`, Kubernetes inventory `87c38c2`, Loki adapter `6a0eba3`, evaluation preparation `bdcd512`, data-source administration `c1706a3`. Morning report records security review and consolidated regression. |

Preserved artifacts:

- `backend/artifacts/evaluation/phase3b2-after-corrected/`
- `backend/artifacts/evaluation/phase3b3-offline-regrade/`
- `backend/artifacts/evaluation/phase3b4-original-pilot/`
- `backend/artifacts/evaluation/phase3b4-original-expanded/`
- `backend/artifacts/evaluation/phase3b5-grok-regrade/`
- `backend/artifacts/evaluation/phase3b5-flash-lite-regrade/`

Record: [SENTINEL_INTEGRATION_PHASE3B.md](SENTINEL_INTEGRATION_PHASE3B.md), [SENTINEL_INTEGRATION_PHASE3C.md](SENTINEL_INTEGRATION_PHASE3C.md), [SENTINEL_INTEGRATION_PHASE3C_RELEASE.md](SENTINEL_INTEGRATION_PHASE3C_RELEASE.md), [SENTINEL_COMMAND_CENTRE_RESTORE.md](SENTINEL_COMMAND_CENTRE_RESTORE.md), [SENTINEL_TELEMETRY_CATALOGUE.md](SENTINEL_TELEMETRY_CATALOGUE.md), [SENTINEL_ALERTMANAGER_ADAPTER.md](SENTINEL_ALERTMANAGER_ADAPTER.md), [SENTINEL_KUBERNETES_INVENTORY.md](SENTINEL_KUBERNETES_INVENTORY.md), [SENTINEL_LOKI_ADAPTER.md](SENTINEL_LOKI_ADAPTER.md), [SENTINEL_REALWORLD_EVALUATION.md](SENTINEL_REALWORLD_EVALUATION.md), [SENTINEL_FAULT_NAMESPACE_DESIGN.md](SENTINEL_FAULT_NAMESPACE_DESIGN.md), [SENTINEL_DATASOURCE_ADMINISTRATION.md](SENTINEL_DATASOURCE_ADMINISTRATION.md), [SENTINEL_OVERNIGHT_ENGINEERING_REPORT.md](SENTINEL_OVERNIGHT_ENGINEERING_REPORT.md).

## Current lab behaviour

| Surface | Current behaviour |
| --- | --- |
| Login | Split Observatory login and provider-independent SSO |
| Incidents, anomalies, Command Centre, stored RCA | Live backend reads after authentication |
| Dashboards, Explorer investigation, alerts | Lab Prometheus catalogue, Alertmanager and related live reads are active. Demonstration fixtures stay unused in live mode. |
| Live Prometheus explorer | Six fixed read-only aggregate queries. Authenticated lab Explorer validation is recorded in the MVP acceptance report. |
| Investigation and analysis writes | Stage F manual investigations on; analysis POST blocked; Grok off |
| Remediation | Advisory only; nothing is executed |
| Production model path | Backend LiteLLM, currently `gemini/gemini-3.5-flash-lite` |

Default local configuration remains `SERVICE_MODE=demo` and `LIVE_API_ENABLED=false`. The lab image is built with live incident mode enabled.

## Safety rules that stayed in force

- Infrastructure access is read-only.
- No silent fallback from a failed live request to simulated data.
- No API tokens, database URLs, kubeconfigs or model keys in browser storage or frontend bundles.
- Confirmed deterministic findings skip the model and cannot be overridden.
- Model confidence cannot confirm a root cause.
- Telemetry-gap RCA stays `insufficient_evidence`.
- External model calls stay in `backend/` through LiteLLM, except the approved local evaluation-only SDK adapter.
- Deployments happen only when explicitly requested.

## Not started

- Stage G Grok 4.7 lab investigations
- Isolated fault-testing namespace creation
- Continuous live Grok 4.7 investigations
- Production model routing
- Production Investigator or LiteLLM model change
- Autonomous remediation
- Ongoing automatic historical incident reconciliation
- Lab SQL Server, Elasticsearch/OpenSearch, PostgreSQL monitor and tracing activation

Stage F comparison is in [SENTINEL_STAGE_F_INVESTIGATION_REPORT.md](SENTINEL_STAGE_F_INVESTIGATION_REPORT.md). Stage G prerequisites and the current live incident snapshot are in [SENTINEL_STAGE_G_PREPARATION.md](SENTINEL_STAGE_G_PREPARATION.md). Fault-lab design is in [SENTINEL_FAULT_LAB_EVALUATION.md](SENTINEL_FAULT_LAB_EVALUATION.md). The original live evaluation remains [SENTINEL_REAL_WORLD_EVALUATION_REPORT.md](SENTINEL_REAL_WORLD_EVALUATION_REPORT.md). Hardening is recorded in [SENTINEL_DETECTION_HARDENING_REPORT.md](SENTINEL_DETECTION_HARDENING_REPORT.md). The rolled-back lab deploy is recorded in [SENTINEL_FAULT_LAB_V2_REPORT.md](SENTINEL_FAULT_LAB_V2_REPORT.md). The cadence correction is in [SENTINEL_DETECTOR_CADENCE_REGRESSION.md](SENTINEL_DETECTOR_CADENCE_REGRESSION.md). The read-only leftover preview is in [SENTINEL_330_RECONCILIATION_PREVIEW.md](SENTINEL_330_RECONCILIATION_PREVIEW.md). The current 975-incident preview is in [SENTINEL_975_RECONCILIATION_PREVIEW.md](SENTINEL_975_RECONCILIATION_PREVIEW.md). MVP acceptance is in [SENTINEL_MVP_ACCEPTANCE_REPORT.md](SENTINEL_MVP_ACCEPTANCE_REPORT.md). The product programme is in [SENTINEL_PRODUCT_ENGINEERING_ROADMAP.md](SENTINEL_PRODUCT_ENGINEERING_ROADMAP.md) and [SENTINEL_PRODUCT_IMPLEMENTATION_REPORT.md](SENTINEL_PRODUCT_IMPLEMENTATION_REPORT.md).

## Document map

| Topic | Document |
| --- | --- |
| Feature overview and deployment | [README.md](../README.md) |
| Cursor setup and source map | [README.cursor.md](../README.cursor.md) |
| Engineering guidance | [AGENTS.md](../AGENTS.md) |
| API contracts | [SENTINEL_API_CONTRACTS.md](SENTINEL_API_CONTRACTS.md) |
| Engineering standards | [SENTINEL_ENGINEERING_STANDARDS.md](SENTINEL_ENGINEERING_STANDARDS.md) |
| Backend architecture | [backend/docs/ARCHITECTURE.md](../backend/docs/ARCHITECTURE.md) |
