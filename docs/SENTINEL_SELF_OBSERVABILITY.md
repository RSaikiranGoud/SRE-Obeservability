# Sentinel self-observability

The backend exposes Prometheus text metrics at `GET /metrics`. These gauges describe Sentinel itself. They are not inputs to the customer-estate detector, so a Sentinel scrape failure does not open customer incidents.

## Metrics

| Metric | Meaning |
| --- | --- |
| `sentinel_scan_duration_seconds` | Last scan duration |
| `sentinel_scan_success` | Last scan completed without collector failure |
| `sentinel_collector_failures` | Failed collector categories in the last scan |
| `sentinel_cache_series` | Cached collector series |
| `sentinel_detector_anomalies` | Anomalies from the last scan |
| `sentinel_database_up` | Incident store ping |
| `sentinel_datasource_configured` | Adapter configuration by source |
| `sentinel_datasource_up` | Last adapter health by source |
| `sentinel_shadow_enabled` | Shadow detector mode |
| `sentinel_persistence_enabled` | Incident persistence |

Gateway request latency remains a gateway access-log concern until a dedicated gateway metrics listener is approved.

## Scrape

The Helm backend Service is annotated for Prometheus scrape on `/metrics`. Do not add these series to the estate detector catalogue.

## Internal alerts

Recommended operator alerts, evaluated outside Sentinel incident persistence:

- `sentinel_scan_success == 0` for 15 minutes
- `sentinel_database_up == 0` for 5 minutes
- `sentinel_collector_failures > 0` for 15 minutes

Keep these alerts in the platform Alertmanager route. Do not persist them as customer incidents.
