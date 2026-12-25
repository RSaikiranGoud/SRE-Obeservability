# Sentinel integration and release validation

**Date:** 25 December 2026  
**Status:** Visual review, code review, read-only lab discovery and release preparation are complete. Nothing was deployed. No activation flag was enabled. No secret values were retrieved.  
**HEAD:** `4e9e971`  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com` still runs frontend `1.7.0`, gateway `0.1.2` and backend `0.2.2`.

## 1. Stage 1 — Visual review

Local servers used for this review:

- Demo: `http://127.0.0.1:5173`
- Live fixtures: `http://127.0.0.1:5174` with `VITE_SERVICE_MODE=live` and Playwright route mocks
- Latest production build: `npm run build` succeeded

Approved Phase 2 design checkpoint: `85e54e6`. The demo Command Centre still uses that layout. The live Command Centre now uses the same three operator questions, compact estate summary, firing alerts, anomalies, stored RCA and advisory actions. It does not embed the incident-management table.

### Screenshots

Demo Command Centre, dark 1440:

![Demo Command Centre dark](screenshots/release-review/demo-command-centre-dark-1440.png)

Live Command Centre with fixtures, dark 1440:

![Live Command Centre dark](screenshots/release-review/live-command-centre-dark-1440.png)

Live Command Centre with fixtures, light 1440:

![Live Command Centre light](screenshots/release-review/live-command-centre-light-1440.png)

| Surface | Demo | Live fixtures |
| --- | --- | --- |
| Dashboard | `screenshots/release-review/demo-dashboard-dark-1440.png` | `screenshots/release-review/live-dashboard-dark-1440.png` |
| Explorer | `screenshots/release-review/demo-explorer-dark-1440.png` | `screenshots/release-review/live-explorer-dark-1440.png` |
| Alerts | `screenshots/release-review/demo-alerts-dark-1440.png` | `screenshots/release-review/live-alerts-dark-1440.png` |
| Incident detail | `screenshots/release-review/demo-incident-detail-dark-1440.png` | `screenshots/release-review/live-incident-detail-dark-1440.png` |
| Copilot | `screenshots/release-review/demo-copilot-dark-1440.png` | `screenshots/release-review/live-copilot-selected-dark-1440.png` |
| Data sources | `screenshots/release-review/demo-datasources-dark-1440.png` | `screenshots/release-review/live-datasources-dark-1440.png` |

Local live mode without a gateway session shows labelled unavailable states and does not load `INC-2041`.

### Comparison with the approved Phase 2 design

| Approved Phase 2 element | Demo | Restored live |
| --- | --- | --- |
| Operations command centre heading | Present | Present |
| What is broken / impact / next action | Present | Present |
| Compact operational density | Present | Present |
| Firing alerts | Present | Present with fixture `KubePodCrashLooping` |
| Estate summary | Demo telemetry chart | Compact live counts; estate telemetry Unavailable while catalogue flag is off |
| Incident drill-down | Full active list | Priority slice of six, with View all |
| Simulated labels | Present | Live backend / verified / advisory labels |
| IBM Plex, navy, emerald, teal | Present | Present |

### Remaining UI inconsistencies

1. Live Kubernetes Operations still renders bundled fixture values such as `36 nodes` and Elasticsearch pods. Fixture panels without a query or targets still call `dashboardFixture()` in live mode.
2. Live dashboard synopsis still shows the fabricated worker-03 / Elasticsearch sentence, marked `UNAVAILABLE`.
3. Live dashboard catalogue still shows a purple `SIMULATED` badge.
4. Catalogue panel mapping covers only `Node CPU utilization`, `Node memory utilization` and `Pod restart rate`. The current Kubernetes Operations titles do not match those names, so mapped live series stay empty.
5. Live Command Centre estate telemetry remains Unavailable until the catalogue flag is activated.
6. Shell copy still says Alertmanager and catalogue flags remain off. That is accurate for the current default flags.
7. Live Copilot Investigate controls depend on `GET /api/v1/investigation/models`. Local nginx and the prepared auth ConfigMap do not proxy that path.

## 2. Stage 2 — Consolidated code review

Reviewed commits: `85b7d5b`, `84daafc`, `b492030`, `f37b3a6`, `87c38c2`, `6a0eba3`, `bdcd512`, `c1706a3`, `4e9e971`.

### Architecture

The overnight adapters stay inside the existing FastAPI process:

- Telemetry catalogue reuses `Prometheus.instant()` and `Prometheus.range()`.
- Inventory reuses `KubernetesEvidence.get`.
- Alertmanager and Loki are new read-only clients, not second detectors or incident stores.
- Investigation still uses the existing Investigator, LiteLLM path and optional lab Grok transport.
- Frontend pages consume existing service contracts and allowlists.

Loki investigation queries duplicate the existing `scenario_collectors` Loki HTTP call rather than introducing a second product. That is acceptable while both paths stay bounded and disabled by default. A later cleanup can share one Loki reader.

### Security

| Area | Result |
| --- | --- |
| Auth / RBAC | New reads are Viewer routes. Investigate remains Operator. Analysis remains Administrator and blocked. |
| SSRF | Browsers cannot supply PromQL, LogQL, URLs or credentials. |
| CSRF | New routes are GET. Investigate POST still requires CSRF and Origin. |
| Secrets | Catalogue hides PromQL and URLs. Administration rejects credentialed endpoints. |
| Prompt injection | Loki excerpts are redacted. Raw logs stay out of the model prompt. |
| Query abuse | Catalogue ids, step allowlist, 30-day range, 2000 points, 200 alerts, 200 inventory items, 50 log lines, 64 KB logs. |
| Writes | No silence, acknowledge, kube mutation or remediation. |
| Fail closed | Flags default false. Live failures do not fall back to mock data. |

### Compatibility and flags

Additive GET routes preserve existing incident contracts. Default flags remain false in backend settings, gateway settings, prepared gateway ConfigMap and local backend ConfigMap.

Prepared nginx now includes catalogue, alerts, inventory and logs. It still omits `/api/v1/investigation/models`. The deployed lab nginx also omits catalogue, alerts, inventory, logs and models. A frontend `1.8.0` rollout without an nginx ConfigMap update would 404 those paths.

### Resource consumption

- Inventory without `kind` lists every supported kind, capped at 200 each.
- Incident relationship lookup currently collects the whole namespace inventory, not a single pod.
- Telemetry query timeout follows `SENTINEL_QUERY_TIMEOUT`.
- Gateway investigate timeout is 120 seconds; other proxied reads stay at 10 seconds.

### Regression coverage

Overnight consolidated results remain the latest full run: build succeeded; frontend 96; gateway 15; backend 249 with 4 skipped; Playwright 19 passed and 6 skipped. Adapter unit tests exist for telemetry, Alertmanager, inventory and Loki. Gateway tests assert the new routes stay 503 while flags are off. `test_frontend_proxy_prep.py` does not yet assert the new nginx locations or the missing models path.

### Findings that should be fixed before deployment approval

1. Add nginx proxy locations for `/api/v1/investigation/models` in `nginx.conf` and `k8s/nginx-auth-configmap.yaml`.
2. Stop live dashboards from rendering bundled fixture series.
3. Either map the real Kubernetes Operations panel titles or keep those panels explicitly unavailable.
4. Narrow incident inventory collection to the incident namespace and related kinds.

These findings do not authorise a deploy. They are release blockers for a clean activation.

## 3. Stage 3 — Read-only home lab discovery

Discovery used `kubectl get`, `auth can-i` and ConfigMap reads. Secret objects were not opened. The cluster was not modified.

### Endpoints

| Integration | Discovered endpoint | TLS / auth observed |
| --- | --- | --- |
| Prometheus | `http://monitoring-kube-prometheus-prometheus.monitoring.svc:9090` | In-cluster HTTP. Prometheus CR lists no secrets. |
| Thanos | None | No Thanos, query-frontend, storegateway or compactor workload exists. |
| Alertmanager | `http://monitoring-kube-prometheus-alertmanager.monitoring.svc:9093` | In-cluster HTTP. Alertmanager CR lists no secrets. Pod has 62 historical restarts; currently Ready. |
| Loki | `http://loki.logging.svc:3100` | `auth_enabled: false`. HTTP 3100. No TLS in the Loki ConfigMap. |
| Kubernetes API | `https://kubernetes.default.svc` | TLS with the service-account CA. |
| LiteLLM | `http://litellm.ai-platform.svc:4000/v1` | Existing lab path. Unchanged. |
| Console | `https://sentinel.k8s.ad.aurowise.com` | Traefik TLS. Ingress secret referenced by name only. |

Relevant namespaces: `sentinel-ai-sre`, `monitoring`, `logging`, `ai-platform`, `postgresql`, `identity`, `traefik`. Kafka, OpenSearch, SQL-style databases and other application namespaces exist and remain out of scope.

### Kubernetes permissions

Live ClusterRole `sentinel-investigator-read` can get/list pods, events, services, nodes, PVCs, PVs, deployments, replicasets, statefulsets, daemonsets, jobs and cronjobs. `auth can-i list namespaces` as `system:serviceaccount:sentinel-ai-sre:sentinel` returned **no**. Secrets and ConfigMaps remain denied.

### NetworkPolicy

Backend `sentinel-isolation` currently allows egress to DNS, Prometheus `:9090`, Alertmanager `:9093`, LiteLLM `:4000`, PostgreSQL `:5432` and the Kubernetes API. It does **not** allow egress to Loki `:3100` in `logging`. Gateway and frontend policies allow Prometheus `:9090` for the existing six-query path. Monitoring and logging namespaces have no NetworkPolicy of their own.

### Deployed configuration

Backend ConfigMap already contains Prometheus and Alertmanager URLs. It does not contain Thanos or Loki URLs, and it does not contain the new query flags, so those flags stay at code defaults of false. Gateway ConfigMap has `SENTINEL_LIVE_PROXY_ENABLED=true` and `SENTINEL_TELEMETRY_PROXY_ENABLED=false`. The new gateway query flags are absent and therefore default false.

### Activation readiness

| Integration | Can activate after image rollout? | Additional infrastructure |
| --- | --- | --- |
| Restored UI and Phase 3C with flags off | After image build, nginx models path, and approval | Jump-box image build and Harbor publication |
| Prometheus catalogue dashboards and Explorer | Yes, after flags and nginx paths | Existing Prometheus URL and backend egress already present |
| Existing six-query `/api/telemetry/live` | Separately gated | `SENTINEL_TELEMETRY_PROXY_ENABLED` remains false |
| Thanos | No | No Thanos service is installed |
| Kubernetes inventory | Partial | Apply prepared `namespaces` get/list RBAC |
| Alertmanager | Yes, after flags and nginx path | Existing URL and backend egress already present |
| Loki | No | Set `SENTINEL_LOKI_URL`, add backend egress to `logging` Loki `:3100`, then enable the flag |
| Deterministic / LiteLLM investigations | After gateway write flag and models path | Existing LiteLLM URL; writes currently blocked |
| Grok 4.7 lab investigations | No | Supported unattended usage and billing remain unverified |
| SQL Server, Elasticsearch, Kafka | No | Out of scope until the Kubernetes observability stack is operational |

## 4. Stage 4 — Release preparation

Images were **not** built. This workstation has no Docker, Podman or nerdctl. Previous lab images were built on `linux-jumpbox01`. Digest pins cannot be issued until that approved build and Harbor publication occur. Harbor robot credentials were not retrieved.

### Proposed versions

| Image | Proposed tag | Current rollback digest |
| --- | --- | --- |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.0` | `1.7.0@sha256:34ee645d6883b506866a2d19aac65b9a355597a5ac8999ab630a44d916212dcf` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.3` | `0.1.2@sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.3` | `0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

Frontend `1.8.0` must be built with `VITE_SERVICE_MODE=live` and `VITE_LIVE_API_ENABLED=true`. Backend package version is still `0.2.2` in source and should be bumped only as part of the approved image build.

### Deployment dependencies

1. Fix the pre-deploy findings in section 2.
2. Build immutable `linux/amd64` images on the jump box.
3. Record Harbor digest pins.
4. Update frontend nginx ConfigMap, gateway ConfigMap flags and backend ConfigMap flags together.
5. Keep every new flag false on the first rollout.
6. Do not change Keycloak, LiteLLM, Harbor configuration, CNPG or Active Directory.

### Staged activation plan

Each stage has its own validation and rollback. Later stages stay disabled until the previous stage is accepted.

#### Stage A — Restored UI and Phase 3C, all new flags disabled

Enable: none of the new query or write flags.  
Validate: restored `/overview`, compact labels, stored RCA reads, Investigate controls visible but writes 503, Viewer read-only, no demo IDs in live mode.  
Rollback: restore frontend `1.7.0`, gateway `0.1.2`, backend `0.2.2` and the previous nginx ConfigMap.

#### Stage B — Prometheus live dashboards and Explorer

Enable: backend and gateway `SENTINEL_TELEMETRY_QUERY_ENABLED=true`. Leave `SENTINEL_TELEMETRY_PROXY_ENABLED` unchanged unless separately approved.  
Validate: catalogue lists server-owned queries; Explorer returns live series or labelled empty/unavailable; mapped panels do not show mock values; client PromQL is rejected.  
Rollback: set the catalogue flag false. Images can remain.

#### Stage C — Kubernetes inventory

Enable: `SENTINEL_INVENTORY_QUERY_ENABLED=true` after applying namespace get/list.  
Validate: incident Related resources shows node/workload/service or labelled unavailable; secrets remain unreadable; list caps hold.  
Rollback: set the inventory flag false. Revert the ClusterRole only if separately required.

#### Stage D — Alertmanager

Enable: `SENTINEL_ALERTMANAGER_QUERY_ENABLED=true`.  
Validate: Command Centre firing alerts and Alerts page show live Alertmanager data or labelled unavailable; acknowledge and silence remain absent.  
Rollback: set the Alertmanager flag false.

#### Stage E — Loki

Enable: only after Loki URL and NetworkPolicy egress exist, then `SENTINEL_LOKI_QUERY_ENABLED=true`.  
Validate: incident log panel shows redacted excerpts or labelled unavailable; browser LogQL is rejected; model prompt still excludes raw logs.  
Rollback: set the Loki flag false. Leave NetworkPolicy in place unless separately approved to revert.

#### Stage F — Manual deterministic and LiteLLM investigations

Enable: `SENTINEL_LIVE_INVESTIGATE_ENABLED=true`. Keep Grok disabled.  
Validate: Operator/Administrator can Investigate; Viewer cannot; duplicate concurrent runs are blocked; revisions increment; `executed_actions` stays empty.  
Rollback: set the investigate flag false.

#### Stage G — Grok 4.7 lab investigations

Enable: only after supported usage and billing confirmation, then `SENTINEL_LAB_GROK_ENABLED=true`.  
Validate: official SDK auth, isolation, budgets, audit and fail-closed grounding.  
Rollback: set the Grok flag false. LiteLLM remains the default provider.

## 5. Stage 5 — Real-world investigation preparation

The five existing lab incidents remain the comparison set. They were not re-investigated in this programme. No paid model calls were made. No faults were injected.

| Case | Incident | Historical record | Comparison purpose |
| --- | --- | --- | --- |
| Confirmed deterministic CrashLoop | `064d858d-7292-42e6-afe4-75d9e31d0e96` | Revision 58, confirmed deterministic RCA | Model must not override a confirmed finding |
| Probable stored LLM RCA | `07b81568-6064-40bf-9f32-86481beeb164` | Revision 1, probable LLM hypothesis | Compare stored advisory output with a later lab investigation |
| Insufficient evidence | `f5252b73-fb56-4685-b5cb-fd0eb22f537d` | Revision 7, deterministic insufficient evidence | Check whether later evidence supports a cause the stored record could not establish |
| LLM advisory record | `3d4bdf56-f5c6-4f32-92c6-d2ccbbefdaf3` | Revision 2, LLM-generated hypothesis | Review evidence refs and recommendation policy |
| Not investigated | `acdfbdf2-8ea5-4a6e-affb-4965a454514e` | `not_investigated` | First investigation of a stored incident |

### Evidence collection, after later activation approval

1. Read the stored incident, anomaly resource, lifecycle state and investigation revisions.
2. Collect current Kubernetes workload status, events and resource configuration through the existing read-only client.
3. After Stage B, attach catalogue metrics for the incident window.
4. After Stage C, attach inventory relationships.
5. After Stage D, attach correlated Alertmanager signals.
6. After Stage E, attach the bounded Loki excerpt.
7. Keep raw secrets out of the operator pack.

### Historical RCA comparison

For each incident, record stored diagnosis status, source, confidence, root-cause statement, evidence refs and recommended actions. After a later approved investigation, compare the new revision with that stored record and with the deterministic baseline.

### Operator validation

An operator should confirm whether the stored or later finding matches the workload, whether evidence refs are sufficient, whether recommendations stay advisory, and whether the console avoided simulated fallback. Record latency and token usage only after investigation writes are approved.

SQL Server, Elasticsearch and Kafka implementation stays deferred until the Kubernetes observability stack is operational.

## 6. Consolidated release approval checklist

Approval is required before any of the following. None of these actions were taken.

- [ ] Visual approval of the restored Command Centre
- [ ] Accept or reject the remaining UI inconsistencies
- [ ] Authorise the pre-deploy nginx, dashboard and inventory fixes
- [ ] Authorise jump-box image builds for frontend `1.8.0`, gateway `0.1.3` and backend `0.2.3`
- [ ] Record immutable digest pins after those builds
- [ ] Authorise Stage A deployment with all new flags disabled
- [ ] Authorise Stage B Prometheus catalogue activation
- [ ] Authorise Stage C inventory activation and namespace RBAC
- [ ] Authorise Stage D Alertmanager activation
- [ ] Authorise Loki URL, NetworkPolicy egress and Stage E activation
- [ ] Authorise Stage F deterministic and LiteLLM investigation writes
- [ ] Confirm Grok 4.7 supported usage and billing before Stage G
- [ ] Authorise later read-only investigation of the five lab incidents
- [ ] Keep SQL Server, Elasticsearch and Kafka unimplemented
- [ ] Keep fault injection and the fault-lab namespace unapplied

## Stop

Visual review, code review, read-only discovery and release preparation are complete. Do not deploy, activate flags, retrieve secrets, run paid model evaluations or inject faults until the checklist is approved.
