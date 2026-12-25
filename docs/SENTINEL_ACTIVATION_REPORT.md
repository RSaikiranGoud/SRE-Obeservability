# Sentinel Stages B–E activation report

**Date:** 25 December 2026  
**Status:** Stages B, C, D and E passed acceptance and remain active. Stages F and G are not activated.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`  
**Images unchanged:** frontend `1.8.0`, gateway `0.1.3`, backend `0.2.3`

Stage A and checkpoint `0fa190b` were approved before this activation. No new images were built. Investigation writes, Grok, analysis POST, remediation, Thanos, SQL Server, Kafka and Elasticsearch stayed disabled.

## Checkpoints

| Stage | Checkpoint | Configuration |
| --- | --- | --- |
| A approved baseline | `0fa190b` | All new flags false |
| B Prometheus catalogue | `c0dce9e` | Backend and gateway telemetry query true |
| C Inventory and namespace reads | `64c81c8` | Inventory flags true; `namespaces` get/list added |
| D Alertmanager | `958147d` | Alertmanager flags true |
| E Loki | recorded with this report | Loki URL, flag and `:3100` egress to `loki-0` |

## Shared validation after every stage

| Check | Result |
| --- | --- |
| Backend `/health` | `0.2.3`, `read_only` |
| Backend `/ready` | ready |
| Collector scans | `last_scan` advanced after each restart; `error` remained null |
| CNPG | `postgresql-cluster` 3/3 healthy |
| SSO and three roles | Viewer, Operator and Administrator succeeded |
| Stored RCA | `064d858d-7292-42e6-afe4-75d9e31d0e96` remained revision 58, confirmed, deterministic |
| Investigation writes | Operator/Administrator 503; Viewer 403 |
| Analysis POST | Administrator 503; Operator/Viewer 403 |
| Browser credentials | No bearer token, API token or password in session payload or browser storage |
| Mutation RBAC | create/update/patch/delete/exec denied |
| Secrets | get secrets denied |
| Mock fallback | Live pages did not show `INC-2041`, `36 nodes` or `KubePodCrashLooping` |

Temporary AD users were created for SSO validation and removed afterwards.

## Stage B — Prometheus

Enabled the bounded catalogue. Left the six-query `/api/telemetry/live` proxy disabled.

### Direct Prometheus comparison

Instant queries at the same timestamp:

| Catalogue id | Unit | Sentinel | Direct Prometheus | Match | Sentinel latency |
| --- | --- | --- | --- | --- | --- |
| `ready-nodes` | nodes | 6 | 6 | yes | 11.3 ms |
| `node-memory` | % | 35.2089, 7 series | 35.2089, 7 series | yes | 4.6 ms |
| `restarts` | restarts/h | 0 | 0 | yes | 6.7 ms |
| `node-cpu` | % | 29.613, 7 series | 29.613, 7 series | yes | 5.7 ms |

Range windows used the console step rules: 5m/30s, 1h/30s, 6h/60s, 24h/300s, 7d/900s. Point counts matched those steps. Aggregate `memory` returned one cluster series at 42.27%. `node-memory` returned seven node series. Environment `prod` was rejected. Client PromQL, step `15`, Thanos and a 30-day/30s range were rejected. Dashboard auto-refresh remained on the existing 10s/30s/1m/Paused control.

Mapped live panels showed `6 nodes`, `0 restarts` and live node memory. Unmapped panels stayed explicitly unavailable.

Screenshots:

- `screenshots/activation/stage-b-dashboard-dark-1440.png`
- `screenshots/activation/stage-b-explorer-dark-1440.png`
- `screenshots/activation/stage-b-command-centre-dark-1440.png`

## Stage C — Kubernetes inventory

Added only `namespaces` get/list. Inventory flag enabled on backend and gateway.

| Kind | Sentinel total | kubectl comparison |
| --- | --- | --- |
| namespaces | 30 | 30 |
| nodes | 6 | 6 |
| deployments | 48 | 48 |
| services | 80 | 80 |
| persistentvolumeclaims | 32 | 32 |
| persistentvolumes | 32 | 32 |
| namespaced pods, `sentinel-ai-sre` | 5 | live Sentinel pods |

Incident-scoped read for `identity/keycloak-0` returned Pod, Node, StatefulSet and Services only. UI Related resources showed `k8s-worker03`, `StatefulSet/keycloak`, `identity/keycloak` and `identity/keycloak-discovery`. Secrets kind, unexpected query keys and incomplete incident scope were rejected.

Cluster-wide `kind=pods` failed closed because the unfiltered PodList is 1.88 MB and the Kubernetes client budget is 1 MB.

Screenshots:

- `screenshots/activation/stage-c-incident-inventory-dark-1440.png`
- `screenshots/activation/stage-c-command-centre-dark-1440.png`

## Stage D — Alertmanager

Read-only Alertmanager integration enabled. Direct Alertmanager `0.33.1` returned 0 alerts and 0 silences. Sentinel returned `status: empty`, `total: 0`, matching fingerprints. Command Centre showed `No firing alerts`. Alerts showed `LIVE ALERTS` and `No live alerts`. Acknowledge and silence buttons were absent. `/api/v1/alerts/silence` and `/api/v1/silences` returned 404.

No live firing, silenced or inhibited alert was present, so severity, fingerprint and correlation fields were validated against the empty Alertmanager payload rather than a synthetic alert. No fault was injected.

Screenshots:

- `screenshots/activation/stage-d-command-centre-dark-1440.png`
- `screenshots/activation/stage-d-alerts-dark-1440.png`

## Stage E — Loki

Configured `http://loki.logging.svc:3100` and egress to pods labelled `app.kubernetes.io/name=loki` and `app.kubernetes.io/component=single-binary` on port 3100.

| Probe | Result |
| --- | --- |
| Loki `/ready` | 200 `ready`, 5.4 ms |
| Loki canary `:3500` | timed out |
| Alloy `:12345` | timed out |
| `identity/keycloak-0` logs | 200, `collected`, 9 lines, `untrusted: true`, 48.8 ms |
| Missing `crashloop-demo` logs | 200, `empty` |
| Browser LogQL query string | 400 |
| Direct Loki last timestamp | matched Sentinel `1798169989.7762892` |
| Wrong namespace query | 0 lines |

Excerpt lines were namespace- and pod-scoped. Raw injection phrases were absent. The phone redactor also replaced some timestamp fragments. `safe_evidence()` still drops string log excerpts from the model prompt. Investigation writes remained disabled, so no live model call was made.

Screenshots:

- `screenshots/activation/stage-e-incident-logs-dark-1440.png`
- `screenshots/activation/stage-e-command-centre-dark-1440.png`
- `screenshots/activation/stage-e-dashboard-dark-1440.png`
- `screenshots/activation/stage-e-explorer-dark-1440.png`
- `screenshots/activation/stage-e-alerts-dark-1440.png`
- `screenshots/activation/stage-e-copilot-dark-1440.png`

## Resource consumption and latency

Settled usage after Stage E: backend 13m / 169Mi, gateway 10m / 48–60Mi, frontend 2m / 6Mi. Catalogue queries stayed under 20 ms except the 7-day CPU range at 112.5 ms. Inventory lists stayed under 80 ms. Alertmanager read 44.2 ms. Loki incident logs 48.8 ms.

Restart spikes reached about 349m backend CPU and then settled.

## Known limitations

1. Shell copy still says Alertmanager and catalogue flags remain off. The deployed frontend `1.8.0` bundle was not rebuilt.
2. Command Centre estate telemetry remains Unavailable. LiveOverview still hardcodes that field.
3. Cluster-wide pod inventory fails closed on the 1 MB Kubernetes response budget.
4. Alertmanager currently has no alerts, so live firing-row rendering was not observed.
5. Loki phone redaction is broader than credential redaction and can mask timestamps.

None of these limitations restored demonstration data or enabled writes.

## Rollback

Roll back one stage at a time. Do not restore demonstration data.

1. Stage E: set `SENTINEL_LOKI_QUERY_ENABLED=false` on backend and gateway. Remove `SENTINEL_LOKI_URL` if required. Restart backend and gateway. Leave Loki NetworkPolicy in place unless separately approved to revert.
2. Stage D: set `SENTINEL_ALERTMANAGER_QUERY_ENABLED=false` on backend and gateway, then restart.
3. Stage C: set `SENTINEL_INVENTORY_QUERY_ENABLED=false` on backend and gateway, then restart. Revert `namespaces` on `sentinel-investigator-read` only if separately required.
4. Stage B: set `SENTINEL_TELEMETRY_QUERY_ENABLED=false` on backend and gateway, then restart.
5. Confirm `/health`, `/ready`, SSO, incident reads and stored RCA revision 58.

Stage A image rollback remains frontend `1.7.0`, gateway `0.1.2` and backend `0.2.2` as recorded in `docs/SENTINEL_RELEASE_VALIDATION.md`.

## Current flags

| Flag | Backend | Gateway |
| --- | --- | --- |
| `SENTINEL_TELEMETRY_QUERY_ENABLED` | true | true |
| `SENTINEL_INVENTORY_QUERY_ENABLED` | true | true |
| `SENTINEL_ALERTMANAGER_QUERY_ENABLED` | true | true |
| `SENTINEL_LOKI_QUERY_ENABLED` | true | true |
| `SENTINEL_LOKI_URL` | `http://loki.logging.svc:3100` | n/a |
| `SENTINEL_LIVE_INVESTIGATE_ENABLED` | n/a | false |
| `SENTINEL_LAB_GROK_ENABLED` | false | n/a |
| `SENTINEL_TELEMETRY_PROXY_ENABLED` | n/a | false |

## Stop

Stages B–E are active. Stop for approval before Stage F and Stage G.
