# Sentinel real-world evaluation report

**Date:** 25 December 2026  
**Status:** Evaluation complete. Stop for review.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`  
**Production images unchanged:** frontend `1.8.2`, gateway `0.1.4`, backend `0.2.6`  
**Lifecycle implementation checkpoint:** `d37e909` (local, not deployed)  
**Grok:** disabled. `SENTINEL_LAB_GROK_ENABLED=false`. Kubernetes Grok was not activated.

This baseline measured the live production detector and investigation path. Detector code was not changed during the evaluation. Live incidents were not bulk-resolved, retired or rewritten. Autonomous remediation stayed disabled. `executed_actions` remained empty.

## Scope and controls

| Control | Result |
| --- | --- |
| Production detector deploy | not performed |
| Bulk incident reconciliation | not performed |
| Fault-lab isolation | restricted PSS, quota, default-deny, DNS only plus monitoring |
| Scenario runtime limit | 30 minutes, except the recorded missing-dependency violation |
| Investigation writes | operator-triggered, advisory |
| LiteLLM | bounded live investigate path only |
| Grok / Cursor SDK on live snapshots | not used |
| Cleanup | namespace, Harbor pull robot, Stage F AD users, Prometheus port-forward and temporary credentials removed |

## Telemetry-gap RCA

The starting live snapshot had 812 open incidents and 803 telemetry gaps. Inventory at that time showed current pods, completed Jobs and no CronJobs. The gaps were mostly stale lifecycle leftovers, not a live estate outage.

Observed leftover classes:

- deleted or replaced pods whose identity series disappeared
- completed Jobs, including Velero jobs
- container UID or `container_id` changes after restart or replacement
- normal rollouts that left the previous identity behind
- condition series that recovered to zero while the incident stayed open
- temporarily missing or stale Prometheus samples
- a small set of node or exporter gaps that still need review
- genuine currently detected gaps, including Keycloak identity UID churn and one Sentinel frontend identity gap

Production recovery treated missing samples as “recovery cannot be established” and left the incidents open. Retirement was not applied to these obsolete identities.

## Lifecycle correction preview

Lifecycle handling exists locally at `d37e909` and was not deployed. A read-only preview was refreshed during the fault-lab run. Bulk changes were not applied.

Baseline preview, 813 open / 804 gaps:

| Preview class | Count |
| --- | --- |
| `retire_missing_workload` | 430 |
| `retire_obsolete_container_id` | 137 |
| `resolve_condition_recovered_on_present_workload` | 137 |
| `retire_obsolete_pod_uid` | 67 |
| `resolve_if_replacement_series_healthy` | 25 |
| `review_node_or_exporter_stale_gap` | 5 |
| `keep_open_until_lifecycle_deploy` | 2 |
| `keep_open_currently_detected` | 1 |
| not a telemetry gap | 9 |

Later preview at 08:08 UTC, 827 open / 808 gaps, after fault-lab incidents had been created:

| Preview class | Count |
| --- | --- |
| `retire_missing_workload` | 433 |
| `retire_obsolete_container_id` | 137 |
| `resolve_condition_recovered_on_present_workload` | 137 |
| `retire_obsolete_pod_uid` | 69 |
| `resolve_if_replacement_series_healthy` | 25 |
| `review_node_or_exporter_stale_gap` | 5 |
| `keep_open_currently_detected` | 2 |
| not a telemetry gap | 19 |

The extra non-gap rows are the live fault-lab condition and restart incidents. Corrected logic would still retire or resolve most historical gaps. Those corrections remain undeployed pending review.

## Fault-lab isolation and resources

Namespace `sentinel-fault-lab` ran with restricted Pod Security, ResourceQuota, LimitRange and default-deny NetworkPolicy. Workloads ran as UID 65534, non-root, no privilege escalation, read-only root, all capabilities dropped, no host mounts.

Verified during the run:

- DNS to `kubernetes.default.svc.cluster.local` succeeded
- HTTPS to the Kubernetes API timed out
- external HTTP timed out
- quota held: typically 1–3 pods, well below 12
- Harbor pull used a pull-only robot and digest-pinned busybox
- existing application namespaces were not modified

The live namespace label remained `sentinel.aurowise.com/apply=false` because the namespace object was not reapplied after the Git label change. Enforcement labels and policies were present.

Healthy-control originally used `sleep 3600` and later restarted after a clean exit. The live command was patched to `sleep 86400`. That restart was a lab artefact, not a Sentinel miss. After the first two healthy scans, no healthy-control incident was opened.

## Scenario results

Scan interval is 300s. Condition detectors require three samples spanning 600s. Detection latency is therefore usually 10–18 minutes.

| Scenario | Independent finding | Detection | Latency | RCA | Recovery |
| --- | --- | --- | --- | --- | --- |
| Healthy control | Running / Ready, no fault | none | n/a | n/a | remained healthy |
| CrashLoop | explicit `exit 1`, CrashLoopBackOff | `pod_restarts`, then `pod_error` and `workload_unavailable` | ~9 min / ~14 min | deterministic confirmed exit 1 | condition incidents stayed open; identity gap opened |
| Invalid image | Pending ImagePullBackOff | first `pod_pending` and unavailable; `pod_error` after delete | ~14 min / ~24 min | confirmed progress deadline, not ImagePullBackOff | stayed open; gap opened |
| Failed readiness | Running, not Ready, probe refused | `workload_unavailable` | ~18 min | insufficient evidence; looked up kube-state-metrics pod | stayed open |
| OOMKilled | OOMKilled, exit 137 | `pod_restarts`, not `oom_killed` | ~7 min | deterministic confirmed OOMKilled from previous termination | restart incident resolved after the 1-hour window |
| Pending | unmatched node selector, FailedScheduling | `pod_pending` | ~16 min | deterministic missed Unschedulable; LiteLLM named selector/taint mismatch | stayed open after delete |
| CPU throttle | throttle 100%, CPU 0.02 cores | none | n/a | not investigated; no incident | false negative |
| Missing dependency | empty Service, wget timeout, exit 1 | `pod_restarts`, unavailable, then `pod_error` | ~8 / ~13 / ~18 min | probable or insufficient exit 1; dependency not identified | stayed open; **runtime-limit violation** |
| Application latency | Running, not Ready, probe timeout 2s | `workload_unavailable`; no latency detector | ~15 min | insufficient evidence; readiness timeout not named | recovery incomplete at the 30-minute deadline; incident stayed open |
| Cascade | backend CrashLoop exit 1; frontend Running and logged backend-unavailable | backend `pod_restarts` and unavailable; no frontend incident; **no `pod_error` in the 30-minute window** | ~10 / ~15 min | backend confirmed explicit exit 1; cascade relationship not identified | deleted at deadline; recovery observation incomplete |

### Duplicate and correlated incidents

Each fault typically opened more than one incident:

- pod condition or restart on the failing pod
- `workload_unavailable` attributed to `monitoring-kube-state-metrics-...`
- later `telemetry_gap` for the same pod, sometimes while the pod was still present

Fingerprint dedup prevented exact duplicates of the same series. It did not correlate the sibling incidents into one fault.

### Resource attribution

`kube_deployment_status_replicas_unavailable` series carry kube-state-metrics pod labels. Sentinel stored `workload_unavailable` incidents against `monitoring-kube-state-metrics-6cbbf66fff-srb8c` rather than the failing workload. Investigation then collected evidence for the exporter pod. Failed-readiness, application-latency and cascade unavailable RCAs all showed this path. Console screenshots record the same attribution.

### RCA accuracy

Confirmed and useful:

- CrashLoop explicit exit 1
- OOMKilled previous termination, even though the detector category was `pod_restarts`
- Cascade backend explicit exit 1

Incorrect or incomplete:

- Invalid image confirmed a progress deadline and did not identify ImagePullBackOff
- Pending deterministic RCA stayed insufficient despite Unschedulable evidence
- Failed readiness and application latency stayed insufficient and inspected the exporter pod
- Missing dependency never identified the absent Service; post-delete reinvestigation lost the remaining container evidence
- LiteLLM improved the Pending hypothesis, then left diagnosis status `insufficient_evidence`
- LiteLLM on failed-readiness claimed pod absence
- No model execution occurred; recommendations stayed advisory

### Runtime-limit violation

`missing-dependency` was applied at 07:14:28 UTC and deleted at 08:06:29 UTC. Runtime was 3,121 seconds against the approved 1,800-second limit, 1,321 seconds overdue. Evidence was captured first, then the workload was deleted immediately. Later scenarios were deleted at or before their deadlines. Cascade `pod_error` detection and post-delete recovery for latency and cascade were recorded as incomplete rather than extending runtime.

## Model comparison

| Path | Result |
| --- | --- |
| Deterministic | Strong when Kubernetes termination or explicit exit evidence is present. Weak for scheduling, probes, image pull, dependency and exporter-attributed unavailable incidents. |
| LiteLLM Flash-Lite | Added a correct Pending scheduling hypothesis. Did not repair exporter attribution, readiness, latency or dependency RCA. Token use on measured calls was about 2.2k–3.5k. |
| Grok 4.7 | Preferred experimental model, still disabled. Local Cursor SDK evaluation remains synthetic-fixture only and requires `SENTINEL_EVAL_CURSOR=1` plus `SENTINEL_EVAL_CURSOR_APPROVE=1`. Live fault-lab snapshots were not sent. Kubernetes Grok stayed off because server-side SDK authorisation, billing and data-handling remain unresolved. |

Redacted RCA summaries were preserved outside Git for a later approved Grok evaluation. They were not submitted to an external model in this run.

## False positives, false negatives and recovery

False negatives:

- CPU throttling: independent throttle ratio was 100% and CPU usage was 0.02 cores. The throttling detector also requires CPU > 0.1, so no incident opened. CPU saturation also did not open.
- OOMKilled: `oom_killed` did not open. `pod_restarts` did.
- Cascade: `pod_error` did not open within 30 minutes, although CrashLoopBackOff was present in Prometheus.
- Application latency: no dedicated detector, which matches the catalogue, but readiness timeout was not identified in RCA.
- Cascade frontend: no symptom incident, which is consistent with a Running/Ready frontend, but the dependency failure was invisible to detection.

False or misleading positives / attribution:

- ImagePullBackOff first classified as `pod_pending`
- `workload_unavailable` attributed to kube-state-metrics
- identity `telemetry_gap` opened for CrashLoop pods that still existed

Recovery:

- Condition incidents for deleted CrashLoop, invalid-image, readiness, pending, missing-dependency, latency and cascade workloads stayed open
- `pod_restarts` incidents resolved only after the one-hour restart window expired
- Production detector did not retire deleted-pod incidents

## Evidence, screenshots and tests

Console screenshots:

- `docs/screenshots/real-world-eval/command-centre-dark-1440.png`
- `docs/screenshots/real-world-eval/incidents-dark-1440.png`
- `docs/screenshots/real-world-eval/incidents-cascade-filter-dark-1440.png`
- `docs/screenshots/real-world-eval/incident-cascade-backend-dark-1440.png`
- `docs/screenshots/real-world-eval/incident-cascade-unavailable-dark-1440.png`
- `docs/screenshots/real-world-eval/incident-application-latency-dark-1440.png`
- `docs/screenshots/real-world-eval/incident-pending-dark-1440.png`

Backend validation after the evaluation: `python -m unittest discover -s tests -q` from `backend/`, 269 OK, 4 skipped.

## Cleanup and post-check

- `sentinel-fault-lab` deleted
- Harbor pull robot `robot$sentinel+faultlab-busybox-pull` revoked
- Stage F AD users `stagef-viewer`, `stagef-operator` and `stagef-admin` deleted
- Temporary credential files removed
- Prometheus port-forward on `127.0.0.1:19090` stopped
- Sentinel frontend, gateway and backend remained Ready
- Keycloak remained Ready
- Production images unchanged
- Grok remained disabled

Open fault-lab incidents remain in the Sentinel database as historical evaluation evidence. They were not bulk-closed.

## Prioritised engineering backlog

1. **Telemetry-gap lifecycle correction.** Deploy reviewed lifecycle handling so missing workloads, obsolete UIDs and recovered conditions do not remain open. Keep genuine collection failures open. Do not bulk-apply until reviewed.
2. **Incorrect kube-state-metrics resource attribution.** Map `kube_deployment_status_replicas_unavailable` to the labelled Deployment and its pods, not the exporter pod.
3. **OOMKilled detection.** Open `oom_killed` when last termination is OOMKilled, even if the first live signal is restart count. Keep restart and OOM incidents correlated.
4. **CPU throttling false negatives.** The 0.1 CPU floor hides throttling on small limits. Evaluate a limit-aware rule using throttle ratio and saturation against the configured limit.
5. **ImagePullBackOff classification.** Treat Pending image-pull waiting reasons as image errors, and collect waiting-reason evidence before the pod disappears.
6. **Unschedulable pod diagnosis.** Use PodScheduled / FailedScheduling evidence in deterministic RCA so Pending incidents can confirm an unmatched selector.
7. **Dependency-aware RCA.** Use Service, EndpointSlice and bounded untrusted logs to identify an absent dependency instead of stopping at exit 1.
8. **Incident correlation and deduplication.** Group restart, waiting-reason, unavailable and gap incidents for the same workload and time window.
9. **Detection frequency optimisation.** Keep the 10-minute condition window, but measure whether a shorter scan or earlier first-sample path can reduce 15–18 minute detection without increasing noise.
10. **Recovery and retirement behaviour.** Resolve or retire incidents after verified deletion or replacement, preserve RCA history, and do not open identity gaps for pods that are still present.

## Remaining limitations

- Production still runs backend `0.2.6` without the local lifecycle patch.
- Historical gaps and fault-lab incidents remain open.
- Grok comparison on these snapshots still needs separate data-handling approval.
- Cascade `pod_error` and some recovery observations were cut off by the 30-minute window.
- Missing-dependency exceeded that window before cleanup.

Stop for review. Do not deploy detector or lifecycle changes, and do not bulk-reconcile incidents, until that review is approved.
