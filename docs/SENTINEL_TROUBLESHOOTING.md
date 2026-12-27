# Sentinel troubleshooting

| Symptom | Check |
| --- | --- |
| `/ready` is 503 | Database URL, API token, Prometheus URL, completed scan and scan freshness |
| Browser `/api/v1` returns 401 | Gateway session, not a backend token in the browser |
| Live page shows unavailable | Live mode is enabled and the backend request failed. Simulated data is not loaded |
| Data source unconfigured | Server environment or Secret, not browser storage |
| SQL Server `driver_unavailable` | Packaged `python-tds` driver in the backend image |
| PostgreSQL adapter refused | Monitor DSN must not equal the incident-store DSN |
| Kafka degraded | Bootstrap, TLS or SASL, and exporter metrics |
| Elasticsearch collection failed | URL, TLS CA and credentials |
| Tracing unconfigured | `SENTINEL_TRACING_URL` is unset. This is the default |
| Foreign cluster incidents empty | This instance collects one cluster. Other registered clusters stay uncollected |
| Cross-environment series rejected | `SENTINEL_CLUSTER` and `SENTINEL_ENVIRONMENT` must match the intended estate |
| Helm install cannot pull images | Customer registry credentials. Do not reuse revoked robots |
| Demonstration dashboards look generic | Reload after upgrade so bundled templates can replace unmodified generic panels |

Sentinel self-metrics at `GET /metrics` describe the process. They are not detector inputs. Platform alerts for scan failure or database unavailability belong on the platform Alertmanager route, not in customer incident persistence.
