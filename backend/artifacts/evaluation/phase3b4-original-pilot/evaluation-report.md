# Sentinel investigation evaluation

Mode: `cursor_pilot`
LiteLLM enabled: `False`
Measured baseline: 1 passed, 0 failed, 0 skipped.
No acceptance threshold is applied in this baseline.

| Scenario | Family | Mode | Expected | Actual | Score | Result | Failure reason |
| --- | --- | --- | --- | --- | --- | --- | --- |
| cursor-memory-growth-not-leak-r1-memory_growth | memory_growth | llm_assisted | insufficient_evidence | insufficient_evidence | 1.0 | pass |  |
| | evidence | | | | | | {"rca": {"schema_version": "0.2.0", "incident_summary": "Persistent memory growth; a leak is a hypothesis requiring allocation and workload evidence.", "affected_resources": [{"namespace": "cert-manager", "pod": "crashloop-demo", "container": "crashloop-demo", "cluster": "aurowise"}], "related_resources": [{"kind": "Pod", "namespace": "cert-manager", "name": "crashloop-demo", "uid": "demo-pod-uid"… |

No failed scenarios in this run.
