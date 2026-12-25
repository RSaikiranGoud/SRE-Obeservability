# Data-source administration

**Date:** 25 December 2026  
**Status:** Read-only adapters are implemented. Lab activation stays independently gated.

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

Live mode shows the server catalogue. Demonstration source records stay in demo mode. Secrets stay in process environment or Kubernetes Secrets and are not returned by `/api/v1/datasources`.
