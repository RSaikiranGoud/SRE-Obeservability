# Sentinel product implementation report

**Date:** 25 December 2026  
**Lab deploy:** not performed in this programme step  
**Detector persistence:** not activated  
**Historical reconciliation:** not applied

## Validation

| Suite | Result |
| --- | --- |
| Backend unittest | 323 passed, 4 skipped |
| Gateway unittest | 15 passed |
| Frontend build | passed |
| Frontend Vitest | 102 passed |
| Playwright | 19 passed, 6 live tests skipped |
| Helm CLI render | `helm template sentinel charts/sentinel` succeeded; rendered manifests contain no home-lab DNS or Harbor registry |
| Extended cache-compaction | not rerun; collector code did not change in this step |

## Priority 1 — Detector regression

`0.2.8` cadence correction is committed. Automated shadow observation runs the production scan sequence with persistence disabled and asserts no telemetry-gap storm. Live 15–30 minute observation was not started because the `0.2.8` image is unpublished and lab deploy remains a gated control.

Safety gates preserved: shadow default off, persistence remains independently gated, rollback package stays on `0.2.6`, historical incidents were not mutated.

## Priority 2 — Infrastructure independence

Gateway defaults no longer hardcode lab service DNS. Cluster default is `default`. Optional SQL Server, PostgreSQL monitor and Kafka settings stay server-side. Helm values carry customer endpoints. See `docs/SENTINEL_INFRASTRUCTURE_INDEPENDENCE.md`.

Lab overlays under `backend/deploy/` and `k8s/` remain the current home-lab deployment and were not rewritten.

## Priority 3 — Helm packaging

`charts/sentinel` packages frontend, backend, gateway, external PostgreSQL, OIDC, Ingress, Secrets, RBAC, NetworkPolicy, probes, resources and a migration hook. High availability is not claimed. Live proxy flags stay false until OIDC is configured.

## Priority 4 — Data sources

`GET /api/v1/datasources` exposes health, capabilities, authentication mode, query limits, evidence types and error reporting. Existing Prometheus, Thanos, Alertmanager, Loki and Kubernetes paths stay in place. Credentials and DSNs are omitted from the catalogue.

## Priority 5 — Model independence

Investigation catalogue reports configured LiteLLM models, budgets, timeouts, evidence limits, cost controls, fallback and provider health. Grok remains experimental and optional. Cursor is not a product dependency.

## Priority 6 — Intelligence adapters

Fixture evaluators cover SQL Server blocking, deadlocks, waits, pressure, long queries and capacity; Kafka lag, availability, brokers, partitions, throughput and under-replication; Elasticsearch cluster, JVM, disk, latency and thread-pool saturation. Live collectors are not required.

## Priority 7 — Quality gates

`scripts/quality_gate.py` and `.github/workflows/quality.yml` run unit, contract, gateway, frontend, Helm and security suites. Extended cache-compaction, Playwright on demand, and container scanning stay on `workflow_dispatch`.

## Priority 8 — MVP programme

See `docs/SENTINEL_PRODUCT_ENGINEERING_ROADMAP.md`.
