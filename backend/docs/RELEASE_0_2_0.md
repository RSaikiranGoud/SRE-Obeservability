# Sentinel v0.2.0 — context-aware RCA

**Deployed and verified privately on 18 November 2026**, following the user's separate deployment instruction. One Ready replica, zero restarts, health/readiness HTTP 200. The existing CNPG cluster, credentials, model gateway and monitoring infrastructure were retained. The v0.2.0 brief is preserved in [PHASE_0_2_0_SPEC.md](PHASE_0_2_0_SPEC.md); the implementation plan is [PLAN_0_2_0.md](PLAN_0_2_0.md).

## Authorized deployment verification

Running image: `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.0@sha256:b6eacd60cd74c40cd78ba8dd6a268564815615a0a2a1cdd0e8ab75af62cee349`. Pod: `sentinel-595c56fb44-dv44s`. Service remains `ClusterIP:8000`. Point-in-time usage: 4m CPU/142Mi; this is not a load benchmark.

The exact Linux container passed **149 tests: 148 passed, one optional test skipped**, with networking disabled. PostgreSQL revision operations were additionally verified in an isolated schema inside the existing `sentinel` CNPG database: revision creation, supersession, audit preservation and repeated startup passed. That test schema was removed before rollout; production startup then applied the additive revision-table migration in Sentinel's existing database.

The deployed API confirmed the real demo's intentional `exit 1` cause and expected corrective recommendation. Authenticated reinvestigation produced **revision 2**, with revision 1 marked superseded; a repeated request returned 429. Invalid-token reads and investigation requests returned 401. The database had two confirmed revisions and one superseded revision at verification. Full persisted result: [deployed-crashloop-demo-rca.json](../artifacts/release-0.2.0/deployed-crashloop-demo-rca.json).

All **21 preexisting incident IDs/fingerprints, first-detection timestamps and saved audit entries** were preserved. All **18 retired Calico incidents remained retired**. A follow-up scan completed with three findings and zero collection failures; the deliberate crashloop workload remains an incident source and was not modified or removed.

The dedicated RCA role passed live authorization checks for required object reads. Secret/ConfigMap contents, `pods/log`, `pods/exec`, workload creation/deletion/patching and scaling remained denied. All three effective log switches were verified false. Sentinel ConfigMap and Secret identity/resource version were unchanged; scan interval remains 300s, baseline seven days, Gemini alias `gemini/gemini-3.5-flash-lite` and per-scan model call cap two. CNPG, LiteLLM, Fathom, Prometheus and node-exporter UID/spec hashes matched their baselines. Database connections use `sentinel_app` and TLSv1.3.

Only the pinned Sentinel image, dedicated GET/list RCA role/binding and additive Sentinel revision table were introduced. No log role, monitoring configuration, existing infrastructure credential, network policy or public exposure was changed. Private publication used a temporary scoped push robot, revoked afterward.

Evidence in `artifacts/release-0.2.0/`: `deployment-baseline.json`, `rollback-deployment.json`, `container-tests.txt`, `postgresql-migration-validation.json`, `image-push.json`, `deployment-verification.json`, `audit-preservation.json`, `unchanged-resources-verification.json`, `rbac-verification.json`, `runtime-state.json` and the deployed demo RCA. Initial local replay/coverage evidence below is preserved separately.

Rollback: the saved `rollback-deployment.json` pins previous v0.1.1 digest `sha256:aeaa0ab14157b739742165c631f42ce3fdea630d8adf2367adf991208a364326`. If needed, an authorized operator can restore it and remove only the `sentinel-investigator-read` binding/role. Keep the additive investigation table and all incident/audit/revision rows; v0.1.1 ignores that table. No rollback was needed.

## Predeployment read-only crashloop-demo replay

Read-only replay used the existing `cert-manager/crashloop-demo` Pod and existing Prometheus. The actual new Collector → Detector → Kubernetes evidence → deterministic correlation → RCA → revision store path ran locally, with an isolated in-memory database. Nothing was injected into the live incident tables.

Observed image: `busybox:1.36.1`. Configured command: `sh -c "echo 'Intentional crash test'; exit 1"`. Current waiting reason in the final replay: `CrashLoopBackOff`. Previous termination exit code: `1`.

**Confirmed diagnosis:**

> The container is deliberately terminating with exit code 1 because its startup command explicitly executes exit 1.

**Recommendation:**

> Remove the deliberate failure from the workload command or remove the test workload after validation.

The replay detected three findings, including two restart-related incidents with this confirmed cause. Neither the command nor any recommendation was executed. The diagnosis used no model calls and proposed no probe, memory-limit, exporter or network changes.

The user explicitly declined previous-log access for validation. All log flags remained false; **zero log reads** occurred. The report marks previous logs disabled. No usable CPU/memory samples aligned with this short-lived container's failure window, and Pod UID linkage to metric samples could not be verified. Both limitations are represented explicitly; measurements and log confirmations were not invented.

Predeployment sanitized evidence: [crashloop-demo-live-rca.json](../artifacts/release-0.2.0/crashloop-demo-live-rca.json). Compact result: [crashloop-demo-summary.json](../artifacts/release-0.2.0/crashloop-demo-summary.json). That replay used the operator's read access without runtime RBAC/schema/Deployment changes. The subsequent authorized deployment separately verified the service account and persisted RCA above.

## Architecture and behavior

The existing application is extended rather than rebuilt:

1. Existing Prometheus history, detectors, scan lock, incident deduplication and Calico retirement run first.
2. An affected-resource/scenario selector chooses bounded Kubernetes graph reads and relevant collectors. It does not walk every namespace/resource for every incident.
3. Selected container status, command/image, scoped events, permitted logs, failure-window metrics and ownership/dependencies are normalized and redacted.
4. Deterministic evidence establishes explicit exit, recorded OOMKill, scoped probe-caused restart, missing configuration/image failure, scheduling constraints, rollout/blocking conditions, named-port/backend defects and storage mount/binding observations where supported.
5. Remaining uncertain cases can use the existing LiteLLM transport. Evidence references are validated; provider confidence cannot create a confirmed cause. Missing telemetry alone always yields insufficient infrastructure-cause evidence.
6. One approved second evidence pass may follow a model request, within the existing per-scan call budget. Arbitrary commands, URLs, paths or resource selectors are not accepted from the model.
7. A structured RCA and immutable evidence snapshot are saved as a revision in the existing Sentinel database. Prior revisions are linked and superseded without deleting history.

New resource relationships include Pod ownership through ReplicaSet/Deployment or StatefulSet/DaemonSet/Job/CronJob, selected workload Pods, applicable Services/EndpointSlices/routes, node references, configuration/Secret **references only**, and storage claims/PVs/classes. Ownership checks use owner UIDs, not matching names alone. Retained ReplicaSet templates provide observed revision/image/command/config-reference history; ConfigMap/Secret content changes are not claimed without historical data. A standalone Pod need not have a Deployment, Service or Ingress.

The shell recognizer is deliberately narrow. It accepts a straight-line `sh`/`bash`-style `-c` program with a literal final `exit 1`, corroborated by exit code 1. Quoted output such as `echo ';' exit 1`, comments, conditionals, pipelines, substitutions and unknown image entrypoints do not establish executed exit behavior. No shell interpreter is invoked.

Probe attribution requires a matching Pod UID/container, a configured liveness/startup probe and a temporally relevant Killing event explicitly attributing the restart to that probe. Readiness failure alone never explains a restart. Exit 137 alone never confirms OOM. Dependency log signals remain provisional. CPU growth or memory growth alone never confirms an application cause or leak.

The RCA includes summary, affected/related resources, impact, most-likely cause, timestamped resource-linked supporting references, alternatives, confidence, missing evidence, uncertainty, diagnostic/remediation recommendations, verification steps and `confirmed` / `probable` / `insufficient_evidence` status. Confirmed blocking conditions are not represented as proof of their deeper initiating cause; the uncertainty and recommendation explain that boundary.

## Security and budgets

All runtime Kubernetes operations are GETs. The applied dedicated read role covers Pods/events/services/nodes/PVCs/PVs, workload controllers, EndpointSlices, Ingress/NetworkPolicy, HTTPRoute/Gateway and StorageClass metadata. It grants no Secret contents, ConfigMap contents, exec, writes, cluster-admin, scaling or log access. See [rca-read-rbac.yaml](../deploy/v0.2.0/rca-read-rbac.yaml); live permission checks passed.

Previous logs require `SENTINEL_COLLECT_PREVIOUS_LOGS=true`, the namespace in `SENTINEL_PREVIOUS_LOG_NAMESPACES`, and server-enforced namespace-scoped `pods/log` authorization. A denied GET is reported and never bypassed. The old current-log aggregate switch does not authorize previous logs. Loki application logs require their separate explicit switch, configured existing endpoint and namespace allowlist. Ingress-controller logs additionally require a configured controller namespace/selector and unambiguous container selection. Defaults are disabled.

Before persistence/sharing, redaction removes known API/gateway/Loki/database credentials, inline env values echoed elsewhere, URL user-info, bearer/basic tokens, credential assignments, JWT/provider-key/opaque token patterns and key/certificate blocks. Only selected bounded fields are retained; env values, unrestricted YAML, probe headers, arbitrary annotations, full logs and Secret contents are excluded. Unrelated/unverified container event text is withheld from the model. Free-text redaction remains defensive pattern matching, not a claim of perfect arbitrary-data classification; namespace log opt-in is still required.

Action fields are server-owned, scenario/evidence-specific playbooks. Unsupported exporter restart, policy change, rollback, memory/probe advice is rejected or replaced; known deterministic cases bypass model speculation. Commands remain advisory strings with no executor.

The existing 300-second scan interval, seven-day history, model alias/key, token/byte caps and configured per-scan model call limit remain unchanged. New defaults: 20 Kubernetes investigation contexts/scan, 24 graph requests/pass, 45s evidence/model deadlines, at most one second pass with two approved operations, 60s manual-investigation cooldown, 100 short-lived cached resource reads, lists limited to 100/200 objects with truncation reported, two representative failing owned Pods, 50 log lines/8KiB fetches and 4KiB sanitized excerpts. A complete scan can exceed its cadence during sustained slow dependencies; the existing single-worker scheduler never overlaps scans. No distributed leader election is added.

## Storage and APIs

Migration: [002_investigation_revisions.sql](../migrations/002_investigation_revisions.sql). It adds `sentinel_investigations` and one index using idempotent CREATE statements in the dedicated existing Sentinel database. `Store.open` applied the equivalent additive DDL on the authorized startup after isolated PostgreSQL validation. No existing table/column was removed or rewritten and no new PostgreSQL cluster/database was required.

Each revision stores its ID, incident ID, revision number, timestamp, lifecycle status, previous-revision link, sanitized evidence, structured RCA and validated diagnosis/model source. Previous payloads remain readable; superseded revisions retain their original evidence. Existing incident records without revisions return `not_investigated` plus the legacy diagnosis. Existing open/resolved/retired behavior and audit history remain intact.

Existing endpoints are preserved. Added, under existing bearer authentication:

- `GET /api/v1/incidents/{id}/investigation`: current evidence/RCA and latest 50 revision metadata records.
- `POST /api/v1/incidents/{id}/investigate`: fresh read-only investigation of an open incident; preserves incident lifecycle and creates a new RCA revision.

Manual investigation returns 409 for overlapping/closed-incident work, 429 for repeated requests inside its cooldown, 404 for unknown incidents and safe 503 errors for failed/expired investigations. It accepts no executable command or arbitrary collection request body. Current incident detail still exposes the compatible `diagnosis` fields with an added `rca` report.

## Verification actually executed

Final normal suite: **149 discovered, 148 passed, one optional PostgreSQL test skipped, zero failures/errors**. [Full test output](v0.2.0-test-results.txt). Compilation passed for application, scripts and tests. Existing Calico and baseline/detector tests remain green.

Commands used the existing Python 3.13.9 environment; no dependency was added to it:

```powershell
& 'C:\Users\gdivy\.venvs\fathom-stage10d\Scripts\python.exe' -m unittest discover -s tests -v
& 'C:\Users\gdivy\.venvs\fathom-stage10d\Scripts\python.exe' -m compileall -q sentinel scripts tests
```

Python's standard-library `trace --count --summary --missing` also executed the suite successfully. Its line-execution estimates report: workload investigation 97%, resource discovery 89%, scenario collectors 88%, RCA 86%, redaction 93%, storage 97%, model investigation 87%, engine 82%, Kubernetes adapter 67%, network retirement correlation 100% and detectors 97%. These are per-module line estimates, **not branch coverage** or a whole-project percentage. [Instrumented output](../artifacts/release-0.2.0/coverage-test-results.txt); annotated files are in `artifacts/release-0.2.0/coverage/`.

Development checks exposed an older nameless-container fixture incompatible with safe target selection and a hardcoded v0.1.1 health-version assertion; both were corrected. A new RCA missing-evidence assertion assumed every graph error had an operation key; it now handles resource-scoped errors. The migration fixture initially left its seed SQLite connection open, causing a Windows file-lock cleanup failure; the fixture now explicitly closes it. Shell recognition was hardened against quoted-separator/comment false positives before the final green run and live replay.

### Validation matrix

| Required scenario | Automated evidence/behavior coverage |
|---|---|
| Explicit application exit | Generic shell grammar, command/previous exit agreement, full Collector/Detector → persisted RCA and mandatory live replay |
| OOMKilled | Authoritative termination reason; exit 137 alone remains unconfirmed; no unsupported memory increase |
| ImagePullBackOff | Current waiting/image evidence distinguished from application exit |
| Pending/insufficient resources | PodScheduled=False/Unschedulable with explicit insufficient-capacity message |
| Liveness/readiness failure | UID/container/time-scoped liveness Killing event; readiness does not imply restart cause |
| Rollout failure | Deadline condition, owned Pod RCA, retained ReplicaSet revisions and no unsupported rollback |
| No ready Service endpoints | Complete EndpointSlice inventory; truncation/unknown readiness cannot prove absence |
| Ingress/Gateway routing | Authoritative missing backend, unresolved HTTPRoute references, Gateway parent and named targetPort mapping |
| PVC/mount failure | Pod → PVC → PV → StorageClass, UID-scoped FailedMount event |
| Node pressure/NotReady | Positive node condition evidence, without inventing deeper cause |
| CPU spike | Historical robust detector, resource context, RCA uncertainty and two-clean-scan lifecycle recovery |
| Sustained memory growth | Baseline/trend detector, no confirmed leak from growth alone, RCA/recovery |
| Database/dependency failure | Explicit Service DNS references, backend readiness, redaction, missing PG metrics and provisional connection signals |
| Missing/stale telemetry | Explicit uncertainty; even high model confidence cannot turn missing-only data into confirmed/probable infrastructure cause |
| Normal Calico retirement | All original v0.1.1 retirement, active-interface, physical-interface, audit and grouping regressions |
| Missing logs/metrics | Disabled/namespace-denied/RBAC-denied paths, absent optional metrics and final live missing-sample output |
| Noisy/unrelated evidence | Wrong Pod UID/container/time, ambiguous target, unverified event text excluded, no Secret reads |
| Insufficient evidence | Explicit status/confidence/missing evidence, constrained actions, no fabricated connectivity tests |

API tests verify actual root cause, revision supersession, old-record compatibility and authentication/rate limiting, not just HTTP 200. Migration tests seed a pre-v0.2 database, preserve retired records/audits through repeated startup, and add revisions without data loss. Second-pass tests verify the model-call ceiling and rejection of arbitrary operations.

## Affected files

| Area | Files |
|---|---|
| Failure collection/correlation/redaction | `sentinel/kubernetes.py`, `workload_investigation.py`, `redaction.py` |
| Relationships/scenarios/RCA | `sentinel/resource_discovery.py`, `scenario_collectors.py`, `rca.py` |
| Integration/cost controls | `sentinel/engine.py`, `investigation.py`, `config.py`, `prometheus.py`, `detectors.py` |
| Persistence/APIs/version | `sentinel/storage.py`, `main.py`, `__init__.py`, `pyproject.toml`, `migrations/002_investigation_revisions.sql` |
| Security/configuration | `.env.example`, `deploy/v0.2.0/rca-read-rbac.yaml`, `deploy/v0.2.0/README.md` |
| Tests/real evidence | `tests/test_workload_investigation.py`, `test_rca_scenarios.py`; small compatibility fixture/assertion updates in `test_boundaries.py` and `test_network_telemetry.py`; `scripts/replay_crashloop_v020.py` |
| Documentation | This report, plan/spec, test output and README |

## Limitations and deployment gate

The mandatory existing Pod was validated both by predeployment replay and the deployed API. Other scenario-specific integrations, Loki/controller logs, optional latency/Longhorn metrics, Gateway resources and model second-pass behavior are covered by mocks/local tests, not live fault injection. The optional disposable PostgreSQL unit test remains skipped; a separate PostgreSQL migration/revision test passed in an isolated schema, and deployed revision persistence/supersession passed afterward. The exact published container passed the full suite. No vulnerability scan or sustained load test is claimed.

Previous logs remain disabled by user decision. Arbitrary custom metric labels/exporter families may not map to a resource; the system reports them unavailable. Controller metrics are explicitly namespace aggregates, not route-specific proof. Longhorn numeric values are exposed without inventing undocumented state interpretations. Config object contents/history are not read. HTTPRoute/Gateway is supported; GRPCRoute/TCPRoute/UDPRoute and custom workload owners are not implemented. Cross-namespace route ReferenceGrant policy is not evaluated, and no network/DNS path is actively tested. Unknown wrappers/complex shell scripts remain unconfirmed rather than executed or guessed.

Lists and representative-child selection are bounded; large/truncated inventories are not used to prove absence. Cache observations retain their original timestamps and a changed known Pod UID invalidates a stale primary snapshot. Resource history is current objects/retained templates, not a full Kubernetes change archive. Provider prose remains provisional; exact semantic causality beyond deterministic rules is not guaranteed by reference validation. Audit/revision retention, database reconnection/pooling and multi-replica orchestration remain existing limitations.

## Build, deployment and rollback instructions

The user explicitly authorized this deployment. The procedure below records the required release steps; future releases still require their own authorized scope:

1. Back up the currently deployed v0.1.1 digest/manifest and capture current incident/audit state. Preserve the existing database and credentials.
2. Test the additive migration in an approved disposable PostgreSQL schema/database; review the new read-only role and confirm no Secret/exec/write permissions. Keep all log flags false unless separately enabled by namespace.
3. Build `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.0` from the pinned Dockerfile/dependency lock. Run the full suite inside that Linux image with networking disabled. Publish privately with `SENTINEL_RELEASE_VERSION=0.2.0`; the registry helper must not use its legacy default version.
4. Apply only the reviewed v0.2.0 read-role extension and a separately reviewed image-digest change to Sentinel. Existing v0.1.1 inventory egress remains required. Configure existing Loki/approved controller selectors only if log access is explicitly enabled; review Sentinel-only egress separately. Do not blanket-apply all deployment directories.
5. Verify liveness/readiness, authentication, current Calico retirement behavior, the existing demo's persisted RCA, missing-evidence flags, revision history, model budgets and denied mutation permissions. Record exact image digest and credential-free evidence.

If rollback is needed, restore the captured v0.1.1 Deployment digest and remove only the additional Sentinel RCA role/binding if appropriate. **Retain** the additive investigation table and all incident/audit/revision data; old code ignores it. Do not roll back or replace CNPG, LiteLLM or observability services. No rollback operation was performed during implementation.
