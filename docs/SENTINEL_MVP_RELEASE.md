# Sentinel MVP release candidate

**Version:** 0.3.0  
**Chart:** `charts/sentinel` 0.3.0  
**Lab backend:** 0.2.13  
**Lab frontend:** 1.8.9  
**Lab gateway:** 0.1.5  
**High availability:** not claimed  
**Tenant isolation:** not claimed

## Supported integrations

| Integration | Mode | Notes |
| --- | --- | --- |
| Prometheus / Thanos | Read-only metrics | Existing collector and catalogue. Lab Prometheus is configured. Thanos stays unconfigured. |
| Alertmanager | Read-only alerts | Lab Alertmanager is configured. Acknowledge and silence stay disabled. |
| Loki | Incident-scoped logs | Lab Loki is configured. |
| Kubernetes | Read-only inventory and evidence | get/list RBAC only |
| PostgreSQL | Read-only SQL adapter plus existing `pg_*` metrics | Monitor DSN stays server-side and must not be the incident store. Lab CNPG exists; the monitor adapter stays unconfigured. |
| SQL Server | Read-only DMV collection | Root blockers, wait categories, I/O pressure and Availability Group health; SQL text is not collected. No lab SQL Server was found. |
| Kafka | Prometheus exporter metrics plus optional metadata | Offline partitions and unhealthy consumers; topics and offsets are not modified. Lab Kafka is activated with PLAINTEXT bootstrap and NetworkPolicy egress to port 9092. |
| Elasticsearch | Cluster, node and shard reads | Allocation, JVM, disk and thread-pool evidence; indices are not modified. Lab OpenSearch exists; the adapter stays unconfigured because no dedicated read-only credential is available. |
| Jaeger / Tempo | Query adapter | Disabled until `SENTINEL_TRACING_URL` is authorised; Sentinel does not store traces. No lab tracing service was found. |

Lab discovery is in [SENTINEL_LAB_INTEGRATION_DISCOVERY.md](SENTINEL_LAB_INTEGRATION_DISCOVERY.md).

## Installation prerequisites

- Kubernetes with an existing PostgreSQL database
- A Secret containing `SENTINEL_DATABASE_URL` and `SENTINEL_API_TOKEN`
- Optional Prometheus, LiteLLM, OIDC, SQL Server, Kafka and Elasticsearch settings
- No home-lab DNS, Harbor registry, identity provider or certificate issuer is required

See [SENTINEL_HELM_INSTALL.md](SENTINEL_HELM_INSTALL.md).

## Configuration reference

Server settings use the `SENTINEL_` prefix. Cluster and environment identity default to `default`. Optional monitor credentials:

- `SENTINEL_SQLSERVER_HOST` / `SENTINEL_SQLSERVER_DSN` and username/password
- `SENTINEL_KAFKA_BOOTSTRAP`, TLS and SASL settings
- `SENTINEL_ELASTICSEARCH_URL` and bearer or basic authentication
- `SENTINEL_POSTGRESQL_MONITOR_DSN`
- `SENTINEL_TRACING_URL` and `SENTINEL_TRACING_PROVIDER`

Credentials stay in process environment or Kubernetes Secrets. They are not returned by `/api/v1/datasources`.

Detector flags:

- Chart default: `detectorShadowEnabled=true`, `incidentPersistenceEnabled=false`
- Lab after MVP acceptance: shadow false, persistence true, historical reconciliation false, Grok false
- Persistence writes only when `SENTINEL_INCIDENT_PERSISTENCE_ENABLED=true` and `SENTINEL_DETECTOR_SHADOW_ENABLED=false`

## Security requirements

- Backend bearer token stays server-side
- Browser sessions use the OIDC gateway when live proxying is enabled
- Investigation and collectors remain read-only
- AI-generated SQL is not executed
- Grok and remediation stay disabled
- Historical incident reconciliation stays disabled unless separately approved

See [SENTINEL_SECURITY_ARCHITECTURE.md](SENTINEL_SECURITY_ARCHITECTURE.md).

## Backup and recovery

Back up the Sentinel PostgreSQL database before upgrades. Schema bootstrap is idempotent `CREATE TABLE IF NOT EXISTS`. Uninstalling the Helm release does not delete an external database.

## Upgrade and rollback

```sh
helm upgrade sentinel charts/sentinel -n sentinel -f customer-values.yaml
helm rollback sentinel <revision> -n sentinel
```

The migration hook runs `Store.open()`. Rollback restores the previous chart revision and does not rewrite incident history.

Lab rollback targets are in [SENTINEL_UPGRADE_ROLLBACK.md](SENTINEL_UPGRADE_ROLLBACK.md).

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `/ready` is 503 | Database URL, API token, Prometheus URL and a completed scan |
| Data source unconfigured | Server environment, not browser storage |
| SQL Server `driver_unavailable` | Confirm the packaged `python-tds` driver is present in the backend image |
| Kafka degraded | Bootstrap, TLS/SASL, NetworkPolicy egress and exporter metrics |
| Elasticsearch collection failed | URL, TLS CA, credentials and NetworkPolicy egress |
| Cross-environment series rejected | `SENTINEL_CLUSTER` and `SENTINEL_ENVIRONMENT` must match the intended estate |

## Known limitations

- Backend remains one replica with Recreate
- Tenant isolation is not implemented
- Default frontend configuration keeps `SERVICE_MODE=demo` and `LIVE_API_ENABLED=false`
- SQL Server uses the packaged `python-tds` driver; Kafka metadata uses `kafka-python` when exporter metrics are absent
- One backend instance collects one cluster. Additional registered clusters are listed and refused until a collector is assigned
- Tracing queries stay disabled until an endpoint is authorised
- Lab SQL Server, Elasticsearch/OpenSearch, PostgreSQL monitor and tracing adapters remain unconfigured
- Kafka is activated. Current detector findings are the two Kafka consumer anomalies
- Historical reconciliation was applied. Remaining open incidents are the review queue plus current Kafka faults
- Backend memory limit is 3Gi with a 1Gi request
- High availability and tenant isolation are not claimed

## MVP acceptance checklist

- [x] SSO session reaches the live console
- [x] Command Centre shows current faults separately from the historical review queue
- [x] Kubernetes dashboard renders live capacity, health, CPU, memory, disk, network and restarts
- [x] Unconfigured platform dashboards do not load demonstration values
- [x] Kafka dashboard shows the live adapter snapshot
- [x] Manual and automatic refresh update the last successful refresh time
- [x] Stored RCA is available for a current Kafka incident and a historical retired incident
- [x] Administration distinguishes supported adapters from live connection state
- [x] Grok and remediation stay disabled
- [ ] PostgreSQL monitor, OpenSearch and SQL Server remain unconfigured until dedicated credentials exist

Acceptance evidence is in [SENTINEL_MVP_ACCEPTANCE_REPORT.md](SENTINEL_MVP_ACCEPTANCE_REPORT.md).
