# Sentinel product engineering roadmap

**Date:** 25 December 2026  
**Objective:** a portable, installable, secure and commercially viable AIOps product.

Home-lab work is limited to controlled integration smoke tests. Comprehensive regression, detection and fault scenarios belong in automated suites.

## 1. Kubernetes AIOps MVP

Acceptance checklist:

- Cadence-aware telemetry-gap detection with no false gap storm on healthy mixed-resolution caches
- Default-off shadow validation before incident persistence
- Deterministic Kubernetes, Prometheus, Alertmanager and Loki investigation
- Read-only RBAC, server-side credentials, no autonomous remediation
- Helm install using customer registry, DNS, OIDC and PostgreSQL
- Automated unit, contract, cadence and shadow-observation tests

Backlog:

1. Review and activate `0.2.8` in shadow mode
2. Enable incident persistence only after shadow evidence
3. Publish signed images and Helm chart
4. Keep historical reconciliation separately approved

## 2. Multi-platform observability and intelligence

- Data-source contract for Prometheus, Thanos, Alertmanager, Loki, Kubernetes, OpenTelemetry, SQL Server, PostgreSQL, Kafka and Elasticsearch
- Fixture intelligence for SQL Server, Kafka and Elasticsearch
- Live collectors for those systems after contract tests, without requiring the home lab to host them

## 3. Enterprise production readiness

- Customer OIDC providers through the existing gateway
- Secrets from an existing Secret, not from application code
- NetworkPolicy, probes, resource limits and migration hook
- CI quality gates and optional extended suites
- No HA claim until leader election is proven

## 4. Advanced automation and remediation

- Remain advisory
- Human approval before any executor
- No autonomous cluster mutation

## Current stop

`0.2.8` is prepared. Automated shadow observation passed locally. Live 15–30 minute observation, persistence activation, leftover-incident reconciliation, Grok and paid model calls stay gated.

