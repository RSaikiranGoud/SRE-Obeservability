# Codex Task: Build Aurowise Sentinel AI SRE Agent — Phase 1

## Objective

Implement a production-quality, extensible AI SRE agent for the existing private Aurowise home lab.

The agent must proactively detect infrastructure health issues, analyse historical Prometheus metrics, identify anomalies, investigate probable root causes, and recommend detailed remediation procedures.

**Phase 1 is strictly read-only. Do not implement or execute remediation actions.**

## Existing Infrastructure

- Proxmox-based private home lab
- Kubernetes cluster: 3 control-plane nodes, 3 workers
- Existing LiteLLM gateway in `ai-platform`
- Existing CNPG PostgreSQL cluster `postgresql-cluster` in namespace `postgresql`
- Harbor registry: `harbor.k8s.ad.aurowise.com`
- Existing Prometheus/Thanos installation to be discovered
- Existing Gemini model through LiteLLM; use configured model and gateway environment variables, not hardcoded credentials

Keep Sentinel separate from Fathom AI and Polaris SQL.

Do not change existing infrastructure configurations without explicit approval.

## Stage 1 — Discovery and Architecture

Inspect the selected repository and identify existing conventions.

If there is no Sentinel codebase, create a clean standalone Python FastAPI project.

Create architecture documentation, environment configuration templates and a deployment plan.

Implement discovery tooling for Prometheus, Thanos, Alertmanager, Kubernetes metrics, and supported historical retention.

Do not assume the endpoints or retention period. Validate them.

## Stage 2 — Historical Metrics Collector

Implement a Prometheus-compatible HTTP API client supporting:

- Instant queries and range queries
- Authentication configuration and TLS verification
- Query timeout, retry and bounded concurrency
- Pagination/chunking where appropriate
- Configurable resolution and metric filtering
- Recording query failures and telemetry gaps

Default settings:

- Scan interval: 300 seconds
- Historical baseline: 7 days
- Short-term investigation windows: 1h and 24h
- Longer historical windows: 7d and 30d, only when available

Avoid fetching all raw seven-day samples on every scan. Cache or incrementally update baseline statistics.

## Stage 3 — Anomaly Detection

Implement deterministic and statistical detectors for:

1. CPU spikes relative to historical baseline
2. Sustained CPU saturation
3. CPU throttling
4. Abnormal memory growth and suspected memory leaks
5. Approaching memory limits and OOM risk
6. Disk utilization growth and capacity prediction
7. Network errors and abnormal traffic
8. Pod restarts, CrashLoopBackOff, OOMKilled and unavailable workloads
9. Missing Prometheus targets and telemetry gaps
10. PostgreSQL availability and performance anomalies when suitable metrics exist

Use rolling median, percentiles, robust deviation scores, sustained-trend rules and context-aware comparisons.

Do not classify memory growth alone as a confirmed leak.

Avoid false positives from pod restarts, counter resets, low-traffic periods, missing data, workload scaling and changing container identities.

Separate critical incidents from warning-level predictions.

## Stage 4 — AI Investigation

Integrate with the existing LiteLLM gateway.

The investigation engine must:

- Consume validated anomaly summaries and relevant historical evidence
- Correlate related metrics, logs and Kubernetes events
- Identify probable root causes and alternative hypotheses
- Generate actionable investigation and remediation recommendations
- Explain impact, severity, supporting evidence and uncertainty
- Return structured JSON suitable for API and UI consumption
- Avoid inventing metrics, causes, logs or successful actions

Never send secrets, tokens or raw confidential configuration values to an LLM.

Enforce resource and token budgets.

A model-generated command must be treated as untrusted recommendation text, never executable input.

## Stage 5 — Incident Management

Create incident persistence in PostgreSQL with:

- Incident ID
- Resource, namespace and cluster
- Severity and status
- Detection timestamps
- Anomaly category and metric summaries
- Historical baseline evidence
- Root-cause hypotheses
- AI-generated recommendations
- Confidence and uncertainty
- Investigation history and audit trail

Add event deduplication, incident lifecycle tracking and recovery detection.

## Stage 6 — FastAPI Endpoints

Implement:

- `GET /health`
- `GET /ready`
- `GET /api/v1/metrics/status`
- `GET /api/v1/anomalies`
- `GET /api/v1/incidents`
- `GET /api/v1/incidents/{id}`
- `POST /api/v1/analysis/run`

Protect administrative and manual-trigger endpoints with authentication.

The manual analysis endpoint must be read-only.

## Stage 7 — Kubernetes Deployment

Create:

- Dockerfile
- Kubernetes manifests or Helm chart
- Dedicated `sentinel-ai-sre` namespace
- Least-privilege ServiceAccount and RBAC
- ConfigMap and Secret references
- Resource requests and limits
- Readiness/liveness probes
- Network policies where supported
- Deployment and rollback instructions

All access in Phase 1 must be read-only.

Never create permissions for scaling, restarting, deleting, patching or modifying workloads.

Do not push images, deploy to the live cluster, change secrets, or expose services publicly without approval.

## Stage 8 — Testing

Use mocked Prometheus responses and synthetic time-series datasets to validate:

- Genuine CPU spikes
- Normal periodic CPU peaks
- Persistent memory growth
- Normal cache growth
- Container restarts
- Missing metrics
- Disk capacity trends
- Counter resets
- Kubernetes pod errors
- Duplicate alert suppression
- LLM unavailability
- Prometheus timeouts

Test both correctness and false-positive behaviour.

Provide unit and integration tests with clear execution commands.

## Required Deliverables

1. Working Phase 1 application source code
2. Historical Prometheus metrics collector
3. Configurable anomaly detection engine
4. LiteLLM investigation integration
5. PostgreSQL incident storage
6. FastAPI endpoints
7. Docker and Kubernetes deployment artifacts
8. Automated test suite
9. README and architecture documentation
10. Evidence of tests actually executed, including failures and remaining limitations

## Execution Instructions

Work incrementally in the selected repository.

Start with repository inspection and infrastructure-independent development.

Implement and test the historical metrics collector and anomaly detection engine first.

Proceed with the remaining Phase 1 components in small, reviewable changes.

Report the changed files, test results, deployment prerequisites and blockers.

Do not claim live Prometheus connectivity, deployed services or successful health checks until verified.

Do not implement Phase 2 remediation execution.

Do not publish or deploy publicly.

## Acceptance Criteria

Sentinel must demonstrate, using a repeatable test dataset, that it can:

- Run historical analysis on a configurable five-minute schedule
- Use a seven-day baseline where data exists
- Detect abnormal CPU spikes and sustained memory growth
- Distinguish likely problems from normal workload variations
- Create evidence-backed incidents
- Produce meaningful natural-language diagnosis and recommended fixes
- Continue deterministic detection when the LLM is unavailable
- Operate without permission to modify infrastructure

The implementation should be suitable for future integration into the Aurowise Sentinel observability platform.