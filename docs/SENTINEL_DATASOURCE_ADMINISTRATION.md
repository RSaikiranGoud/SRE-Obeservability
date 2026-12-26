# Data-source administration

**Date:** 26 December 2026  
**Status:** Read-only adapters are implemented. Lab Prometheus, Alertmanager, Loki and Kubernetes are configured. SQL Server, Kafka, Elasticsearch, PostgreSQL monitor and tracing stay unconfigured.

## Catalogue

| Source | State |
| --- | --- |
| Prometheus | Implemented, activation disabled by default |
| Thanos | Implemented, activation disabled by default |
| Alertmanager | Implemented, activation disabled by default |
| Loki | Implemented, activation disabled by default |
| Kubernetes | Implemented, activation disabled by default |
| SQL Server | Implemented, server-side activation |
| PostgreSQL | Implemented, server-side activation |
| Kafka | Implemented, server-side activation |
| Elasticsearch | Implemented, server-side activation |
| Jaeger / Tempo | Implemented, disabled until `SENTINEL_TRACING_URL` is authorised |

The administration page shows these states with existing table and badge components. Browser records cannot include credentials. Connection tests do not fabricate a successful result. Unconfigured sources stay unconfigured.

Live mode shows the server catalogue. The registered table is the live health source: `configured` or `unconfigured`. The supported-integrations table remains the static implementation catalogue. Demonstration source records stay in demo mode. Secrets stay in process environment or Kubernetes Secrets and are not returned by `/api/v1/datasources`.

Lab discovery and prepared connection settings are in [SENTINEL_LAB_INTEGRATION_DISCOVERY.md](SENTINEL_LAB_INTEGRATION_DISCOVERY.md).
