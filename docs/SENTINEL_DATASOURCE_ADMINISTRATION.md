# Data-source administration

**Date:** 24 December 2026  
**Status:** Configuration catalogue and UI states implemented locally. No connection tests were executed.

## Catalogue

| Source | State |
| --- | --- |
| Prometheus | Implemented, activation disabled |
| Thanos | Implemented, activation disabled |
| Alertmanager | Implemented, activation disabled |
| Loki | Implemented, activation disabled |
| Kubernetes | Implemented, activation disabled |
| SQL Server | Planned |
| Elasticsearch | Planned |
| Kafka | Planned |

The administration page shows these states with existing table and badge components. Browser records cannot include credentials. Planned sources cannot be saved as configured. Connection tests do not contact an endpoint and do not record a fabricated success.

Live mode shows the catalogue only. Demonstration source records stay in demo mode.
