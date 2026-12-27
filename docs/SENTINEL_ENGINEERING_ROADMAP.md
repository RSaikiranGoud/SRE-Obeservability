# Sentinel engineering roadmap

**Date:** 24 December 2026  
**Status:** historical proposal, now overtaken by the approved integration programme. Overnight local work is recorded in [SENTINEL_OVERNIGHT_ENGINEERING_REPORT.md](SENTINEL_OVERNIGHT_ENGINEERING_REPORT.md). Deployment and activation still need approval.  
**Audit:** [SENTINEL_BACKEND_ARCHITECTURE_AUDIT.md](SENTINEL_BACKEND_ARCHITECTURE_AUDIT.md)

This roadmap turns the current frontend demonstration into a production-grade AI-powered SRE and AIOps platform. It preserves the existing UI programme. It does not authorise application, infrastructure or `AGENTS.md` changes until approval.

## Principles

- Keep the current React console. Replace mock adapters behind service contracts.
- Enforce authentication, RBAC, tenant isolation and audit on the server.
- Keep secrets out of the browser.
- Mark simulated results until a live path is proven.
- Require human approval before any remediation execution.
- Treat the existing `sentinel-ai-sre` backend mentioned in `README.md` as an external dependency to inventory after approval, before writing a second backend.
- Validate each phase with `npm run build`, `npm run test` and `npm run test:e2e`, plus the phase-specific live checks below.

## Dependency overview

```mermaid
flowchart LR
  P0[Phase 0: inventory and live Prometheus hardening]
  P1[Phase 1: identity, API skeleton, PostgreSQL]
  P2[Phase 2: observability adapters]
  P3[Phase 3: alert and incident control plane]
  P4[Phase 4: intelligence engine]
  P5[Phase 5: evidence-gated AI investigation]
  P6[Phase 6: approved remediation]
  P7[Phase 7: HA, Helm, enterprise operations]
  P0 --> P1
  P1 --> P2
  P1 --> P3
  P2 --> P3
  P2 --> P4
  P3 --> P4
  P4 --> P5
  P3 --> P6
  P5 --> P6
  P1 --> P7
  P2 --> P7
  P6 --> P7
```

## Phase 0 — Inventory and live-path hardening

**Goal:** know what already exists outside this repository, and make the one live path in this repository correct and proven.

**Dependencies:** approval of this roadmap. Read access to namespace `sentinel-ai-sre` and the monitoring stack. No new product features.

**Work:**

- Inventory the existing Sentinel backend named in `README.md`: APIs, auth, data stores, owners.
- Decide reuse versus a new backend in this repository. Record the decision in architecture docs.
- Align `liveStep()` with the nginx allowlist, or widen the allowlist with an explicit review (`src/features/time/timeRange.ts`, `k8s/deployment.yaml`).
- Add unit tests that every `liveStep` result is accepted by the live route contract.
- Run `SENTINEL_LIVE_E2E=1` against an authorised cluster endpoint and record the result.
- Optionally add a local/dev proxy so `/explore?view=live` can be exercised without Docker image nginx (`nginx.conf` currently has no live location).

**Acceptance criteria:**

- Written inventory of the external backend, or a signed statement that it will not be reused.
- Live explorer queries for `Last 15 minutes`, `Last 6 hours`, `Last 7 days` and `Last 30 days` return HTTP 200 on the cluster route, or the UI refuses unsupported ranges before fetch.
- `e2e/live-prometheus.spec.ts` passes with `SENTINEL_LIVE_E2E=1`.
- Arbitrary `/api/v1/query` remains 404; unknown live metrics remain 400.
- `npm run build`, `npm run test` and demo `npm run test:e2e` stay green.

## Phase 1 — Identity, API skeleton and PostgreSQL

**Goal:** a server-side control plane with authenticated users and durable storage. Demo mode remains available behind a flag.

**Dependencies:** Phase 0 decision on backend reuse. Update `AGENTS.md` to allow a production backend, still forbidding autonomous remediation and browser-stored secrets.

**Work:**

- Introduce the backend runtime agreed in Phase 0.
- OIDC login; session validation on every API route.
- Server-side RBAC mapped from current administration roles, enforced on APIs.
- Tenant or organisation key on every persisted record.
- PostgreSQL schema and migrations for users, roles, dashboards, data-source metadata, settings and audit events.
- Secret references for datasource credentials; never persist tokens in `localStorage`.
- Expand `src/services/contracts` and stop page components importing `src/services/mock` directly.
- Wire `VITE_API_BASE_URL` or same-origin `/api` through the real client.
- Immutable audit log with actor, tenant, action, target and timestamp.

**Acceptance criteria:**

- Unauthenticated browser requests to application APIs return 401. SPA routes redirect to login.
- A Viewer token cannot mutate dashboards, alerts or administration APIs (403).
- Dashboard create/import survives process restart and a second browser session for the same user.
- Invalid dashboard JSON is rejected before persistence (existing Zod rules remain).
- Audit events remain queryable after 100 actions and cannot be cleared from the browser.
- Secrets do not appear in frontend bundles, `localStorage` or API responses.
- Migration up/down is tested in CI against an empty database.

## Phase 2 — Observability adapters

**Goal:** dashboards and explorer query real telemetry through a server gateway.

**Dependencies:** Phase 1 identity, secrets and tenant model.

**Work:**

- Prometheus and Thanos `query` / `query_range` adapters with timeouts, max points and tenant-scoped datasource config.
- Authorised PromQL path for explorer and dashboards; keep a reduced allowlist for unauthenticated health if still required.
- Loki LogQL adapter and a log evidence view using existing investigation surfaces.
- Kubernetes read-only inventory: namespaces, workloads, pods, events.
- SQL Server and Elasticsearch via existing exporters or read-only APIs, using secret references.
- OpenTelemetry: document ingest ownership; implement only if Phase 0 inventory shows Sentinel must receive OTLP.
- Administration “Test connection” performs a real authenticated probe and records the result.
- Grafana import continues to validate JSON; panel queries use mapped live datasources.

**Acceptance criteria:**

- Explorer PromQL against the configured Prometheus returns live series for a known metric, with timeout errors surfaced in the existing error/stale UI.
- Thanos queries use the Thanos adapter when that datasource is selected.
- A Loki query returns log lines for a fixture namespace, or a documented empty state.
- Kubernetes pod list for one namespace matches `kubectl` for the same identity’s RBAC.
- Failed datasource credentials produce a failed connection test and never fall back to demo series on a live tenant.
- Demo tenant or demo flag still serves `src/services/mock` without contacting production.
- Adapter unit tests cover auth failure, timeout, empty result and malformed payloads.
- Live e2e covers explorer, one dashboard panel and one log query.

## Phase 3 — Alert and incident control plane

**Goal:** alerts and incidents become shared operational records driven by ingest, not browser fixtures.

**Dependencies:** Phase 1 persistence and RBAC. Phase 2 telemetry for enrichment.

**Work:**

- Alertmanager (or equivalent) webhook/API ingest with idempotent fingerprints.
- Persist alerts, acknowledgements, silences, owners and rules.
- Evaluate or sync alert rules with Prometheus/Thanos; stop treating local rule save as evaluation.
- Incident lifecycle API with notes, status, severity and resolution.
- Group alerts into incidents using time window, labels and service identity.
- Notification dispatch to configured channels, with delivery audit.
- Replace command-centre fixture counts with live queries.

**Acceptance criteria:**

- A firing Alertmanager payload creates one alert visible to two authenticated browsers.
- Duplicate payloads with the same fingerprint do not create a second alert.
- Acknowledge and silence persist and are denied for unauthorised roles.
- Silence expiry returns the alert to firing without a browser refresh hack.
- Two alerts sharing service and time window can be grouped into one incident by rule, with the grouping reason stored.
- Command centre P1/Critical counts match the incident and alert APIs for the selected environment.
- Notification attempt success or failure is written to the audit log.
- Demo snapshot remains available only in demo mode.

## Phase 4 — Intelligence engine

**Goal:** anomalies, baselines, correlation and dependency context are computed from stored telemetry, not sine overlays.

**Dependencies:** Phase 2 metrics/logs. Phase 3 alert and incident records.

**Work:**

- Baseline jobs using the configured duration (default 7 days) per metric and service.
- Anomaly records with deviation, window, metric query and evidence pointers.
- Correlation service: alerts + anomalies + deploys/events → candidate incident groups.
- Service dependency map from Kubernetes ownership, traces if available, and declared catalogue metadata.
- Replace explorer comparison sine series with baseline overlay from the API.
- Keep the current demo scenario as a labelled evaluation fixture.

**Acceptance criteria:**

- After baseline warm-up, a synthetic 30% memory rise produces an anomaly with stored query, window and score.
- Explorer comparison uses the baseline API; the `Math.sin` overlay is unused in live mode.
- Correlation groups the memory, RSS and restart signals from the evaluation fixture into one candidate incident.
- Dependency map returns Elasticsearch → Search API → Product catalogue for the evaluation fixture, or live equivalents when those services exist.
- Anomaly and correlation jobs are tenant-scoped and restart-safe.
- Unit tests cover baseline math, empty history and tenant isolation.
- UI continues to label any remaining simulated output.

## Phase 5 — Evidence-gated AI investigation

**Goal:** Copilot and incident RCA call a model gateway only with collected evidence, and refuse ungrounded claims.

**Dependencies:** Phase 4 evidence objects. Phase 1 secrets for the model gateway. Phase 2 query adapters.

**Work:**

- LiteLLM (or agreed gateway) client on the server; browser never holds model keys.
- Prompt and tool workflow: metrics, logs, Kubernetes events, alert/incident records, dependency map.
- Persist investigations with citations to evidence IDs.
- Confidence derived from evidence coverage and contradictions, not a fixed badge.
- Hallucination controls: tool-only facts, citation required, uncertainty required, refusal when evidence is missing.
- Unify incident-page hypotheses and Copilot output on `AIInvestigation`.
- Remove or correct the VERIFIED badge unless evidence was fetched and stored.
- Keep read-only analysis as the default (`Read-only analysis` setting becomes enforced).

**Acceptance criteria:**

- A Copilot question with the model gateway disabled returns a clear unavailable state, not a fixture synopsis, in live mode.
- Every live hypothesis cites at least one stored evidence ID that resolves to a query result.
- If logs are missing, the investigation states that gap and does not claim an OOM kill.
- Confidence changes when contradictory CPU evidence is injected in a test fixture.
- Prompt, model, latency and token usage are audited without storing raw secrets.
- Evaluation set from the current worker-03 scenario scores groundedness: unsupported claims fail CI.
- `AGENTS.md` is updated to allow external model calls only through the server gateway.

## Phase 6 — Human-approved remediation

**Goal:** recommended actions can be executed only after approval, with audit and recovery validation.

**Dependencies:** Phase 3 incidents. Phase 5 recommendations. Phase 1 RBAC. Explicit approval to relax the current “no autonomous remediation” rule to “approval-gated remediation”.

**Work:**

- Runbook catalogue with parameter schema and blast-radius notes.
- Approval workflow: requester, approver, expiry, dual control for production.
- Executor with allowlisted actions only (for example restart a named deployment, scale a named workload). No arbitrary shell.
- Pre-check and post-check using Phase 2/4 queries.
- Automatic halt and rollback path where the action supports it.
- Full audit of request, approval, execution, output and recovery result.

**Acceptance criteria:**

- Execution API returns 403 without an approved, unexpired approval record.
- The requester cannot approve their own production action.
- A successful approved action writes executor output and a recovery check result.
- Failed recovery check marks the incident as still open and pages the owner through the notification path.
- Disallowed action types are rejected before contacting Kubernetes.
- Demo mode continues to show simulated recommendations with no executor.
- Chaos test: kill the executor mid-action; audit shows incomplete status and no silent success.

## Phase 7 — HA, Helm and enterprise operations

**Goal:** the platform can be installed, scaled, recovered and operated as an internal service.

**Dependencies:** Phases 1–2 for a meaningful backend. Phase 6 before declaring production remediation ready.

**Work:**

- Helm chart for frontend and backend, with values for image digest, resources, probes and ingress.
- Separate liveness and readiness: backend ready only when PostgreSQL is reachable; frontend live route readiness policy documented.
- PodDisruptionBudget, HPA, anti-affinity.
- NetworkPolicy: frontend to backend; backend to PostgreSQL, Prometheus/Thanos, Loki, Kubernetes API, model gateway.
- Backup and restore for PostgreSQL; documented RPO/RTO.
- Docker image nginx parity with the cluster live/API proxy, or a documented split.
- CSP and security headers.
- Runbooks for certificate renewal, digest rollout and failed migration.

**Acceptance criteria:**

- `helm install` on a clean namespace brings up login, one live dashboard query and one persisted incident.
- Drain of one node keeps the API available (PDB + ≥2 backend replicas).
- Readiness fails when PostgreSQL is down; liveness still distinguishes process hang from dependency loss.
- NetworkPolicy blocks backend egress to unused namespaces in a test cluster.
- Restore from backup recovers dashboards and incidents to a stated RPO.
- Load test: agreed concurrent explorer queries stay within p95 latency and error budget.
- `SENTINEL_LIVE_E2E=1` plus authenticated API e2e run in the release checklist.

## Suggested delivery order and measurable programme exit

| Order | Phase | Exit measure |
| --- | --- | --- |
| 1 | Phase 0 | Live Prometheus e2e recorded pass; backend reuse decision written. |
| 2 | Phase 1 | Authenticated dashboard round-trip through PostgreSQL. |
| 3 | Phase 2 | Live PromQL, one log query, one Kubernetes list, real connection tests. |
| 4 | Phase 3 | Shared alert ingest and incident lifecycle across two browsers. |
| 5 | Phase 4 | Baseline-backed anomaly on the evaluation fixture. |
| 6 | Phase 5 | Grounded investigation with citations; ungrounded claim rejected. |
| 7 | Phase 6 | Approved action executes; unapproved action denied; recovery checked. |
| 8 | Phase 7 | Helm install, PDB drain, backup restore, live release checklist. |

Programme complete when a production tenant can: sign in, query live metrics and logs, receive a real alert, open a grouped incident, run a cited investigation, approve a runbook action, and see the audit trail — with demo mode still available and clearly labelled.

## Cursor skills to add after approval

Create these only after this roadmap is approved, as listed in the audit:

- `sentinel-backend`
- `sentinel-observability`
- `sentinel-intelligence`
- `sentinel-security`
- `sentinel-data`
- `sentinel-ops`

Keep `sentinel-ui` as the UI authority. Production skills must repeat: no browser secrets, no autonomous remediation, simulated output labelled, live claims backed by adapters and tests.

## Current overnight position

Local implementation now includes the restored Command Centre, Phase 3C investigation controls, a bounded Prometheus/Thanos catalogue, read-only Alertmanager, Kubernetes inventory, Loki investigation logs and a data-source administration catalogue. All new query and write flags remain false. SQL Server, Elasticsearch and Kafka stay planned. The fault-testing namespace is designed and not created.

## Stop condition

Further deployment, flag activation, fault injection and paid model evaluation wait for explicit approval.
