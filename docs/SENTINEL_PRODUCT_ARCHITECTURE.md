# Sentinel product architecture

**Chart:** `charts/sentinel` 0.3.0  
**Backend:** 0.2.13  
**High availability:** not claimed  
**Tenant isolation:** not claimed

Sentinel is a portable AIOps product. The React console, FastAPI backend and optional OIDC gateway stay separate processes. Customer telemetry stays in the customer's Prometheus, Loki, Alertmanager, Kubernetes, databases and tracing platforms. Sentinel stores incidents, audit history and investigations in an existing PostgreSQL database.

## Processes

| Process | Role |
| --- | --- |
| React console | Command centre, dashboards, explorer, alerts, incidents, Copilot, administration and first-time setup |
| nginx frontend | Static UI and same-origin `/api/v1` proxy |
| OIDC gateway | Browser session, RBAC and backend token isolation |
| FastAPI backend | Read-only collection, detection, persistence and advisory investigation |
| PostgreSQL | Sentinel-owned incident store |

Default frontend configuration keeps `SERVICE_MODE=demo` and `LIVE_API_ENABLED=false`. Live incident, anomaly and stored RCA surfaces read backend data only in explicit live mode. Failed live requests do not fall back to simulated payloads.

## Data flow

```text
Customer telemetry -- read-only adapters --> bounded collection
                                              |
                                     deterministic detectors
                                              |
                         evidence-backed correlation and advisory RCA
                                              |
                           PostgreSQL incidents and append-only audit
                                              |
                         authenticated API and OIDC browser session
```

One backend instance collects one cluster. Additional clusters can be registered and listed. They are refused until a collector is assigned. Fingerprints include cluster identity and exclude environment so existing incident IDs stay stable.

## Integrations

Read-only adapters cover Prometheus or Thanos, Alertmanager, Loki, Kubernetes, SQL Server, PostgreSQL, Kafka, Elasticsearch and optional Jaeger or Tempo queries. Tracing storage stays outside Sentinel. Credentials stay in process environment or Kubernetes Secrets.

## Safety

Investigation is advisory. `executed_actions` stays empty. Autonomous remediation is disabled. Grok remains experimental and disabled. Historical incident reconciliation stays approval-gated. Backend replicas stay at 1 with Recreate.
