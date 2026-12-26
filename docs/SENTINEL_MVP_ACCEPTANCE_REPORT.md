# Sentinel MVP acceptance report

**Date:** 26 December 2026  
**Approved checkpoint reviewed:** `9e91f2c`  
**Current local source revision:** `8fc52c3`  
**Lab deploy:** performed  
**High availability:** not claimed  
**Tenant isolation:** not claimed  
**Grok / remediation / historical reconciliation:** disabled

Later demonstration readiness for backend `0.2.13` and frontend `1.8.9` is in [SENTINEL_DEMO_READINESS_REPORT.md](SENTINEL_DEMO_READINESS_REPORT.md). This report remains the `0.2.10` / `1.8.5` acceptance record.

This report records controlled detector activation and Kubernetes MVP product acceptance. Historical bulk reconciliation was not applied. Grok and autonomous remediation stayed disabled.

## 1. Executive summary

The consolidated overnight deployment through `9e91f2c` was accepted as the starting point. Backend `0.2.10` shadow counters and accumulated scan history met the detector acceptance criteria, so controlled incident persistence was enabled for new detections. Historical reconciliation stayed disabled. The first active scans were monitored automatically. Open incidents remained 975, with no abnormal growth.

Live product verification used an authorised SSO session. Frontend `1.8.5` was published and deployed after two live-console defects were fixed: strict correlation parsing rejected live `causation_claimed` and `confidence` fields, and the data-source catalogue loaded without requiring a live session.

Read-only discovery found lab PostgreSQL, Kafka and OpenSearch. SQL Server and tracing were absent. Those adapters remain unconfigured. No credentials were retrieved and no unrelated infrastructure was modified.

## 2. Deployed versions

| Component | Image |
| --- | --- |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.10@sha256:587e6593e6d57974f088ef72a84d5456bb423f4c9e61260a2185931323b69990` |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.5@sha256:efe7478c2a55155dfc845c3059cfa9b628860138142bbccfc7d39c70f55279fa` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.5@sha256:23f4e80ea7e003f6bdaf1e8ef8d21215b964d6e7c1d21ac3916dd9e12f0b3409` |

Frontend rollback target: `1.8.4@sha256:3253cf6593e26097a0b5f0d35579cb472e65f66c78842e415651441c42719454`.

Live ConfigMap flags observed without printing secrets:

- `SENTINEL_DETECTOR_SHADOW_ENABLED=false`
- `SENTINEL_INCIDENT_PERSISTENCE_ENABLED=true`
- `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED=false`
- `SENTINEL_LAB_GROK_ENABLED=false`
- `SENTINEL_LIFECYCLE_EPOCH=1798255600`

`/metrics` reported `sentinel_shadow_enabled 0` and `sentinel_persistence_enabled 1`.

## 3. Detector activation

The previous `0.2.8` shadow window lasted 7.5 minutes. Acceptance used the current `0.2.10` shadow report and accumulated scan history rather than another lengthy manual window.

| Criterion | Evidence | Result |
| --- | --- | --- |
| No false telemetry-gap storm | Shadow `proposed_incidents` 0; live `gap_count` 0; cadence regression tests | Met |
| Mixed sample cadence | `backend/tests/test_cadence_regression.py` and shadow observation tests | Met |
| Genuine telemetry-gap detection | Detector unit tests still open a gap when samples are missing or stale. Live estate currently has no genuine gaps. | Met |
| Stable full and lightweight scans | `/ready` ready; `sentinel_scan_success 1`; last scan error unset | Met |
| Cache budgets | Shadow cache series about 2707; later active scan 2688, below `max_cache_samples` 500000 | Met |
| Resource attribution | Shadow diagnostics named namespace, pod and metric; live incident rows keep backend resource identity | Met |
| No shadow-generated incident mutations | Shadow `persisted` false by design; open count stayed 975 during shadow | Met |

After those criteria were met, persistence was enabled. Recreate of the backend and later frontend replica replacement briefly opened `telemetry_gap` incidents for the replaced pods `sentinel-d5c67946-2npmj`, `sentinel-frontend-846d7d787-fsbqh` and `sentinel-frontend-846d7d787-59mbt`. Those 9 records resolved. Open count returned to 975. No incident first detected after lifecycle epoch `1798255600` remains open. That was not a storm, so persistence stayed enabled.

Latest active-scan monitor:

| Measure | Value |
| --- | --- |
| Health | `0.2.10` alive, read-only |
| Ready | ready |
| Open / resolved / retired | 975 / 1831 / 36 |
| Current anomalies | 0 |
| Telemetry gaps | 0 |
| Last error | unset |
| Open delta from 975 | 0 |
| Open incidents since lifecycle epoch | 0 |
| Scan duration | 9.182 seconds |
| Cache series | 2688 |

If later scans open incidents abnormally, disable persistence with `SENTINEL_DETECTOR_SHADOW_ENABLED=true` and `SENTINEL_INCIDENT_PERSISTENCE_ENABLED=false`, or roll back the backend image.

## 4. Existing incident reconciliation

The updated preview is [SENTINEL_975_RECONCILIATION_PREVIEW.md](SENTINEL_975_RECONCILIATION_PREVIEW.md). The auditable procedure is [SENTINEL_HISTORICAL_RECONCILIATION_PROCEDURE.md](SENTINEL_HISTORICAL_RECONCILIATION_PROCEDURE.md). No historical record was resolved, retired or deleted.

| Class | Count |
| --- | --- |
| Genuine active | 0 |
| Obsolete resource | 451 |
| Failed-deployment leftover, recovered | 306 |
| Failed-deployment leftover, obsolete | 15 |
| Recovered condition | 152 |
| Uncertain | 51 |

History was present on all 975 UUIDs. `executed_actions` stayed empty. Command Centre still shows leftover critical `sentinel-fault-lab` condition failures because reconciliation remains gated.

## 5. Live product verification

Authenticated SSO screenshots are in [screenshots/mvp-acceptance](screenshots/mvp-acceptance/).

| Surface | Result |
| --- | --- |
| Command Centre | Live backend incidents. 975 open leftovers. No `INC-2041`. |
| Kubernetes dashboard | Live node, restart and memory panels. Unconnected panels state that demonstration values were not loaded. Synopsis remains unavailable. |
| Explorer | Live catalogue query returned node CPU series. |
| Alerts | Alertmanager returned no active alerts. Empty state is labelled. |
| Incidents | 975 open backend UUIDs. |
| Investigation detail | UUID, verified evidence, Loki excerpt, audit history, correlation without causation. |
| Copilot | Live incident list and stored-investigation prompt. Simulated answers unavailable. |
| Data-source administration | Prometheus, Alertmanager, Loki and Kubernetes `configured`. SQL Server, Kafka, Elasticsearch, PostgreSQL, Thanos and OpenTelemetry `unconfigured`. |
| SQL Server, Kafka, Elasticsearch, PostgreSQL templates | Panels state they are not connected to a live telemetry source. Demonstration values were not loaded. |

Two live-console blockers were fixed in `5ca8bc4` and deployed as frontend `1.8.5`:

- Live correlation payloads include `causation_claimed` and `confidence`. The strict incident schema now accepts those fields.
- Data-source catalogue and connection tests now require a live session.

The approved UI design was preserved.

## 6. Infrastructure discovery

See [SENTINEL_LAB_INTEGRATION_DISCOVERY.md](SENTINEL_LAB_INTEGRATION_DISCOVERY.md).

- PostgreSQL CNPG is healthy. A monitor DSN can be prepared later and must not reuse the incident-store DSN.
- Kafka bootstrap `kafka-kafka-bootstrap.kafka.svc:9092` is internal PLAINTEXT. Sentinel NetworkPolicy does not yet allow Kafka egress. Prometheus has no `kafka_*` metrics.
- OpenSearch is at `opensearch-cluster-master.opensearch.svc:9200` with TLS and admin secrets present. Credentials were not retrieved. Sentinel NetworkPolicy does not yet allow 9200.
- SQL Server is absent.
- Jaeger and Tempo are absent.

No adapter was activated. No system was installed to populate dashboards.

## 7. Acceptance checklist

| Item | Status |
| --- | --- |
| Consolidated overnight deployment reviewed | Accepted |
| Detector shadow criteria | Met |
| Controlled persistence for new detections | Enabled and stable |
| Historical bulk reconciliation | Not applied |
| Live SSO product verification | Completed |
| Unconfigured integrations labelled | Completed on registered catalogue and dashboard templates |
| Read-only integration discovery | Completed |
| Release, Helm, security, limitation and demonstration docs | Updated |
| Grok disabled | Confirmed |
| Autonomous remediation disabled | Confirmed |
| Default frontend `SERVICE_MODE=demo` and `LIVE_API_ENABLED=false` | Unchanged |
| High availability claimed | No |
| Tenant isolation claimed | No |

## 8. Validation

Frontend `1.8.5` source `5ca8bc4`:

- `npm run build` passed
- Vitest 107 passed
- Gateway unittest 15 OK
- Playwright 19 passed, 8 skipped after leftover live environment variables were cleared. The first Playwright run failed a live command-centre screenshot because the locator was not stable; the rerun passed.

Gated live screenshot spec `e2e/mvp-acceptance.spec.ts` passed against `https://sentinel.k8s.ad.aurowise.com`.

Cadence, shadow and lifecycle backend tests covering mixed cadence and gap detection were previously 32 OK for this activation review.

## 9. Remaining blockers

1. Review and separately approve historical reconciliation of the 975 leftover open incidents. The preview and procedure are ready. Bulk apply remains disabled.
2. Command Centre and incident lists still show those leftovers, including historical critical `sentinel-fault-lab` condition failures, until that review.
3. Activate PostgreSQL monitor, Kafka and OpenSearch only after least-privileged credentials, NetworkPolicy egress and, for Kafka dashboards, exporter scrape are approved. Do not reuse the incident-store DSN.
4. SQL Server is not present in the lab. Leave the adapter unconfigured.
5. Tracing is not present in the lab. Leave `SENTINEL_TRACING_URL` unset.
6. Kubernetes dashboard synopsis and some workload panels remain unconnected to live telemetry. They are labelled unavailable.
7. The administration supported-integrations table still shows the static implementation catalogue. The registered table is the live configured or unconfigured source of truth.
8. Backend remains one replica with Recreate. High availability is not claimed.
9. Tenant isolation is not implemented.

No further detector rollback is required while open-incident counts stay stable. Persistence can be disabled immediately if later scans grow incidents abnormally.
