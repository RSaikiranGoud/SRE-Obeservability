# Sentinel overnight engineering report

**Date:** 24 December 2026  
**Status:** Local programme complete. Nothing was deployed. Activation flags remain false.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com` still runs the previously deployed images.

## 1. Executive summary

Overnight work restored the live Command Centre, prepared the Phase 3C investigation release, and added bounded local adapters for Prometheus/Thanos, Alertmanager, Kubernetes inventory and Loki. Real-world evaluation fixtures and a fault-namespace design were prepared without injecting faults or calling paid models. Data-source administration now shows implemented, disabled and planned states without secrets or fabricated connection tests.

All new live query paths stay disabled by default. Live investigation writes, Grok activation and remediation remain off. The deployed lab was not changed.

## 2. Completed tasks and commits

| Task | Result | Commit |
| --- | --- | --- |
| 1. Command Centre restoration | Live overview restored; compact labels; visual regression; screenshots | `85b7d5b` |
| 2. Phase 3C release preparation | Provider default, RBAC review, rollback plan; writes still disabled | `84daafc` |
| 3. Prometheus and Thanos catalogue | Server-owned queries; live Explorer and mapped Kubernetes panels; flag off | `b492030` |
| 4. Alertmanager adapter | Read-only alerts; Command Centre and Alerts wiring; flag off | `f37b3a6` |
| 5. Kubernetes inventory | Existing client reused; relationships; flag off | `87c38c2` |
| 6. Loki adapter | Incident-scoped logs; redaction and injection defence; flag off | `6a0eba3` |
| 7. Evaluation preparation | Challenging catalogue and fault-namespace design; no faults or paid calls | `bdcd512` |
| 8. Data-source administration | Catalogue and UI states; no fabricated tests | `c1706a3` |
| 9. Security and quality consolidation | Full relevant suites; this report | this checkpoint |

Branch `main` is ahead of origin. Nothing was pushed.

## 3. Files and components changed

Backend: `alertmanager.py`, `telemetry_query.py`, `inventory.py`, `loki.py`, `evaluation_realworld.py`, `config.py`, `main.py`, `engine.py`, `kubernetes.py`, `prometheus.py`.

Gateway: read paths and disabled-by-default flags for catalogue, alerts, inventory and logs.

Frontend: `LiveOverview`, `LiveAlerts`, `LiveCatalogueExplorer`, incident inventory and log panels, administration catalogue, compact live labels, visual regression.

Prepared manifests only: nginx locations, gateway flags, investigator RBAC namespace read, fault-lab namespace. None were applied.

## 4. Architecture decisions

- Keep one FastAPI backend, one Kubernetes client and one LiteLLM investigation path.
- Browsers send catalogue ids and incident ids. They cannot supply PromQL, LogQL, upstream URLs or credentials.
- Existing six-query `/api/telemetry/live` remains backward compatible.
- Live mode never falls back to mock incidents, alerts, metrics or logs.
- Investigation stays advisory. `executed_actions` stays empty.
- New adapters stay behind server flags that default to false.

## 5. Implemented versus simulated versus unavailable

| Capability | Local implementation | Deployed lab | Default flag |
| --- | --- | --- | --- |
| Live Command Centre layout | Implemented | Still previous image | n/a |
| Live incidents, anomalies, stored RCA | Existing live reads | Active | live proxy on |
| Prometheus/Thanos catalogue | Implemented | Not activated | `SENTINEL_TELEMETRY_QUERY_ENABLED=false` |
| Six-query live Prometheus | Existing | Unchanged | telemetry proxy still separately gated |
| Alertmanager | Implemented | Not activated | `SENTINEL_ALERTMANAGER_QUERY_ENABLED=false` |
| Kubernetes inventory | Implemented | Not activated | `SENTINEL_INVENTORY_QUERY_ENABLED=false` |
| Loki investigation logs | Implemented | Not activated | `SENTINEL_LOKI_QUERY_ENABLED=false` |
| Investigate/Reinvestigate | Implemented | Writes blocked | `SENTINEL_LIVE_INVESTIGATE_ENABLED=false` |
| Grok 4.7 lab path | Implemented, gated | Not activated | `SENTINEL_LAB_GROK_ENABLED=false` |
| SQL Server, Elasticsearch, Kafka | Planned | Unavailable | n/a |
| Demo dashboards, demo alerts, demo Explorer | Simulated | Simulated unless later approved | demo default |
| Fault namespace | Designed, not created | Absent | n/a |

If a live request fails or a flag is off, the console shows a labelled unavailable state.

## 6. Test results and skipped tests

Final consolidated run:

| Suite | Result |
| --- | --- |
| `npm run build` | Succeeded |
| `npm run test` | 96 passed, 31 files |
| Gateway unittest | 15 OK |
| Backend unittest discover | 249 OK, 4 skipped |
| `npm run test:e2e` | 19 passed, 6 skipped |

Skipped and not claimed as passed:

- Backend: 4 skipped, including PostgreSQL tests without `SENTINEL_TEST_POSTGRES_URL` and extended cache-compaction unless `SENTINEL_EXTENDED_REGRESSION=1`
- Extended collector simulation was not re-run. Overnight work did not change collector cache retention.
- Playwright live lab tests skipped: Phase 3A live RCA, live Prometheus browser check, Stage 4 live incident surfaces
- No live Prometheus, Thanos, Alertmanager, Loki or Kubernetes estate queries were issued from this workstation
- No paid LiteLLM or Grok evaluation calls were made
- Grok billing remains unverified

## 7. Security findings and resolutions

| Area | Finding | Resolution |
| --- | --- | --- |
| Auth and RBAC | New reads are Viewer routes behind the existing gateway session | Added allowlists; writes remain blocked |
| SSRF | Browser-supplied URLs would be unsafe | Server-owned endpoints only; unexpected query keys rejected |
| CSRF | Investigation POST still needs CSRF and Origin | Unchanged; new routes are GET |
| Secrets | Tokens must stay server-side | Catalogue hides PromQL and URLs; administration rejects credentialed endpoints |
| Prompt injection | Log text is untrusted | Loki excerpts are redacted and instruction phrases replaced; raw logs stay out of the model prompt |
| Query abuse | Unbounded PromQL/LogQL | Catalogue, timeouts, range, series, line and byte limits |
| Resource exhaustion | Inventory and alert lists can grow | 200-item caps and response budgets |
| Data-source isolation | Environment must match cluster | Telemetry catalogue enforces `SENTINEL_CLUSTER` |
| Unsafe recommendations | Model output can over-claim | Grounding unchanged; remediation still advisory |
| Infrastructure writes | Alert silence, kube mutation, remediation | Not implemented; GET/list only |
| API contracts | New routes could break clients | Additive GET routes; existing incident contracts preserved |
| UI regressions | Live Command Centre had become an incident table | Restored layout with visual regression |

Prepared RBAC now includes namespace get/list. That file is not applied.

## 8. Before-and-after UI screenshots

Demo Command Centre, dark 1440:

![Demo Command Centre dark 1440](screenshots/command-centre-restore/command-centre-demo-dark-1440.png)

Live Command Centre after restoration and Alertmanager fixture wiring, dark 1440:

![Live Command Centre dark 1440](screenshots/command-centre-restore/command-centre-live-dark-1440.png)

Additional captures:

- `docs/screenshots/command-centre-restore/command-centre-demo-light-1440.png`
- `docs/screenshots/command-centre-restore/command-centre-live-light-1440.png`
- `docs/screenshots/command-centre-restore/command-centre-demo-dark-390.png`
- `docs/screenshots/command-centre-restore/command-centre-live-dark-390.png`
- `docs/screenshots/command-centre-restore/command-centre-demo-light-390.png`
- `docs/screenshots/command-centre-restore/command-centre-live-light-390.png`
- `docs/screenshots/command-centre-restore/live-alerts-1440.png`
- `docs/screenshots/command-centre-restore/live-incidents-1440.png`
- `docs/screenshots/command-centre-restore/live-incident-detail-1440.png`
- `docs/screenshots/command-centre-restore/live-anomalies-1440.png`
- `docs/screenshots/command-centre-restore/live-copilot-1440.png`

The deployed lab `/overview` was not used as the after image because the restored UI is local only.

## 9. Outstanding blockers

- Visual approval of the restored Command Centre
- Deployment approval for frontend `1.8.0`, gateway `0.1.3` and backend `0.2.3`
- Activation approval for telemetry, Alertmanager, inventory and Loki flags
- Loki endpoint and credential approval
- Investigator RBAC apply for namespace listing
- Grok unattended billing and terms confirmation
- Live Prometheus browser validation still skipped
- SQL Server, Elasticsearch and Kafka adapters remain planned
- Fault namespace creation and any fault injection

## 10. Required deployment and activation approvals

Do not deploy until explicitly approved. After approval, keep these false unless a later activation is separately approved:

- `SENTINEL_LIVE_INVESTIGATE_ENABLED`
- `SENTINEL_LAB_GROK_ENABLED`
- `SENTINEL_TELEMETRY_PROXY_ENABLED`
- `SENTINEL_TELEMETRY_QUERY_ENABLED`
- `SENTINEL_ALERTMANAGER_QUERY_ENABLED`
- `SENTINEL_INVENTORY_QUERY_ENABLED`
- `SENTINEL_LOKI_QUERY_ENABLED`

Proposed images, not built:

| Image | Proposed tag | Rollback |
| --- | --- | --- |
| Frontend | `1.8.0` | `1.7.0@sha256:34ee645d6883b506866a2d19aac65b9a355597a5ac8999ab630a44d916212dcf` |
| Gateway | `0.1.3` | `0.1.2@sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| Backend | `0.2.3` | `0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

## 11. Recommended next engineering priorities

1. Visual review of the restored Command Centre.
2. Deploy restored UI and Phase 3C with all write and query flags still false.
3. After deployment, activate one read path at a time: telemetry catalogue, then Alertmanager, then inventory, then Loki.
4. Run the five existing lab incidents through stored RCA review. Do not inject faults.
5. Approve or reject the fault-namespace design before any later injection stage.
6. Keep Flash-Lite as the routine model. Do not enable continuous Grok investigations.

## 12. Rollback procedures

Local rollback:

1. `git revert` the overnight commits from newest to oldest, or reset the local branch to `52de0de` if that is explicitly requested.
2. Leave untracked audit files and `.cursor/mcp.json` untouched.

Deployed rollback, only if a later approved deploy occurs:

1. Restore frontend `1.7.0` digest above.
2. Restore gateway `0.1.2` if `0.1.3` was deployed.
3. Restore backend `0.2.2` if `0.2.3` was deployed.
4. Leave all investigation write and new query flags disabled.

No deployed Kubernetes, Keycloak, Harbor, CNPG, LiteLLM or Active Directory change was made overnight.
