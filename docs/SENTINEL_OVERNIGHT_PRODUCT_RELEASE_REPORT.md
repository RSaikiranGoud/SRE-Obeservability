# Sentinel overnight product release report

**Date:** 26 December 2026  
**Programme:** Overnight deployment and product engineering  
**Approved checkpoint reviewed:** `23451af`  
**Current local source revision:** `ee4f95f`  
**Lab deploy of overnight source:** performed  
**High availability:** not claimed  
**Tenant isolation:** not claimed  
**Grok / remediation / historical reconciliation:** disabled

## 1. Executive summary

Overnight work continued from the approved `23451af` checkpoint. Local product engineering completed the remaining adapter, correlation, cluster, onboarding, self-observability, dashboard-template, CI and documentation workstreams. After a current project-scoped Harbor robot was created, detector `0.2.8` was published, shadow-validated and then replaced by the consolidated lab release.

Publication used temporary robot `robot$sentinel+overnight-release-push`. The robot was deleted after the last push and `/v2/` then returned 401. Harbor administrator credentials were used only to mint that project-scoped robot and were not used for `docker push`. Persistence stayed disabled. Historical incidents were not reconciled.

Backend `0.2.9` was rolled back after smoke checks showed incident paging stopped at 500 rows. Backend `0.2.10` restored paging and is the running lab backend.

## 2. Exact deployed application versions and image digests

These are the images currently running in namespace `sentinel-ai-sre`.

| Component | Image |
| --- | --- |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.10@sha256:587e6593e6d57974f088ef72a84d5456bb423f4c9e61260a2185931323b69990` |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.4@sha256:3253cf6593e26097a0b5f0d35579cb472e65f66c78842e415651441c42719454` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.5@sha256:23f4e80ea7e003f6bdaf1e8ef8d21215b964d6e7c1d21ac3916dd9e12f0b3409` |

Failed candidates, not rollback targets:

- backend `0.2.7@sha256:7fe4a46969aadc5b9d9e6fbf1ca279bf96c4f90cbb49f3f6c889928ac5028148`
- backend `0.2.9@sha256:cda098d5f18fe2c6d95696ae0d51c310fd42caae25df176517e2650c3e550460`

Shadow-validated detector image: `sentinel:0.2.8@sha256:392e0009432e2f343b52b39f01412904f54081b21ebcbfba8f5f9afa19aa8f24`.

Previous known-good rollback images remain `0.2.6` / `1.8.2` / `0.1.4`.

Live ConfigMap flags observed without printing secrets: `SENTINEL_CLUSTER=aurowise`, `SENTINEL_LLM_MAX_CALLS=1`, `SENTINEL_LAB_GROK_ENABLED=false`, `SENTINEL_DETECTOR_SHADOW_ENABLED=true`, `SENTINEL_INCIDENT_PERSISTENCE_ENABLED=false`, `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED=false`. SQL Server, Kafka, Elasticsearch, PostgreSQL monitor and tracing endpoints remain unset.

## 3. Repository commits and source revisions

Overnight local commits after `23451af`, not pushed to remote `main`:

| Commit | Workstream |
| --- | --- |
| `a67db47` | SQL Server, Kafka and Elasticsearch read-only intelligence workflows |
| `e702ad0` | Read-only PostgreSQL adapter independent of CNPG |
| `a44032e` | Disabled-by-default Jaeger and Tempo query adapter |
| `c0b63ae` | Cross-platform correlation only when dependency evidence is present |
| `b8564a7` | Cluster registration and server-enforced incident scoping |
| `4b97a8a` | Guided first-time setup that keeps credentials server-side |
| `c68994d` | Sentinel process metrics that are not estate detector inputs |
| `b55caab` | Technology-specific PostgreSQL, Elasticsearch and Kafka demonstration dashboards |
| `893276f` | CI gates, SBOM generation and command-centre end-to-end checks |
| `73effce` | Product documentation, demonstration screenshots and this report |
| `9a69275` | Overnight report source-revision correction |
| `b366ede` | Overnight report alignment with the latest local source revision |
| `b692f88` | Published detector `0.2.8` digest pin after shadow validation |
| `8ee88d9` | Incident list paging beyond the first store batch |
| `b00a1be` | Consolidated lab image pins and authenticated API allowlist |
| `e90d5e0` | Overnight lab release, rollback targets and remaining gated work |
| `f3c4fa6` | Overnight report alignment with the latest local source revision |
| `38ed468` | Overnight report source-revision correction |
| `da18a93` | Overnight report alignment with the recorded local source revision |
| `ee4f95f` | Overnight report source-revision record |

`origin/main` was not updated. Untracked leftovers were left uncommitted: `.cursor/mcp.json`, `backend/artifacts/evaluation/phase3b2-src-backup/`, `docs/SENTINEL_BACKEND_ARCHITECTURE_AUDIT.md`, `docs/SENTINEL_BACKEND_INTEGRATION_ASSESSMENT.md`.

## 4. Completed and incomplete workstreams

| Priority | Status |
| --- | --- |
| 1 Consolidated Kubernetes deployment | Complete. Lab is Ready on backend `0.2.10`, frontend `1.8.4` and gateway `0.1.5`. Persistence remains disabled. |
| 2 MVP acceptance | Reviewed against the implementation. Publication and `0.2.8` shadow observation completed. Remaining blockers are persistence approval and lab activation of later adapters. |
| 3 SQL Server, Kafka and Elasticsearch intelligence | Implemented locally, including specialised demonstration dashboards. |
| 4 PostgreSQL intelligence | Implemented locally and validated against a disposable PostgreSQL instance. |
| 5 Distributed tracing | Jaeger and Tempo query adapter implemented and disabled until an endpoint is authorised. |
| 6 Cross-platform incident correlation | Implemented with dependency evidence. Causation is not claimed from time alone. |
| 7 Multi-cluster and environment management | Registry and server-side scoping implemented. Tenant isolation is not claimed. |
| 8 Customer onboarding and administration | Nine-step setup implemented. Credentials stay server-side. |
| 9 Sentinel self-observability | `/metrics`, scrape annotations and platform alert guidance implemented. |
| 10 Enterprise release hardening | Helm, secrets, RBAC, query limits and rollback documentation reviewed. HA is not claimed. |
| 11 Automated CI and release engineering | Quality workflow, SBOM and licence inventory updated. |
| 12 Documentation and product demonstration | Product guides, demonstration path and screenshots prepared. |

## 5. Live versus implemented versus unconfigured capabilities

| Capability | Live in lab | Implemented locally | Unconfigured or gated |
| --- | --- | --- | --- |
| SSO, Keycloak and RBAC | Live login page reachable | Gateway implemented | Workspace screenshots need an authorised session |
| Command centre, live incidents, stored RCA | Running on `0.2.10` / `1.8.4` / `0.1.5` | Overnight adapters deployed | Persistence remains disabled |
| Prometheus dashboards and Explorer | Existing lab path | Demo templates updated locally | Live dashboard backend switching stays off by default |
| Alertmanager, Loki, Kubernetes inventory | Existing lab integrations preserved | Adapters remain in source | Query flags stay independently gated |
| SQL Server, Kafka, Elasticsearch | Live endpoints unset; catalogue reports unconfigured | Adapters and dashboards implemented | Honest unconfigured state |
| PostgreSQL monitor adapter | Unset; catalogue reports unconfigured | Implemented | Must not use the incident-store DSN |
| Jaeger / Tempo | Unset; catalogue reports unconfigured | Query adapter implemented | Disabled until `SENTINEL_TRACING_URL` is authorised |
| Detector `0.2.8` shadow | Completed on `0.2.8`, then superseded by `0.2.10` | Cadence correction published and observed | Persistence still disabled |
| Grok, remediation, historical reconciliation | Disabled | Remain disabled | Separate approval required |

No extra databases or middleware were installed into the lab.

## 6. Detector shadow-validation results

Live `0.2.8` shadow validation ran with persistence disabled. Open incidents stayed at 975. A brief three-candidate `telemetry_gap` sample cleared. Restart kept `/ready` healthy and gap count at 0. Persistence was not enabled.

Local automated shadow and cadence tests remain in the backend suite. They are not a substitute for the bounded live observation window. Persistence activation files were not applied. Historical incidents and deployment-induced leftovers were not bulk-reconciled.

## 7. Integration and regression test results

Results recorded during this overnight programme:

| Check | Result |
| --- | --- |
| Backend unittest | Paging, contract and digest-pin tests OK. Full suite was not rerun after the last pin corrections because it previously invoked the evaluation SDK path. |
| Gateway unittest | 15 OK |
| Frontend `npm run build` | Passed |
| Vitest | 106 passed |
| Playwright | 19 passed, 6 live skipped |
| Helm lint | Passed earlier in the programme |
| Disposable PostgreSQL | `postgresql_disposable_validate_ok` |
| Disposable SQL Server, Kafka and Elasticsearch | Previously `platform_integration_validate_ok` |
| Extended cache-compaction | Not rerun. Collector cache retention did not change. |
| Paid model evaluation | Not run |

This continuation reran the frontend build, Vitest, gateway tests and Playwright. Live smoke checks confirmed `/health` `0.2.10`, `/ready`, 975 open incidents, paging `500+475`, and unconfigured SQL/Kafka/Elasticsearch/PostgreSQL/tracing catalogue rows.

## 8. Screenshots

Demonstration screenshots are labelled as demonstration fixtures. They are not live lab telemetry.

| Surface | File |
| --- | --- |
| Command centre | [demo-command-centre.png](screenshots/overnight/demo-command-centre.png) |
| First-time setup | [demo-setup.png](screenshots/overnight/demo-setup.png) |
| Dashboards | [demo-dashboards.png](screenshots/overnight/demo-dashboards.png) |
| Kubernetes dashboard | [demo-dashboard-kubernetes.png](screenshots/overnight/demo-dashboard-kubernetes.png) |
| SQL Server dashboard | [demo-dashboard-sqlserver.png](screenshots/overnight/demo-dashboard-sqlserver.png) |
| PostgreSQL dashboard | [demo-dashboard-postgresql.png](screenshots/overnight/demo-dashboard-postgresql.png) |
| Elasticsearch dashboard | [demo-dashboard-elasticsearch.png](screenshots/overnight/demo-dashboard-elasticsearch.png) |
| Kafka dashboard | [demo-dashboard-kafka.png](screenshots/overnight/demo-dashboard-kafka.png) |
| Explorer | [demo-explore.png](screenshots/overnight/demo-explore.png) |
| Alerts | [demo-alerts.png](screenshots/overnight/demo-alerts.png) |
| Incidents | [demo-incidents.png](screenshots/overnight/demo-incidents.png) |
| Incident detail | [demo-incident-detail.png](screenshots/overnight/demo-incident-detail.png) |
| Copilot | [demo-copilot.png](screenshots/overnight/demo-copilot.png) |
| Anomalies | [demo-anomalies.png](screenshots/overnight/demo-anomalies.png) |
| Administration | [demo-administration.png](screenshots/overnight/demo-administration.png) |
| Data sources | [demo-datasources.png](screenshots/overnight/demo-datasources.png) |
| System health | [demo-system-health.png](screenshots/overnight/demo-system-health.png) |
| Local login | [demo-login.png](screenshots/overnight/demo-login.png) |
| Live lab login | [lab-login.png](screenshots/overnight/lab-login.png) |

The live lab login page showed Aurowise Keycloak. Unauthenticated `/api/sentinel/health` returned 401. Authenticated live workspace screenshots were not captured.

## 9. Security assessment

- Backend bearer token stayed server-side.
- Setup and administration do not collect passwords, DSNs or API tokens.
- Adapter queries remain server-owned and read-only.
- Tracing, PostgreSQL, SQL Server, Kafka and Elasticsearch stay unconfigured in the lab until approved endpoints and least-privileged credentials exist.
- Grok, remediation and historical reconciliation stayed disabled.
- Harbor administrator credentials were used only to mint the overnight project-scoped robot. Revoked robots were not reused for publication.
- Tenant isolation and HA are not claimed.
- SBOM licence inventory is in [SENTINEL_SBOM.json](SENTINEL_SBOM.json). Forty-two frontend packages remain `UNKNOWN` where local metadata did not declare a licence.

## 10. MVP acceptance checklist

| Item | Result |
| --- | --- |
| Fresh installation | Validated earlier on disposable kind with the Helm chart |
| Upgrade and rollback | Chart upgrade and rollback validated on disposable kind. Lab `0.2.9` was rolled back to `0.2.8` after a paging regression. |
| SSO and role enforcement | Lab login and gateway remain deployed. Unauthenticated API reads return 401. |
| Data-source configuration | Live catalogue reports SQL Server, Kafka, Elasticsearch, PostgreSQL and tracing as unconfigured. |
| Live telemetry ingestion | Existing lab Prometheus path preserved. Overnight adapters are present and unconfigured. |
| Anomaly detection | Live `0.2.8` shadow ran with no gap storm. `0.2.10` remains in shadow with persistence disabled. |
| Incident persistence | Disabled on the running `0.2.10` release. Persistence activation stays gated. |
| RCA and evidence grounding | Local investigation contracts preserved. No paid model evaluation overnight. |
| Recovery and retirement | Lifecycle states preserved. No bulk reconciliation. |
| Secret management | Secrets stay in cluster configuration. Browser storage is not used for credentials. |
| API compatibility | Existing `/api/v1` contracts preserved. New cluster and metrics routes are additive. |
| Database migrations | Idempotent `Store.open()` bootstrap. No destructive migration. |
| Backup and recovery | Documented. Lab database was not mutated by this overnight run. |
| Sentinel operational health | `/metrics` is in the running `0.2.10` image. |

## 11. Known limitations

- Backend remains one replica with Recreate.
- Tenant isolation is not implemented.
- One backend instance collects one cluster.
- Tracing stays disabled until an endpoint is authorised.
- Live dashboard and Explorer backend switching is not enabled by default.
- Demonstration dashboards use labelled fixtures.
- Incident persistence remains disabled, so leftover open incidents stay in place.
- SQL Server, Kafka, Elasticsearch, PostgreSQL monitor and tracing stay unconfigured until approved endpoints exist.
- High availability is not claimed.
- Frontend SBOM still contains packages with unknown licences.

## 12. Outstanding infrastructure approvals

1. Review shadow results before any persistence activation.
2. Authorise SQL Server, Kafka, Elasticsearch, PostgreSQL monitor or tracing endpoints only where least-privileged credentials already exist.
3. Keep Grok, remediation and historical reconciliation disabled until separately approved.

## 13. Rollback procedures

Backend `0.2.9` was rolled back to shadow-validated `0.2.8` after incident paging stopped at 500 rows. `0.2.10` then restored paging.

If the current release fails, restore:

```text
backend  0.2.8@sha256:392e0009432e2f343b52b39f01412904f54081b21ebcbfba8f5f9afa19aa8f24
frontend 1.8.2@sha256:8aab92e843b17886f2c10e8c508541322ab76a078ce4a9d55c926886587b958f
gateway  0.1.4@sha256:56b4795df4242444b4599e33a02f413d36e801818a7b46ab1dcc7db9bf13bfc5
```

The previous full known-good set remains `0.2.6` / `1.8.2` / `0.1.4`.

If a later approved rollout fails, restore those digest-pinned images or run `helm rollback` for a Helm release. Rollback does not rewrite incident history. See [SENTINEL_UPGRADE_ROLLBACK.md](SENTINEL_UPGRADE_ROLLBACK.md).

## 14. Recommended next engineering priorities

1. Review `0.2.10` shadow results before any persistence activation.
2. Activate SQL Server, Kafka, Elasticsearch and PostgreSQL connections only where approved endpoints already exist.
3. Keep tracing disabled until a Jaeger or Tempo endpoint is authorised.
4. Add server-side tenant isolation tests before any multi-tenancy claim.
5. Prove collector coordination before more than one backend replica.
6. Close remaining unknown frontend licences from installed package metadata.
7. Capture authenticated live lab workspace screenshots after SSO.

Product documentation prepared overnight:

- [SENTINEL_PRODUCT_ARCHITECTURE.md](SENTINEL_PRODUCT_ARCHITECTURE.md)
- [SENTINEL_HELM_INSTALL.md](SENTINEL_HELM_INSTALL.md)
- [SENTINEL_ADMINISTRATION.md](SENTINEL_ADMINISTRATION.md)
- [SENTINEL_DATASOURCE_ADMINISTRATION.md](SENTINEL_DATASOURCE_ADMINISTRATION.md)
- [SENTINEL_INVESTIGATION_WORKFLOW.md](SENTINEL_INVESTIGATION_WORKFLOW.md)
- [SENTINEL_SECURITY_ARCHITECTURE.md](SENTINEL_SECURITY_ARCHITECTURE.md)
- [SENTINEL_UPGRADE_ROLLBACK.md](SENTINEL_UPGRADE_ROLLBACK.md)
- [SENTINEL_TROUBLESHOOTING.md](SENTINEL_TROUBLESHOOTING.md)
- [SENTINEL_MVP_RELEASE.md](SENTINEL_MVP_RELEASE.md)
- [SENTINEL_PRODUCT_DEMONSTRATION.md](SENTINEL_PRODUCT_DEMONSTRATION.md)
- [SENTINEL_SELF_OBSERVABILITY.md](SENTINEL_SELF_OBSERVABILITY.md)
