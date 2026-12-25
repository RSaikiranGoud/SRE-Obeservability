# Sentinel detection, correlation and RCA hardening report

**Date:** 25 December 2026  
**Status:** Hardening implementation complete. Stop for review.  
**Immutable evaluation baseline:** `67d8f31`  
**Lifecycle starting point:** `d37e909`  
**Production images unchanged:** frontend `1.8.2`, gateway `0.1.4`, backend `0.2.6`  
**Grok:** disabled. `SENTINEL_LAB_GROK_ENABLED=false`.  
**Autonomous remediation:** disabled. `executed_actions` remains empty.

This programme hardens detection, lifecycle, investigation, correlation and the console after the approved fault-lab evaluation. The original evaluation report, evidence snapshots and measured failures remain the engineering baseline in [SENTINEL_REAL_WORLD_EVALUATION_REPORT.md](SENTINEL_REAL_WORLD_EVALUATION_REPORT.md) and `docs/screenshots/real-world-eval/`. Those files were not rewritten.

No production deploy, bulk incident reconciliation, live detector rollout, fault injection or paid model evaluation was performed.

## Checkpoints

| Phase | Checkpoint | Result |
| --- | --- | --- |
| Evaluation baseline | `67d8f31` | Original findings preserved |
| H1 lifecycle and telemetry-gap correction | `733d048` | Local lifecycle hardened; read-only preview only |
| H2 resource identity and Kubernetes detection | `1e7cf1c` | Workload identity and fault-lab detectors corrected |
| H3 evidence collection and RCA | `f30232f` | Deterministic RCA prefers evidence-backed causes |
| H4 incident correlation | `79ee417` | Bounded grouping with original IDs preserved |
| H5 detection latency optimisation | `bb55aa5` | One detector process; configurable scan tiers |
| H6 fault-lab hardening and regression preparation | `5facfbf` | Independent deadline and dry-run cleanup prepared |
| H7 UI improvements | `f63348f` | Live incident and stored RCA surfaces show cause, recovery and correlation |
| H8 consolidated validation | this report | Local regression complete; review required before deploy |

## Findings from the original evaluation

The live estate was not in a cluster-wide outage. Production detector `0.2.6` left historical telemetry gaps open, attributed `workload_unavailable` to kube-state-metrics, missed several Kubernetes conditions, and produced incomplete RCA.

Measured failures preserved from the baseline:

| Scenario | Independent finding | Production result |
| --- | --- | --- |
| CrashLoop | explicit `exit 1`, CrashLoopBackOff | `pod_restarts`, then `pod_error` and unavailable; condition incidents stayed open |
| Invalid image | Pending ImagePullBackOff | first `pod_pending`; RCA confirmed progress deadline |
| Failed readiness | Running, not Ready | `workload_unavailable` attributed to kube-state-metrics; RCA insufficient |
| OOMKilled | OOMKilled, exit 137 | `pod_restarts` opened; `oom_killed` did not |
| Pending | unmatched node selector | `pod_pending`; deterministic RCA missed Unschedulable |
| CPU throttle | 100% throttle at 0.02 cores | no incident because CPU was below 0.1 |
| Missing dependency | empty Service, timeout, exit 1 | restart/unavailable/`pod_error`; dependency not identified; runtime exceeded 1,800s |
| Application latency | Running, probe timeout | unavailable; readiness timeout not named |
| Cascade | backend CrashLoop; frontend Running | backend restart/unavailable; no correlation; `pod_error` missed in the 30-minute window |
| Healthy control | Running / Ready | remained healthy after the lab command artefact was corrected |

Duplicate incidents were common: a pod condition, an exporter-attributed unavailable incident, and a later identity gap. Fingerprint deduplication did not group those siblings.

## Root cause of each engineering defect

1. **Telemetry-gap lifecycle.** Recovery treated missing samples as “recovery cannot be established”. Retirement was limited and did not cover deleted workloads, obsolete UIDs, completed Jobs or recovered conditions. Identity collection failure was not distinguished from a verified absent resource.
2. **Workload unavailable attribution.** `kube_deployment_status_replicas_unavailable` was stored with kube-state-metrics pod labels, so incidents named `monitoring-kube-state-metrics-6cbbf66fff-srb8c` instead of the Deployment.
3. **OOMKilled detection.** Matching required restart series to share exporter labels with the OOM series. Restarts were aggregated to namespace/pod/container, so the OOM incident never opened.
4. **Image pull and CrashLoop classification.** Pending image-pull pods stayed `pod_pending`. Waiting-reason detection required sustained samples even when the latest reason and restarts already established the fault. Cascade `pod_error` therefore missed the 30-minute window.
5. **Unschedulable and readiness.** Pending detection did not open a dedicated unschedulable finding. Readiness failure was inferred only from Deployment unavailability, then investigated against the exporter pod.
6. **CPU throttling.** The detector required throttle ratio above 0.25 **and** absolute CPU above 0.1. The fault-lab container was fully throttled at 0.02 cores against a 0.02 limit, so the incident never opened. Idle noise was not separately suppressed.
7. **RCA evidence.** Deterministic investigation preferred generic rollout or exit symptoms. It did not confirm unmatched selectors, image-pull waiting reasons, Ready=False probes, or a configured Service with empty endpoints. Dependencies were not extracted from explicit configuration.
8. **Correlation.** Sibling incidents for one workload remained independent. Namespace and time alone were not a safe grouping key, and no bounded identity-based correlator existed.
9. **Detection latency.** Every scan used the five-minute historical collector. Condition detectors also required three samples spanning 600s, so first detection was typically 10–18 minutes.
10. **Fault-lab runtime.** Cleanup depended on operator progress. The missing-dependency scenario ran 3,121 seconds against the 1,800-second limit.

## Implemented corrections

### H1 — Incident lifecycle

`backend/sentinel/lifecycle.py` now distinguishes active monitored resources, deleted workloads, obsolete pod and container UIDs, healthy replacements, completed Jobs, recovered telemetry, genuine exporter or monitoring outages, and unverified inventory.

Resolution still requires two consecutive clean observations. Workload retirement still requires two consecutive absent observations and complete inventory. Identity collection failure fails closed and does not retire. Historical incidents, RCA revisions and audit records stay in place. Completed Jobs use `kube_pod_status_phase{phase="Succeeded"}`. Unavailable recovery matches namespace and Deployment and requires an explicit zero.

No live incident was resolved, retired or rewritten.

### H2 — Resource identity and Kubernetes detection

Queries now aggregate Kubernetes identity:

- unavailable: `max by (namespace,deployment)`
- waiting, OOM, pending, unschedulable, not-ready and succeeded series similarly drop exporter labels

Detectors keep namespace, pod, Deployment, container and reason. Matching no longer requires exporter `instance` labels. Covered conditions: OOMKilled, CrashLoopBackOff, ImagePullBackOff, ErrImagePull, Unschedulable, sustained ContainerCreating, failed readiness, workload unavailable and CPU throttling.

Throttling now requires a configured CPU limit, a sustained throttle ratio above 0.25, and workload activity. Idle containers with CPU below 0.01, utilisation below 0.2 and throttle below 0.9 are ignored. Absolute CPU above 0.1 is no longer required.

### H3 — Evidence collection and RCA

Existing Kubernetes, Prometheus and Loki adapters now collect node selectors, tolerations, taints, Ready state, probe configuration, termination reasons, image-pull events, requests and limits, EndpointSlice relationships, and rollout conditions.

Deterministic RCA prefers image-pull, unmatched scheduling, readiness and configured empty-endpoint dependency evidence over generic exit or ProgressDeadlineExceeded symptoms. Dependencies are taken only from `http(s)` hosts and `*.svc` DNS in env, command or args. RCA reports may include `symptoms`, `contributing_factors` and `underlying_cause`. Unproven causes remain `insufficient_evidence`.

### H4 — Incident correlation

`backend/sentinel/correlation.py` groups open incidents only when they share namespace and pod or Deployment identity and overlap within 1,800 seconds. Same-namespace neighbours with different pods stay separate. The primary incident prefers confirmed RCA, then unschedulable, OOM and pod error. Original IDs and evidence remain. Secondary incidents keep their records and suppress duplicate operator notification.

### H5 — Detection latency

One detector process now runs three configurable tiers:

| Tier | Default | Categories |
| --- | --- | --- |
| Condition | 60s | identity, restarts, OOM, waiting reasons, unavailable, pending, succeeded, unschedulable, not-ready, node and PVC conditions |
| Telemetry | 180s | identity, targets, `pg_up` |
| Trend / baseline | 300s | CPU, memory, disk, network, throttling, PostgreSQL; seven-day baseline unchanged |

The first trend pass is a full scan. Later trend scans refresh historical categories only. Condition scans do not query `container_cpu_usage_seconds_total`. Production ConfigMap `SENTINEL_SCAN_INTERVAL` remains `"300"` because this code is undeployed.

Proposed defaults stay inside the requested ranges: 60s condition checks, 180s telemetry availability, 300s CPU and memory trend analysis, existing bounded seven-day baseline maintenance. They reduce condition latency without raising every historical query.

### H6 — Fault-lab hardening

`backend/sentinel/faultlab_runtime.py` enforces an independent 1,800-second deadline. Cleanup defaults to dry-run and preserves ResourceQuota, LimitRange, NetworkPolicy and Pod Security. The second evaluation catalogue reuses the original scenarios and independent expected outcomes. The fault lab was not redeployed.

### H7 — UI

Live incident detail now shows recovery status, consecutive clean or absent observations, correlation role, primary incident, related IDs and the correlated timeline. Stored investigation shows primary root cause, related symptoms, contributing factors, correlated incidents, affected resources, evidence and advisory next actions. The approved Command Centre was not redesigned. Demo mode still uses demonstration incidents. Failed live requests still do not fall back to simulated data.

## Original failing scenarios and regression coverage

| Original failure | Regression coverage |
| --- | --- |
| Unavailable attributed to kube-state-metrics | `test_faultlab_regression.test_workload_unavailable_uses_deployment_identity_not_exporter_pod`; collector query assertion in `test_collector.test_counter_queries_use_reset_aware_functions` |
| OOMKilled missed | `test_faultlab_regression.test_oomkilled_opens_when_restart_series_lacks_exporter_labels` |
| ImagePullBackOff classified as pending only | `test_faultlab_regression.test_image_pull_pending_also_opens_pod_error` |
| ErrImagePull | `test_faultlab_regression.test_err_image_pull_is_detected` |
| CrashLoop / cascade waiting reason | `test_faultlab_regression.test_crashloop_intermittent_waiting_reason_is_detected` |
| Unschedulable pending | `test_faultlab_regression.test_unschedulable_pending_is_detected`; `test_rca_scenarios.test_unmatched_node_selector_is_confirmed_for_pending_pods` |
| ContainerCreating | `test_faultlab_regression.test_container_creating_requires_sustained_waiting` |
| Failed readiness | `test_faultlab_regression.test_failed_readiness_opens_not_ready_and_unavailable`; `test_rca_scenarios.test_failed_readiness_is_named_from_pod_ready_condition` |
| CPU throttle false negative | `test_faultlab_regression.test_cpu_throttling_detects_small_limit_without_absolute_cpu_floor` |
| Idle throttle noise | `test_faultlab_regression.test_idle_container_throttling_noise_is_ignored` |
| Image pull RCA named progress deadline | `test_rca_scenarios.test_image_pull_is_preferred_over_rollout_deadline` |
| Missing dependency not identified | `test_rca_scenarios.test_missing_dependency_requires_configured_reference_and_empty_endpoints` |
| Deleted / replaced / completed / recovered lifecycle | `test_lifecycle` retirement, recovery, completed-job and preview tests |
| Unrelated namespace correlation | `test_correlation.test_same_namespace_and_time_are_not_enough` |
| Historical query frequency | `test_collector.test_condition_scan_does_not_query_historical_cpu`; `test_scan_intervals` |
| Fault-lab 30-minute overrun | `test_faultlab_runtime.test_deadline_is_independent_of_scenario_progress` |

## Before-and-after local regression results

| Suite | Evaluation baseline `67d8f31` | Hardening H8 |
| --- | --- | --- |
| Backend `python -m unittest discover -s tests -q` | 269 OK, 4 skipped | 303 OK, 4 skipped |
| Extended cache compaction `SENTINEL_EXTENDED_REGRESSION=1` | required for collector changes | 8 OK; 14-day peak 105,591 samples per category, 211,182 total |
| Frontend `npm run build` | required | passed |
| Frontend `npm run test` | required | 32 files, 102 tests passed |
| Gateway unittest | required | 15 OK |
| Playwright `npm run test:e2e` | required | 19 passed, 6 skipped live-cluster tests |

The skipped Playwright tests need `SENTINEL_LIVE_E2E=1` or an authorised live session. They were not run. Demo Command Centre, live mocked Command Centre, incidents, Copilot, workflows and login passed. Browser review confirmed the demo Command Centre heading `Operations command centre` and demonstration incident `INC-2041` remain intact. Live mocked incident detail showed recovery status, correlation and primary root cause.

## Incident reconciliation preview

A fresh read-only preview used the live open-incident population and kubectl inventory. No incident row was updated. All 830 open incidents remained open.

Captured at `1798190545.5837996`. Inventory: 164 pods, 7 Jobs, 0 CronJobs, 158 Running, 6 Succeeded. The six Succeeded Velero Jobs had no matching open incidents.

| Preview class | Count |
| --- | --- |
| Open incidents | 830 |
| Telemetry gaps | 809 |
| `retire_missing_workload` | 449 |
| `retire_obsolete_pod_uid` | 70 |
| `retire_obsolete_container_id` | 137 |
| `resolve_condition_recovered_on_present_workload` | 137 |
| `resolve_if_replacement_series_healthy` | 25 |
| `keep_open_currently_detected` | 1 |
| `keep_open_condition_on_present_workload` | 2 |
| `review_node_or_exporter_stale_gap` | 5 |
| `not_telemetry_gap` | 4 |

The currently detected gap is the Sentinel frontend identity series. The two kept-open unavailable incidents are stale `sentinel` Deployment records still attributed to kube-state-metrics because production still runs detector `0.2.6`. Five node or exporter gaps remain for review. Four non-gap rows are collection failures.

Bulk apply remains forbidden until a separate approval.

## Performance impact

Local tests show the intended query split: a condition scan issues Kubernetes waiting-reason queries and does not issue historical CPU usage queries. Historical baseline collection stays on the existing 300-second / seven-day schedule. Cache compaction remained within budget in the 14-day and 79-hour simulations.

Live Kubernetes API usage, Prometheus query volume, detector CPU and memory were not measured. That measurement requires an approved detector deployment. Until then, production continues to scan every 300 seconds.

Expected effect after a later approved deploy:

- Condition detection can observe Kubernetes state every 60 seconds instead of 300 seconds.
- The existing three-sample / 600-second confirmation window still applies, so first confirmed detection should fall rather than disappear.
- Historical CPU and memory queries stay on the trend interval.
- One process and one replica remain. No second detector was added.

## Security assessment

- Infrastructure access remains read-only. No remediation executor was added.
- Grok remains disabled in backend defaults and the production ConfigMap.
- LiteLLM remains the production investigation path. No additional paid model evaluation ran.
- Frontend defaults remain `SERVICE_MODE=demo` and `LIVE_API_ENABLED=false`.
- No API token, database URL, kubeconfig or model key was added to browser storage or the frontend bundle.
- Correlation and RCA stay advisory. `executed_actions` stays empty.
- Fault-lab cleanup preserves quota, restricted Pod Security and NetworkPolicy, and defaults to dry-run.
- Live incident reads still fail closed. Simulated payloads are not substituted.
- Production NetworkPolicy, RBAC, images and ConfigMaps were not changed.

## Second fault-lab evaluation plan

Do not deploy the fault lab until this hardening review is approved.

When approved:

1. Deploy the reviewed detector and console only after a separate release approval.
2. Recreate `sentinel-fault-lab` with restricted PSS, quota, LimitRange and default-deny.
3. Reuse the original scenarios and independent expected outcomes in `backend/sentinel/evaluation_faultlab.py`.
4. Enforce the independent 1,800-second deadline and automatic scenario cleanup.
5. Keep Grok disabled unless Stage G is separately approved.
6. Measure detection recall and false positives, detection latency, resource attribution, root-cause accuracy, incident deduplication, recovery latency, resolution and retirement, evidence completeness, and AI contribution beyond deterministic results.
7. Capture a new evidence snapshot. Do not rewrite the `67d8f31` baseline.
8. Delete scenario workloads at the deadline. Preserve historical incidents.

Healthy control must open no incident. CPU throttle must open without an absolute CPU floor. Unavailable incidents must name the failing Deployment. Image pull, unschedulable, readiness and missing-dependency RCA must cite the corresponding evidence. Cascade incidents must correlate without merging unrelated namespace neighbours.

## Proposed release versions

These versions are proposals only. They are not built or deployed.

| Component | Current production | Proposed after review |
| --- | --- | --- |
| Backend | `0.2.6` | `0.2.7` |
| Frontend | `1.8.2` | `1.8.3` |
| Gateway | `0.1.4` | `0.1.4` unchanged |

The frontend proposal covers live incident and stored RCA presentation. The gateway contract did not change. ConfigMap additions, if approved later, would be `SENTINEL_CONDITION_SCAN_INTERVAL=60` and `SENTINEL_TELEMETRY_SCAN_INTERVAL=180`, leaving `SENTINEL_SCAN_INTERVAL=300`.

## Deployment and rollback procedures

Do not deploy from this report.

If a later review approves release:

1. Build backend `0.2.7` and frontend `1.8.3` from the reviewed checkpoint.
2. Keep gateway `0.1.4`.
3. Keep `SENTINEL_LAB_GROK_ENABLED=false`.
4. Keep investigation writes advisory and analysis POST disabled unless separately approved.
5. Deploy backend first, then frontend. Do not apply bulk lifecycle changes in the same change.
6. After the detector is healthy, generate a new read-only reconciliation preview. Apply retirement or resolution only with a separate approval.
7. Run the second fault-lab evaluation only after that detector deploy is accepted.

Rollback:

1. Restore backend image `sentinel:0.2.6@sha256:db30cc7e6b42ecfc2a712146d45861993e60a11c32e48b0e59df6c6d0f30b4fe`.
2. Restore frontend image `sentinel-frontend:1.8.2@sha256:8aab92e843b17886f2c10e8c508541322ab76a078ce4a9d55c926886587b958f`.
3. Leave gateway `0.1.4`.
4. Restore ConfigMap scan settings to `SENTINEL_SCAN_INTERVAL=300` if the new interval keys were added.
5. Do not rewrite incident history. Correlation fields on stored incidents are additive and can remain unread by `0.2.6`.

## Remaining limitations

- Production still runs detector `0.2.6` and frontend `1.8.2`. Hardening is local.
- 830 open incidents, including historical gaps and leftover fault-lab records, remain unchanged.
- Stale unavailable incidents remain attributed to kube-state-metrics until the corrected detector is deployed and a later approved reconciliation runs.
- Live detection latency, API volume and detector resource use are unmeasured.
- Correlation groups shared workload identity. It does not infer a frontend-to-backend dependency unless investigation evidence already established that relationship.
- Application latency still has no dedicated detector, matching the original catalogue.
- Cascade frontend symptoms remain invisible to detection when the frontend stays Running and Ready.
- Grok comparison on the preserved snapshots still needs separate data-handling approval.
- Live Prometheus browser validation remains outstanding.
- The second fault-lab evaluation is prepared and not executed.

Stop for review. Do not deploy detector, lifecycle, console or fault-lab changes, and do not bulk-reconcile incidents, until that review is approved.
