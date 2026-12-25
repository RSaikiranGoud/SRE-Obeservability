# Sentinel MVP release candidate

**Version:** 0.3.0  
**Chart:** `charts/sentinel` 0.3.0  
**High availability:** not claimed  
**Tenant isolation:** not claimed

## Supported integrations

| Integration | Mode | Notes |
| --- | --- | --- |
| Prometheus / Thanos | Read-only metrics | Existing collector and catalogue |
| Alertmanager | Read-only alerts | Query flag stays independently gated |
| Loki | Incident-scoped logs | Query flag stays independently gated |
| Kubernetes | Read-only inventory and evidence | get/list RBAC only |
| PostgreSQL | Read-only SQL adapter plus existing `pg_*` metrics | Monitor DSN stays server-side and must not be the incident store |
| SQL Server | Read-only DMV collection | Root blockers, wait categories, I/O pressure and Availability Group health; SQL text is not collected |
| Kafka | Prometheus exporter metrics plus optional metadata | Offline partitions and unhealthy consumers; topics and offsets are not modified |
| Elasticsearch | Cluster, node and shard reads | Allocation, JVM, disk and thread-pool evidence; indices are not modified |
| Jaeger / Tempo | Query adapter | Disabled until `SENTINEL_TRACING_URL` is authorised; Sentinel does not store traces |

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

## Security requirements

- Backend bearer token stays server-side
- Browser sessions use the OIDC gateway when live proxying is enabled
- Investigation and collectors remain read-only
- AI-generated SQL is not executed
- Grok and remediation stay disabled
- Historical incident reconciliation stays disabled unless separately approved

## Backup and recovery

Back up the Sentinel PostgreSQL database before upgrades. Schema bootstrap is idempotent `CREATE TABLE IF NOT EXISTS`. Uninstalling the Helm release does not delete an external database.

## Upgrade and rollback

```sh
helm upgrade sentinel charts/sentinel -n sentinel -f customer-values.yaml
helm rollback sentinel <revision> -n sentinel
```

The migration hook runs `Store.open()`. Rollback restores the previous chart revision and does not rewrite incident history.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `/ready` is 503 | Database URL, API token, Prometheus URL and a completed scan |
| Data source unconfigured | Server environment, not browser storage |
| SQL Server `driver_unavailable` | Confirm the packaged `python-tds` driver is present in the backend image |
| Kafka degraded | Bootstrap, TLS/SASL and exporter metrics |
| Elasticsearch collection failed | URL, TLS CA and credentials |
| Cross-environment series rejected | `SENTINEL_CLUSTER` and `SENTINEL_ENVIRONMENT` must match the intended estate |

## Known limitations

- Backend remains one replica with Recreate
- Tenant isolation is not implemented
- Live dashboard and Explorer backend switching is not enabled by default
- SQL Server uses the packaged `python-tds` driver; Kafka metadata uses `kafka-python` when exporter metrics are absent
- One backend instance collects one cluster. Additional registered clusters are listed and refused until a collector is assigned
- Tracing queries stay disabled until an endpoint is authorised
- Detector `0.2.8` live shadow observation requires a published image and remains gated if registry push credentials are unavailable
- High availability and tenant isolation are not claimed
