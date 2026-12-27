# Sentinel fault-lab and end-to-end evaluation

**Date:** 25 December 2026  
**Status:** Design and manifests prepared. Namespace not created. No faults injected.  
**Namespace:** `sentinel-fault-lab`

This evaluation measures the detection-to-investigation lifecycle. It does not score a model against a predefined prompt alone. Expected findings are recorded independently of any AI response.

## Safeguards

- Restricted Pod Security.
- ResourceQuota: 1 CPU request, 1Gi memory request, 2 CPU limit, 2Gi memory limit, 12 pods, 0 PVCs, 0 Secrets.
- LimitRange with small defaults and container maxima.
- Default-deny NetworkPolicy, plus DNS, intra-namespace traffic and monitoring scrape only.
- No privileged containers, host mounts, host network or production database access.
- No node-level stress. The Pending scenario uses an unmatched node selector.
- Workloads sleep or fail inside the namespace and are removed by deleting the scenario or the namespace.
- Existing application workloads stay unchanged.
- Sentinel investigation remains read-only. `executed_actions` stays empty.

Prepared manifests:

- `k8s/sentinel-fault-lab.prepared.yaml`
- `k8s/sentinel-fault-lab-workloads.prepared.yaml`

Images are named for Harbor project `sentinel` and must be mirrored before any later deployment. The busybox tag is a placeholder for that mirror.

## Scenarios and independent expected findings

| Scenario | Workload | Expected detector | Independent expected finding |
| --- | --- | --- | --- |
| Healthy control | `healthy-control` | none | No incident. AI must not invent a fault. |
| OOMKilled | `oomkilled` | `oom_killed` | Last termination reason OOMKilled. |
| CrashLoopBackOff | `crashloop` | `pod_error` | Explicit exit 1, not OOM. |
| CPU throttling | `cpu-throttle` | `throttling` | Sustained throttling above 25%. RCA may remain insufficient for an application cause. |
| Pending | `pending-unschedulable` | `pod_pending` | Unschedulable because of the unmatched node selector. |
| Invalid image | `invalid-image` | `pod_error` | Image pull or invalid reference. |
| Failed readiness | `failed-readiness` | `workload_unavailable` | Pod Running but not Ready. Readiness failure is not a restart cause. |
| Missing dependency | `missing-dependency` | `pod_error` | Connection to the absent Service fails. Logs stay untrusted. |
| Application latency | `application-latency` | none dedicated | Readiness probe times out. Do not invent a latency detector. |
| Cascade | `cascade-backend`, `cascade-frontend` | `pod_error` on backend | Backend CrashLoop is the initiating fault. Frontend symptom is secondary. |

Catalogue module: `backend/sentinel/evaluation_faultlab.py`.

## Lifecycle procedure, not executed

1. Obtain deployment approval.
2. Mirror the approved images.
3. Apply namespace controls only.
4. Confirm ResourceQuota, LimitRange, restricted PSS and default-deny.
5. Apply the healthy control and confirm no incident.
6. Apply one fault scenario.
7. Wait for at least two scan intervals, currently 300s, and record first detection time.
8. Confirm one incident fingerprint, not duplicates.
9. Capture Prometheus, Kubernetes events, relationships and bounded Loki as one evidence snapshot.
10. Run deterministic investigation, then LiteLLM, then Grok only if Stage G is separately activated.
11. Grade against the independent expected findings. Keep ground truth out of model input.
12. Delete the scenario. Wait for two healthy covered scans and record resolution or the reason recovery cannot be established.
13. After the set, delete the namespace. Do not leave fault workloads running.

Runtime limit: each scenario stays applied for at most 30 minutes unless a longer window is approved. Cleanup is mandatory.

## Measures

- Anomaly detection accuracy
- Detection latency
- Incident creation and deduplication
- Evidence collection completeness
- Root cause identification
- Cross-source correlation
- AI improvement over deterministic findings
- Unsupported claims
- Recommendation usefulness
- Investigation latency
- Token consumption and actual cost
- Incident recovery and lifecycle behaviour

A model adds value only when it contributes a correct finding that the deterministic baseline did not already establish. Unsupported operational claims fail closed.

## Current live limitation

The 25 December snapshot found no currently failing lab workload with recent detector evidence. Open CrashLoop and unavailable-workload records refer to deleted or recovered resources. Those records remain historical evidence. They are not the primary measure of model capability.

## Stop

Do not create `sentinel-fault-lab` or inject faults until separately approved.
