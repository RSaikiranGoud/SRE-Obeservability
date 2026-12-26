# Sentinel demonstration readiness report

**Date:** 26 December 2026  
**Verdict:** READY  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`  
**High availability:** not claimed  
**Tenant isolation:** not claimed  
**Grok / remediation:** disabled  
**Historical reconciliation flag:** remains `false` after the approved apply

The deployed Kubernetes release is stable enough for tomorrow's demonstration. Live pages show genuine telemetry and incidents. Unconfigured platforms stay labelled and do not load demonstration values.

## Exact deployed versions

| Component | Image |
| --- | --- |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.13@sha256:f87dd1707fc1aa0c984e9aa7f3897b08048455505f18de897fef64a86b8567a6` |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.9@sha256:016bdeb2d9557165b634a642a3c09a827e425652d8df3d2ad4c91a44cd36a0a6` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.5@sha256:23f4e80ea7e003f6bdaf1e8ef8d21215b964d6e7c1d21ac3916dd9e12f0b3409` |

ReplicaSets: backend `sentinel-7b5bc67964`, frontend `sentinel-frontend-75dfd55bd5`, gateway `sentinel-auth-gateway-cf8d5c8bb`.

Rollback:

| Component | Image |
| --- | --- |
| Backend | `0.2.12@sha256:c32e9c11ee23c14265856a9664a57f560f2045f9235b5ef645db6f36ee5956b5` |
| Frontend | `1.8.8@sha256:dd3980aafa22a2fc724bb5d47720a59bb10d518b97d711de90b51b0b7639d97a` |
| Gateway | `0.1.5@sha256:23f4e80ea7e003f6bdaf1e8ef8d21215b964d6e7c1d21ac3916dd9e12f0b3409` |

Backend health: `0.2.13` alive, read-only, ready. Restart count 0. RSS about 348–379 MiB, `VmHWM` about 385 MiB, `kubectl top` 348Mi. CNPG `postgresql-cluster` is 3/3 healthy.

## Dashboard completion status

| Dashboard | Live status |
| --- | --- |
| Kubernetes Operations `dash-1` | Complete. Live ready nodes, running pods, unavailable workloads, restarts, CPU, memory, disk and network. Node series use instance names. Restarts use restart units. Refresh, time range and drill-down are present |
| Command Centre | Complete. Current Kafka faults stay separate from the historical review queue. Refresh controls, estate telemetry, alerts, anomalies and stored RCA are present |
| Kafka `dash-9` | Complete live snapshot from the activated adapter |
| Sentinel platform health `dash-24` | Complete live Prometheus panels |
| SQL Server `dash-5` | Honest unconfigured state. Demonstration values are not loaded |
| PostgreSQL `dash-6` | Honest unconfigured state. Demonstration values are not loaded |
| Elasticsearch / OpenSearch `dash-8` | Honest unconfigured state. Demonstration values are not loaded |

Local demonstration dashboards remain available only in the labelled local console.

## Live integration status

| Integration | State |
| --- | --- |
| Prometheus | configured |
| Alertmanager | configured |
| Loki | configured |
| Kubernetes | configured |
| Kafka | connected. 3/3 brokers, 51 partitions, 0 consumers, lag 0 |
| PostgreSQL monitor | unconfigured. No dedicated monitor DSN. Incident-store DSN was not reused |
| Elasticsearch / OpenSearch | unconfigured. Only the admin secret exists; it was not reused |
| SQL Server | unconfigured. No lab instance |
| Thanos | unconfigured |
| Tracing | unconfigured |

Kafka NetworkPolicy egress is limited to the Strimzi cluster on port 9092. PLAINTEXT bootstrap is in use. No dedicated KafkaUser was available.

## Authenticated rehearsal

An authorised SSO session was used against the deployed `1.8.9` / `0.2.13` release.

- Command Centre showed 2 current Kafka faults, historical review separately, RCA confidence 0.86, 0 firing alerts, estate `6 ready · CPU 27% · memory 43% · 6 nodes`
- Manual refresh updated last refresh from `13:17:37 UTC` to `13:17:55 UTC`
- Automatic 30s refresh later updated last refresh to `13:18:25 UTC`
- Kubernetes dashboard showed 6 nodes, 158 pods, 0 unavailable workloads, 0 restarts, live CPU/memory/disk/network charts
- Kafka dashboard showed the live snapshot and current findings
- Copilot listed open backend UUIDs and did not show simulated answers
- Incidents listed 58 open records during a brief post-rollout telemetry-gap window; later store count settled at 55 open
- Kafka investigation `7040778f-b02b-496d-8599-30fd75722c47` showed confirmed RCA and `executed_actions` 0
- Historical investigation `a36c1b59-1cba-4d1d-8632-cd2d784c2778` showed retired confirmed intentional exit, confidence 99%
- Explorer ran `node-cpu` and returned per-node series
- Alerts showed the honest empty Alertmanager state
- Administration showed supported adapters separately from registered states; Kafka `connected`
- Browser console error hook remained empty
- Frontend rollout briefly opened telemetry-gap findings for replaced pods. Those current anomalies cleared. Detector gaps later returned to 0

Playwright live specs stayed skipped because the SSO credential files are absent. The browser rehearsal used an existing Keycloak session. Opening `/login` later ended that session.

## Before-and-after screenshots

Before (`1.8.7` / `0.2.12`) and after (`1.8.9` / `0.2.13`) images are in [screenshots/demo-readiness](screenshots/demo-readiness/).

| Page | Before | After |
| --- | --- | --- |
| Login | `live-login-dark-1440.png` | `after-login-dark-1440.png` |
| Command Centre | `live-command-centre-dark-1440.png` | `after-command-centre-dark-1440.png` |
| Kubernetes | `live-dashboard-kubernetes-dark-1440.png` | `after-dashboard-kubernetes-dark-1440.png` |
| Kubernetes lower | `live-dashboard-kubernetes-lower-dark-1440.png` | `after-dashboard-kubernetes-lower-dark-1440.png` |
| Kafka | `live-dashboard-kafka-dark-1440.png` | `after-dashboard-kafka-dark-1440.png` |
| Platform health | `live-dashboard-platform-dark-1440.png` | `after-dashboard-platform-dark-1440.png` |
| PostgreSQL | `live-dashboard-postgresql-dark-1440.png` | `after-dashboard-postgresql-dark-1440.png` |
| SQL Server | `live-dashboard-sqlserver-dark-1440.png` | `after-dashboard-sqlserver-dark-1440.png` |
| Elasticsearch | `live-dashboard-elasticsearch-dark-1440.png` | `after-dashboard-elasticsearch-dark-1440.png` |
| Catalogue | `live-dashboard-catalogue-dark-1440.png` | `after-dashboard-catalogue-dark-1440.png` |
| Copilot | `live-copilot-dark-1440.png` | `after-copilot-dark-1440.png` |
| Incidents | `live-incidents-dark-1440.png` | `after-incidents-dark-1440.png` |
| Kafka investigation | `live-investigation-kafka-dark-1440.png` | `after-investigation-kafka-dark-1440.png` |
| Historical investigation | `live-investigation-historical-dark-1440.png` | `after-investigation-historical-dark-1440.png` |
| Explorer | `live-explorer-dark-1440.png` | `after-explorer-dark-1440.png` |
| Alerts | `live-alerts-dark-1440.png` | `after-alerts-dark-1440.png` |
| Data sources | `live-datasources-dark-1440.png` | `after-datasources-dark-1440.png` |

## Regression test results

Frontend `1.8.9` plus the later local administration copy correction:

- `npm run build` passed
- Vitest 36 files / 117 tests passed
- Playwright 20 passed, 8 skipped
- Gateway unittest 15 OK

Earlier backend `0.2.13` publication used the backend regression suite: 353 OK, 8 skipped.

Local Playwright logged `LiveApiError` 503 because the demo web server has no live backend. Those tests still passed.

## Historical reconciliation results

Approved apply of the 975-incident preview is recorded in [SENTINEL_975_RECONCILIATION_REPORT.md](SENTINEL_975_RECONCILIATION_REPORT.md). No incident was deleted. Current store:

| Status | Count |
| --- | --- |
| Open | 55 |
| Resolved | 2319 |
| Retired | 506 |

Open categories: 48 `telemetry_gap`, 4 `collection_failure`, 1 `memory_growth`, 1 `kafka_missing_consumers`, 1 `kafka_consumer_availability`. Current detector anomalies: 2 Kafka criticals.

## Memory investigation

The OOM incident is recorded in [SENTINEL_BACKEND_OOM_REPORT.md](SENTINEL_BACKEND_OOM_REPORT.md). The 3Gi limit covers legitimate scan demand after the history leak. After the `0.2.13` restart, RSS stayed near 350 MiB with `VmHWM` about 385 MiB. The raised limit is not masking unbounded growth.

## Remaining blockers

1. PostgreSQL monitor remains unconfigured until a dedicated read-only DSN is provided.
2. OpenSearch remains unconfigured until a dedicated read-only credential is provided.
3. SQL Server and tracing are absent from the lab.
4. 53 open incidents remain in the historical review queue.
5. Kafka currently has no consumer groups. That is a genuine live finding and a useful demonstration fault.
6. Deployed frontend `1.8.9` still describes some supported adapters as having query flags disabled. Local source corrects that copy and is not yet in a published image.
7. Playwright live e2e remains skipped without SSO credential files.
8. High availability and tenant isolation are not claimed.

## Demonstration script

Follow the 15-minute live path in [SENTINEL_PRODUCT_DEMONSTRATION.md](SENTINEL_PRODUCT_DEMONSTRATION.md).

1. Sign in with SSO and open Command Centre.
2. Show the current Kafka fault, impact, next action and stored RCA.
3. Show that historical review stays separate from current verified faults.
4. Open Kubernetes Operations and walk live capacity, health, CPU, memory, disk, network and restarts.
5. Open the Kafka dashboard and the current Kafka incident.
6. Open the historical retired crashloop investigation.
7. Open platform health, then the unconfigured SQL Server, PostgreSQL and OpenSearch dashboards.
8. Run an Explorer catalogue query, show empty alerts, and show Kafka `connected` on Administration.

If the live estate later has no current verified faults, keep live pages honest and use the labelled local demonstration scenario.

## Evening acceptance checklist

- [ ] Backend `0.2.13` is Ready, restart count 0, RSS well below 3Gi
- [ ] Frontend `1.8.9` replicas are Ready
- [ ] Gateway `0.1.5` replicas are Ready
- [ ] SSO reaches `/overview`
- [ ] Command Centre shows current faults separately from historical review
- [ ] Manual refresh and 30s auto refresh update last refresh
- [ ] Kubernetes dashboard shows live node and workload values
- [ ] Kafka dashboard shows 3 brokers and the current consumer findings
- [ ] SQL Server, PostgreSQL and OpenSearch dashboards stay unconfigured
- [ ] Current Kafka RCA and historical crashloop RCA both open
- [ ] Administration shows Kafka `connected`
- [ ] Browser console has no unexpected errors
- [ ] CNPG cluster remains healthy
- [ ] Rollback images `0.2.12` and `1.8.8` remain available
- [ ] Grok and remediation remain disabled
