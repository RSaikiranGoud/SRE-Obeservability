# Lab integration discovery

**Date:** 26 December 2026  
**Mode:** read-only  
**Credentials retrieved:** no  
**Unrelated infrastructure modified:** no  
**Adapters activated:** no

This discovery lists existing lab services that Sentinel could later monitor. It does not install systems to populate dashboards.

## Summary

| Integration | Lab finding | Catalogue state | Prepared connection |
| --- | --- | --- | --- |
| Prometheus | Configured and scraped | `configured` | Already active |
| Alertmanager | Configured | `configured` | Already active |
| Loki | Configured | `configured` | Already active |
| Kubernetes | Configured | `configured` | Already active |
| PostgreSQL / CNPG | `postgresql-cluster` 3/3 healthy | `unconfigured` | Monitor DSN only, never the incident store |
| Kafka | Strimzi cluster, exporter and UI present | `unconfigured` | Bootstrap and optional exporter metrics |
| Elasticsearch / OpenSearch | Three masters and dashboards present | `unconfigured` | HTTPS URL plus server-side credentials |
| SQL Server | No service, pod or `mssql_*` metrics | `unconfigured` | Leave unset |
| Jaeger / Tempo | No tracing service found | `unconfigured` | Leave `SENTINEL_TRACING_URL` unset |
| Thanos | No Thanos endpoint configured | `unconfigured` | Leave unset |

## PostgreSQL

- Namespace: `postgresql`
- Cluster: `postgresql-cluster`, 3 instances, healthy, primary `postgresql-cluster-2`
- Services: `postgresql-cluster-rw`, `postgresql-cluster-ro`, `postgresql-cluster-r` on 5432
- Sentinel already uses `postgresql-cluster-rw.postgresql.svc:5432` for the incident store
- Prometheus has `cnpg_*` metrics from PodMonitor `postgresql-cluster`
- Prometheus has no `pg_*` metrics. Detector status still lists `pg_connections`, `pg_max_connections` and `pg_deadlocks` as unavailable
- Sentinel NetworkPolicy already allows egress to the CNPG pods on 5432
- Prepared setting: `SENTINEL_POSTGRESQL_MONITOR_DSN` pointing at a dedicated monitor role and database. The value must not equal `SENTINEL_DATABASE_URL`
- Credentials were not retrieved. No monitor role was created

## Kafka

- Namespace: `kafka`
- Brokers: `kafka-combined-0`, `kafka-combined-1`, `kafka-combined-2`, all Running
- Bootstrap: `kafka-kafka-bootstrap.kafka.svc:9092`
- Listener: internal `plain` on 9092, TLS false
- Exporter pod: `kafka-kafka-exporter`, metrics port 9404
- UI: `kafka-ui.kafka.svc:8080`
- Kafka NetworkPolicy allows ingress on 9092 from any source
- Sentinel NetworkPolicy does not allow egress to Kafka 9092 or exporter 9404
- Prometheus currently has no `kafka_*` metrics
- Prepared settings: `SENTINEL_KAFKA_BOOTSTRAP=kafka-kafka-bootstrap.kafka.svc:9092` and `SENTINEL_KAFKA_SECURITY_PROTOCOL=PLAINTEXT`
- Activation also needs Sentinel egress to `kafka` on 9092, and Prometheus scrape of the exporter if dashboard lag panels should use metrics
- No Kafka user, topic or ACL was created

## OpenSearch

- Namespace: `opensearch`
- Masters: `opensearch-cluster-master-0..2`, all Running
- Service: `opensearch-cluster-master.opensearch.svc:9200`
- Dashboards: `opensearch-dashboards.opensearch.svc:5601`
- TLS secrets exist: `opensearch-admin-tls`, `opensearch-node-tls`, `opensearch-internal-ca`, `opensearch-dashboards-server-tls`
- Admin credential secret exists: `opensearch-admin-credentials`. Values were not read
- Process environment includes `OPENSEARCH_INITIAL_ADMIN_PASSWORD`. The value was not read
- No OpenSearch NetworkPolicy is present
- Sentinel NetworkPolicy does not allow egress to 9200
- Prometheus currently has no `elasticsearch_*` or `opensearch_*` metrics
- Prepared settings: `SENTINEL_ELASTICSEARCH_URL=https://opensearch-cluster-master.opensearch.svc:9200`, `SENTINEL_ELASTICSEARCH_CA` from the internal CA secret, and either basic authentication or a bearer token from a server-side secret
- Activation also needs Sentinel egress to `opensearch` on 9200
- Indices, shards and allocation were not modified

## SQL Server

No SQL Server namespace, Service, Pod or `mssql_*` / `sqlserver_*` metric was found. `SENTINEL_SQLSERVER_HOST` and `SENTINEL_SQLSERVER_DSN` stay unset. Dashboard `dash-5` remains labelled unconnected.

## Tracing

No Jaeger, Tempo, Zipkin or OpenTelemetry collector Service was found. `SENTINEL_TRACING_URL` stays unset. Sentinel does not store traces.

## Prepared configuration, not applied

```text
SENTINEL_POSTGRESQL_MONITOR_DSN=<server-side monitor DSN, not the incident store>
SENTINEL_KAFKA_BOOTSTRAP=kafka-kafka-bootstrap.kafka.svc:9092
SENTINEL_KAFKA_SECURITY_PROTOCOL=PLAINTEXT
SENTINEL_ELASTICSEARCH_URL=https://opensearch-cluster-master.opensearch.svc:9200
SENTINEL_ELASTICSEARCH_CA=<mounted internal CA path>
SENTINEL_ELASTICSEARCH_USERNAME=<server-side secret>
SENTINEL_ELASTICSEARCH_PASSWORD=<server-side secret>
SENTINEL_SQLSERVER_HOST=
SENTINEL_TRACING_URL=
```

`/api/v1/datasources` continues to omit credentials. Live dashboard templates for SQL Server, Kafka, Elasticsearch and PostgreSQL correctly state that demonstration values were not loaded.
