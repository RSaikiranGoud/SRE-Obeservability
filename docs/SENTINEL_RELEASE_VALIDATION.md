# Sentinel integration and release validation

**Date:** 25 December 2026  
**Status:** Release blockers are resolved. Immutable images are published. Stage A is deployed with every new integration and investigation flag disabled. Stages B–G are prepared and not activated.  
**HEAD at image build:** `477b11a`  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com` runs frontend `1.8.0`, gateway `0.1.3` and backend `0.2.3`.

## 1. Release blockers resolved

| Finding | Correction |
| --- | --- |
| Missing nginx allowlist for investigation models, catalogue, alerts, inventory and logs | Authenticated routes added in `k8s/nginx-auth-configmap.yaml` and `nginx.conf`. Unknown `/api/` paths still 404. |
| Live Kubernetes Operations rendered bundled fixture metrics | Live panels fail closed. Fixture series are not loaded. |
| Fabricated worker-03 / Elasticsearch synopsis in live mode | Live synopsis shows `Live dashboard synopsis is unavailable. Demonstration findings were not loaded.` |
| Panel mapping used display titles only | Stable panel ids are preferred: `ready-nodes`, `window-restarts`, `memory-capacity`, `memory-ranking`, `memory-trend`. |
| Unsupported or unavailable panels could show fixture or zero values | Unsupported panels say they are not connected. Unavailable mapped panels say demonstration values were not loaded. |
| Simulated / live badges ignored source status | Catalogue, Explorer and Alerts badges follow the actual enabled or unavailable source. |
| Incident inventory collected the whole namespace | `scope=incident` reads the incident pod, namespace services, node and owner workload only. |
| Live pages could fall back to demonstration data | Live mode never loads demo incident ids, demo alerts or fixture dashboard series. |

Session enforcement, route-level RBAC and server-side credentials are preserved. The approved Command Centre and Sentinel design system are unchanged.

## 2. Release validation

Checkpoint: `477b11a` Resolve release blockers for live dashboard isolation, nginx allowlists and incident-scoped inventory.

| Suite | Result |
| --- | --- |
| `npm run build` | Succeeded |
| Frontend unit tests | 97 passed |
| Gateway tests | 15 passed |
| Backend tests | 255 passed, 4 skipped |
| Playwright | 19 passed, 6 skipped |

Local live mode without a gateway session showed labelled unavailable states and did not load `INC-2041`. Demo Kubernetes Operations still showed fixtures on the demo server.

Corrected local screenshots remain under `docs/screenshots/release-review/`. Deployed Stage A screenshots:

| Surface | File |
| --- | --- |
| Command Centre | `screenshots/release-review/deployed-command-centre-dark-1440.png` |
| Kubernetes Operations | `screenshots/release-review/deployed-dashboard-dark-1440.png` |
| Explorer | `screenshots/release-review/deployed-explorer-dark-1440.png` |
| Alerts | `screenshots/release-review/deployed-alerts-dark-1440.png` |
| Copilot | `screenshots/release-review/deployed-copilot-dark-1440.png` |

Deployed Command Centre shows the restored three operator questions, live incidents, unavailable firing alerts and stored investigation findings. Deployed Kubernetes Operations shows unavailable mapped panels and unsupported workloads, with no fixture node counts. Explorer and Alerts show labelled 503 unavailable states. Copilot shows stored confirmed RCA revision 58 for `064d858d-7292-42e6-afe4-75d9e31d0e96`.

## 3. Immutable images

Built on `linux-jumpbox01` from `git archive` of `477b11a`. Harbor publication used a temporary project-scoped robot. The robot was revoked after push. Passwords were not retrieved into chat.

| Image | Tag | Digest | Architecture | Embedded version |
| --- | --- | --- | --- | --- |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.0` | `sha256:bfad056c9412bfd4a964df2c23f15ff9251dfb755129565b502ab5f28eef3ad9` | linux/amd64 | live build `VITE_SERVICE_MODE=live`, `VITE_LIVE_API_ENABLED=true` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.3` | `sha256:bd8e61bde75852e32b7caf7ecbabca5e36818900565b3f014f0eba9fcca45ac8` | linux/amd64 | 0.1.3 |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.3` | `sha256:543eb668e3b4e20ea0986ff44265bc7e3ca1d3ffec2662ca1c2cf84cd68e30c9` | linux/amd64 | 0.2.3 |

Digest pins:

- `k8s/deployment.yaml`
- `k8s/auth-gateway.prepared.yaml`
- `backend/deploy/deployment.yaml`

## 4. Stage A deployment

Applied with all new flags disabled:

- frontend nginx ConfigMap
- backend ConfigMap and Deployment
- gateway prepared manifest
- frontend Deployment

Preserved live incidents, anomalies and stored RCA. Confirmed investigation `064d858d-7292-42e6-afe4-75d9e31d0e96` remains revision 58, status `confirmed`, source `deterministic`. Command Centre reported 812 open incidents after rollout.

### Flags after Stage A

| Flag | Backend | Gateway |
| --- | --- | --- |
| `SENTINEL_TELEMETRY_QUERY_ENABLED` | false | false |
| `SENTINEL_ALERTMANAGER_QUERY_ENABLED` | false | false |
| `SENTINEL_INVENTORY_QUERY_ENABLED` | false | false |
| `SENTINEL_LOKI_QUERY_ENABLED` | false | false |
| `SENTINEL_LIVE_INVESTIGATE_ENABLED` | n/a | false |
| `SENTINEL_LAB_GROK_ENABLED` | false | n/a |
| `SENTINEL_TELEMETRY_PROXY_ENABLED` | n/a | false |
| `SENTINEL_INVESTIGATION_PROVIDER` | litellm | n/a |

### Stage A validation

| Check | Result |
| --- | --- |
| SSO | Keycloak login succeeded for temporary Viewer, Operator and Administrator users. Those users were removed after validation. |
| Three roles | Session roles matched `Viewer`, `Operator` and `Administrator`. |
| Restored Command Centre | `/overview` showed Operations command centre, What is broken, What is the impact and What to do next. |
| Incident and stored RCA reads | All three roles received 200 for incidents and stored investigation. |
| Investigation models | Authenticated `GET /api/v1/investigation/models` returned 200. |
| Disabled catalogue, alerts, inventory, logs | Authenticated requests returned 503. |
| Disabled investigation writes | Operator and Administrator investigate returned 503. Viewer returned 403. |
| CSRF | Investigate without CSRF returned 403. |
| Analysis writes | Administrator analysis returned 503. Operator and Viewer returned 403. |
| Backend health | `/health` `{"status":"alive","version":"0.2.3","mode":"read_only"}`. `/ready` ready. |
| Collector scans | `last_scan` advanced from `1798168976.1330447` to `1798169276.134503` with `error: null`. |
| CNPG | `postgresql-cluster` 3/3 healthy. |
| Resource consumption | Backend 5m / 165Mi. Gateway 4m / 54–62Mi. Frontend 1m / 6Mi. |
| Route isolation | Unauthenticated new routes 401. Unknown `/api/v1/not-allowlisted` 404. `/api/sentinel/auth-config` 200. |
| Browser credentials | Session payload and browser storage contained no bearer token, API token or password. |
| Demo fallback | Deployed live pages did not show `INC-2041` or the fabricated worker-03 synopsis. |
| RBAC | Investigator still cannot list namespaces or read secrets. |
| Loki egress | Backend NetworkPolicy still has no Loki `:3100` rule. |

Temporary AD users `stagea-viewer`, `stagea-operator` and `stagea-admin` were created for this validation and deleted afterwards. Credential files were removed from the workstation temporary directory.

No critical check failed. Rollback was not required.

## 5. Rollback

Previous images, recorded before Stage A:

| Component | Previous image |
| --- | --- |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.7.0@sha256:34ee645d6883b506866a2d19aac65b9a355597a5ac8999ab630a44d916212dcf` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.2@sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

If a later critical check fails:

1. Restore frontend `1.7.0` digest above and the previous nginx ConfigMap from git `4e9e971` or the pre-deploy ConfigMap backup.
2. Restore gateway `0.1.2` digest above.
3. Restore backend `0.2.2` digest above.
4. Keep every new query and write flag false.
5. Confirm `/health`, `/ready`, SSO, incident reads and stored RCA revision 58.

Do not roll back the CNPG cluster or delete investigation history.

## 6. Stages B–G prepared, not activated

Individual prepared changes and acceptance tests are in [SENTINEL_ACTIVATION_STAGES.md](SENTINEL_ACTIVATION_STAGES.md) and `k8s/activation/`.

| Stage | Prepared change | Activation state |
| --- | --- | --- |
| B Prometheus dashboards and Explorer | `k8s/activation/stage-b-telemetry.prepared.yaml` | Not activated |
| C Inventory and namespace RBAC | `k8s/activation/stage-c-inventory.prepared.yaml` | Not activated |
| D Alertmanager read-only | `k8s/activation/stage-d-alertmanager.prepared.yaml` | Not activated |
| E Loki URL and NetworkPolicy | `k8s/activation/stage-e-loki.prepared.yaml` | Not activated |
| F Manual deterministic and LiteLLM investigations | `k8s/activation/stage-f-investigate.prepared.yaml` | Not activated |
| G Grok 4.7 lab investigations | `k8s/activation/stage-g-grok.prepared.yaml` | Not activated; billing unconfirmed |

Thanos, SQL Server, Elasticsearch and Kafka remain deferred. No fault injection, autonomous remediation or scheduled Grok investigations.

## 7. Approval checklist

- [x] Visual approval of the restored Command Centre
- [x] Pre-deploy nginx, dashboard and inventory fixes
- [x] Jump-box image builds for frontend `1.8.0`, gateway `0.1.3` and backend `0.2.3`
- [x] Immutable digest pins recorded
- [x] Stage A deployment with all new flags disabled
- [ ] Authorise Stage B Prometheus catalogue activation
- [ ] Authorise Stage C inventory activation and namespace RBAC
- [ ] Authorise Stage D Alertmanager activation
- [ ] Authorise Loki URL, NetworkPolicy egress and Stage E activation
- [ ] Authorise Stage F deterministic and LiteLLM investigation writes
- [ ] Confirm Grok 4.7 supported usage and billing before Stage G
- [ ] Authorise later read-only investigation of the five lab incidents
- [x] Keep SQL Server, Elasticsearch and Kafka unimplemented
- [x] Keep fault injection and the fault-lab namespace unapplied

## Stop

Stage A deployment validation is complete. Do not enable Stages B–G, retrieve secrets, run paid model evaluations or inject faults until the next stage is approved.
