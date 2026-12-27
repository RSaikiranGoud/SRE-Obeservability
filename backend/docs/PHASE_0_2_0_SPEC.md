# Codex Task: Build Sentinel AI SRE v0.2.0 — Context-Aware Root Cause Analysis Engine

## Objective

Upgrade the existing Aurowise Sentinel AI SRE Agent from anomaly detection with generic AI recommendations into an intelligent, evidence-driven SRE investigation platform.

**Sentinel must investigate incidents like an experienced Senior Site Reliability Engineer.**

It should automatically collect relevant infrastructure evidence, correlate metrics, Kubernetes objects, events, logs and dependencies, then use the existing LiteLLM/Gemini integration to identify the most likely root cause and recommend actionable remediation.

Do not rebuild Sentinel. Inspect the existing repository, architecture, APIs, configuration, database schema and tests before making changes.

Preserve all working functionality from v0.1.1, particularly Calico interface retirement detection.

## 1. Existing Environment

Reuse the following infrastructure:

- Kubernetes cluster: `aurowise`, three control-plane nodes and three worker nodes.
- Sentinel namespace: `sentinel-ai-sre`.
- Prometheus: existing `monitoring` namespace deployment.
- Alertmanager: existing monitoring stack.
- Loki: existing `logging` namespace deployment.
- LiteLLM: `litellm.ai-platform.svc:4000/v1`.
- AI model: existing configured Gemini model, currently `gemini/gemini-3.5-flash-lite`.
- PostgreSQL: existing CNPG cluster and dedicated Sentinel database.
- Container registry: existing private Harbor registry.

Do not create duplicate observability infrastructure, PostgreSQL clusters or model gateways.

## 2. Implement Kubernetes Resource Relationship Discovery

When an anomaly is detected, identify the affected resource and discover its ownership and dependencies.

Support the following relationships where applicable:

Pod → ReplicaSet → Deployment

Pod → StatefulSet / DaemonSet / Job / CronJob

Deployment → Pods → Services → EndpointSlices → Ingress / Gateway routes

Pod → Node → PVC → PV → StorageClass

Identify relevant ConfigMap references, Secret references, service accounts, probes, image configuration and resource limits.

Do not retrieve Secret contents.

Correctly handle resources that do not have a Deployment, Service or Ingress. Absence alone must not be classified as a problem.

## 3. Implement Scenario-Specific Investigation Collectors

Build reusable, read-only evidence collectors.

### CrashLoopBackOff / Pod Restarts

Collect:

- Pod and container states
- Current waiting reason
- Previous termination reason and exit code
- Restart count
- Container command, arguments and image
- Readiness/liveness/startup probe configuration
- Kubernetes events
- Previous container logs, when enabled
- CPU and memory metrics around the failure
- Deployment configuration and recent rollout changes

Differentiate intentional exit, application failure, OOMKilled, probe failure and dependency failure.

### Deployment Failures

Investigate:

- Desired versus available replicas
- Deployment conditions
- ReplicaSet and pod status
- Failed readiness probes
- Recent rollout changes
- Configuration changes when reliable history is available
- Related application logs and resource metrics

### Service and Networking Failures

Investigate:

- Service selectors
- Service and container port mapping
- EndpointSlices and backend readiness
- NetworkPolicy rules
- Ingress/Gateway configuration
- Ingress-controller logs and metrics
- DNS information and available connectivity evidence

Do not claim a network path has been tested unless an actual permitted test was performed.

### OOM and Memory Problems

Investigate:

- Last termination reason
- Memory requests and limits
- Container and node memory usage
- Historical memory growth
- Working-set trends
- Node memory pressure
- Relevant application logs

Differentiate confirmed OOMKills from possible memory leaks.

### CPU and Performance Problems

Investigate:

- Current CPU usage
- CPU requests and limits
- Throttling
- Historical baseline
- Workload changes
- Node saturation
- Related latency and error metrics when available

### Storage Problems

Investigate:

- PVC/PV state
- Volume attachment events
- StorageClass
- Filesystem capacity and utilization
- CSI and Longhorn health signals when available

### Database and Application Dependency Failures

Investigate:

- Application error logs
- Dependency service availability
- DNS and endpoint status
- PostgreSQL connection counts and saturation when metrics are available
- Network and latency metrics

Report unavailable metrics explicitly rather than inventing measurements.

## 4. Implement a Context-Aware Investigation Orchestrator

Do not collect every possible resource for every incident.

Create an investigation workflow:

1. Detect anomaly.
2. Identify the affected resource.
3. Determine the incident scenario.
4. Discover relevant resource relationships.
5. Select appropriate evidence collectors.
6. Retrieve timestamp-aligned metrics, events and logs.
7. Normalize and correlate evidence.
8. Pass a structured evidence package to the AI model.
9. Validate the model's conclusions against the supplied evidence.
10. Persist the investigation and return an actionable RCA report.

Support a bounded second investigation pass when the model identifies a specific missing piece of evidence.

The model must only be able to request approved read-only evidence collection operations. It must never execute arbitrary generated commands.

Apply investigation timeouts, rate limits, log-size limits and model-call budgets.

Deduplicate related incidents and reuse cached evidence where appropriate.

## 5. Improve AI Root Cause Analysis

The model should receive structured facts rather than only an anomaly summary.

The response must include:

- Incident summary
- Affected resources
- Observed impact
- Most likely root cause
- Supporting evidence with timestamps and resource references
- Alternative hypotheses
- Root-cause confidence
- Missing evidence and uncertainty
- Recommended diagnostic actions
- Recommended remediation
- Verification steps after remediation
- Whether the diagnosis is confirmed or provisional

Distinguish:

- Confirmed root cause
- Probable root cause
- Insufficient evidence

Never treat missing telemetry as proof of an infrastructure failure.

Never recommend restarting collectors, increasing memory limits, changing probes, modifying NetworkPolicies or rolling back deployments without supporting evidence.

Avoid generic remediation recommendations.

## 6. Improve Incident Lifecycle

Preserve the incident lifecycle functionality from v0.1.1.

Support:

- Open incidents
- Resolved incidents
- Retired resources
- Historical evidence
- Investigation revisions
- Diagnosis supersession
- Deduplication by stable resource identity

Never mark an incident resolved solely because metrics disappeared.

Preserve the existing Calico interface lifecycle fix.

## 7. Secure Read-Only Access

Phase 1 must remain strictly read-only.

Extend Kubernetes RBAC only for required resources and subresources.

Support read-only access to relevant pod logs where explicitly enabled.

Never grant permissions to modify Deployments, Pods, Secrets, Services or infrastructure.

Do not grant `pods/exec`, cluster-admin or arbitrary command execution permissions.

Redact tokens, passwords, authorization headers, environment secrets and sensitive log content before sending evidence to LiteLLM.

Avoid sending unrestricted Kubernetes YAML or complete logs to the model.

Use bounded, structured evidence.

## 8. API and Storage

Preserve the existing Sentinel endpoints.

Extend the existing incident details to expose investigation evidence and structured RCA results.

Add investigation-specific APIs only where needed, such as:

- `GET /api/v1/incidents/{id}/investigation`
- `POST /api/v1/incidents/{id}/investigate`

Use existing authentication.

Persist evidence references, timestamps, model outputs, investigation status and RCA revisions in the existing Sentinel PostgreSQL database.

Use backward-compatible schema migrations.

## 9. Validation Matrix

Build automated tests for at least:

1. CrashLoopBackOff caused by explicit application exit.
2. OOMKilled container.
3. ImagePullBackOff.
4. Pending pod due to insufficient resources.
5. Failed liveness or readiness probe.
6. Deployment rollout failure.
7. Service without ready endpoints.
8. Ingress/backend routing failure.
9. PVC mount failure.
10. Node pressure or NotReady.
11. CPU spike relative to historical baseline.
12. Sustained memory growth.
13. Database connection failure.
14. Missing or stale telemetry.
15. Normal Calico interface retirement.
16. Missing logs or unavailable metrics.
17. Noisy or unrelated evidence.
18. Insufficient evidence for RCA.

For each scenario, validate resource discovery, evidence collection, detection accuracy, diagnosis, uncertainty, recommendations, and incident lifecycle.

Avoid tests that only check HTTP 200 responses.

## 10. Mandatory Existing CrashLoop Test Case

The existing live test pod is:

- Namespace: `cert-manager`
- Pod: `crashloop-demo`
- Node: `k8s-worker03`
- Image: `busybox:1.36.1`
- Startup command: `sh -c "echo 'Intentional crash test'; exit 1"`
- Termination exit code: `1`
- Waiting reason: `CrashLoopBackOff`
- Previous logs: `Intentional crash test`

Sentinel v0.1.1 detected the restart loop but could not identify the precise reason.

Expected v0.2.0 root cause:

"The container explicitly exits with code 1 because its configured startup command executes `exit 1`. Kubernetes repeatedly restarts the container, causing CrashLoopBackOff."

Expected recommendation:

"Remove the intentional failing command if the workload should run, or remove the test pod after completing validation."

The investigation must not recommend changing probes, increasing memory, restarting monitoring agents or changing networking settings without evidence.

## 11. Implementation Requirements

- Reuse existing project modules and conventions.
- Keep changes modular and testable.
- Preserve five-minute scans and seven-day historical analysis.
- Maintain the existing LiteLLM cost controls.
- Prefer deterministic evidence collection before model inference.
- Validate evidence references used in AI-generated diagnoses.
- Handle missing data and API failures gracefully.
- Preserve compatibility with current incident records.
- Avoid disruption to existing lab workloads.

## 12. Deliverables

Provide:

1. Architecture changes and affected files.
2. Implementation of collectors, correlation logic and RCA orchestration.
3. Required minimal RBAC changes.
4. Database migration details.
5. Automated test results and coverage.
6. Real evidence-backed RCA output for `crashloop-demo`.
7. Known limitations and unsupported scenarios.
8. Build and deployment instructions.
9. Rollback procedure.

First inspect the existing project and create an implementation plan. Then implement the changes, run the tests and report the results.

**Do not deploy to the live Kubernetes cluster without my explicit approval.**

## Final Success Criteria

Sentinel must evolve from:

"Pod is restarting. Check logs and probes."

To:

"Pod crashloop-demo in cert-manager is restarting because its startup command deliberately exits with code 1. This is confirmed by its container configuration, exit code and previous logs. Here is the recommended corrective action and the evidence supporting it."

Implement this capability generically, not as a hardcoded special case for the test pod.