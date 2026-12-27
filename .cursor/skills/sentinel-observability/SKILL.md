---
name: sentinel-observability
description: Work with Sentinel metrics collection, live Prometheus proxying, telemetry gaps and evidence budgets. Use when changing collectors, PromQL catalogues, nginx live queries, Thanos URLs, or observability evidence shown in the console.
---

# Sentinel observability

Two metric paths exist. Do not merge them without approval.

## Backend collector

- `backend/sentinel/prometheus.py` owns `QUERIES`
- Categories include container/node CPU, memory, disk, network, kube-state workload conditions, `up`, and PostgreSQL exporter metrics
- Seven-day in-memory baseline for trend categories; cache cold-starts after restart
- Budgets: series, samples, response size, retries, TLS verify, no redirects
- Missing, nonfinite or stale samples become telemetry findings
- Client PromQL is rejected on backend routes

## Frontend live path

- `GET /api/telemetry/live` through nginx to Prometheus
- Six allowlisted aggregate queries
- nginx allows step `30|60|300|900`
- Explorer and dashboards otherwise use mock telemetry unless a later phase switches them

## Rules

- Do not reconfigure Prometheus, Thanos, Alertmanager or Grafana as part of Sentinel feature work.
- Do not add Jaeger, Tempo, OpenTelemetry or Logfire without architectural approval.
- Keep collection failures and gaps visible. Do not invent healthy values.
- Loki and previous-log collection stay opt-in and default off (`SENTINEL_COLLECT_LOG_SIGNALS`).
- Mark simulated frontend telemetry clearly.
- Investigation of live infrastructure stays read-only. Do not query production from this workstation unless the user authorises a specific check.

## Related

- Anomaly rules: `.cursor/skills/sentinel-anomaly-detection/SKILL.md`
- Kubernetes evidence: `.cursor/skills/sentinel-kubernetes/SKILL.md`
