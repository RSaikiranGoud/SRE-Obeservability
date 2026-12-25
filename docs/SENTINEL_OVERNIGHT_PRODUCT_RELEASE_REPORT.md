# Sentinel overnight product release report

**Date:** 25 December 2026  
**Programme:** Overnight deployment and product engineering  
**Approved checkpoint reviewed:** `23451af`  
**Local HEAD after overnight commits:** `9a69275`  
**Lab deploy of overnight source:** not performed  
**High availability:** not claimed  
**Tenant isolation:** not claimed  
**Grok / remediation / historical reconciliation:** disabled

## 1. Executive summary

Overnight work continued from the approved `23451af` checkpoint. Local product engineering completed the remaining adapter, correlation, cluster, onboarding, self-observability, dashboard-template, CI and documentation workstreams. The Aurowise lab remains on the last known-good release because Harbor publication credentials were unavailable.

Harbor `https://harbor.k8s.ad.aurowise.com/v2/` returned 401. Jumpbox `linux-jumpbox01` remained reachable. Revoked robots and Harbor administrator credentials were not used. Detector `0.2.8` was not published, shadow-validated or activated. Persistence stayed disabled for that candidate. Historical incidents were not reconciled.

The lab stayed Ready on backend `0.2.6`, frontend `1.8.2` and gateway `0.1.4`. No rollback was required because no new lab rollout started.

## 2. Exact deployed application versions and image digests

These are the images currently running in namespace `sentinel-ai-sre`. They were recorded, not changed.

| Component | Image |
| --- | --- |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.6@sha256:db30cc7e6b42ecfc2a712146d45861993e60a11c32e48b0e59df6c6d0f30b4fe` |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.2@sha256:8aab92e843b17886f2c10e8c508541322ab76a078ce4a9d55c926886587b958f` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.4@sha256:56b4795df4242444b4599e33a02f413d36e801818a7b46ab1dcc7db9bf13bfc5` |

Failed candidate, not a rollback target: backend `0.2.7@sha256:7fe4a46969aadc5b9d9e6fbf1ca279bf96c4f90cbb49f3f6c889928ac5028148`.

Unpublished detector candidate: local image `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.8`, local image ID `sha256:392e0009432e2f343b52b39f01412904f54081b21ebcbfba8f5f9afa19aa8f24`. Registry digest remains `PENDING_APPROVED_BUILD`. That image was built from `6fa4db1` and does not include later overnight adapters.

Live ConfigMap flags observed without printing secrets: `SENTINEL_CLUSTER=aurowise`, `SENTINEL_LLM_MAX_CALLS=1`, `SENTINEL_LAB_GROK_ENABLED=false`. SQL Server, Kafka, Elasticsearch, PostgreSQL monitor and tracing endpoints were unset in the live ConfigMap.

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

`origin/main` was not updated. Untracked leftovers were left uncommitted: `.cursor/mcp.json`, `backend/artifacts/evaluation/phase3b2-src-backup/`, `docs/SENTINEL_BACKEND_ARCHITECTURE_AUDIT.md`, `docs/SENTINEL_BACKEND_INTEGRATION_ASSESSMENT.md`.

## 4. Completed and incomplete workstreams

| Priority | Status |
| --- | --- |
| 1 Consolidated Kubernetes deployment | Incomplete. Harbor authentication unavailable. Lab left on last known-good images. |
| 2 MVP acceptance | Reviewed against the implementation. Genuine remaining blockers are publication, shadow observation and lab activation of later adapters. |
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
| Command centre, live incidents, stored RCA | Running on `0.2.6` / `1.8.2` / `0.1.4` | Later source not deployed | Overnight adapters not in the running image |
| Prometheus dashboards and Explorer | Existing lab path | Demo templates updated locally | Live dashboard backend switching stays off by default |
| Alertmanager, Loki, Kubernetes inventory | Existing lab integrations preserved | Adapters remain in source | Query flags stay independently gated |
| SQL Server, Kafka, Elasticsearch | Templates exist; live endpoints unset | Adapters and dashboards implemented | Honest unconfigured state |
| PostgreSQL monitor adapter | Unset | Implemented | Must not use the incident-store DSN |
| Jaeger / Tempo | Unset | Query adapter implemented | Disabled until `SENTINEL_TRACING_URL` is authorised |
| Detector `0.2.8` shadow | Not running | Cadence correction and local image exist | Publication blocked |
| Grok, remediation, historical reconciliation | Disabled | Remain disabled | Separate approval required |

No extra databases or middleware were installed into the lab.

## 6. Detector shadow-validation results

Live `0.2.8` shadow validation was not started. The image is unpublished, so a digest-pinned shadow deploy could not be prepared.

Local automated shadow and cadence tests remain in the backend suite. They are not a substitute for the bounded live observation window. Persistence activation files were not applied. Historical incidents and deployment-induced leftovers were not bulk-reconciled.

## 7. Integration and regression test results

Results recorded during this overnight programme:

| Check | Result |
| --- | --- |
| Backend unittest | 351 tests, OK, 8 skipped |
| Gateway unittest | 15 OK |
| Frontend `npm run build` | Passed |
| Vitest | 106 passed |
| Playwright | 19 passed, 6 live skipped |
| Helm lint | Passed earlier in the programme |
| Disposable PostgreSQL | `postgresql_disposable_validate_ok` |
| Disposable SQL Server, Kafka and Elasticsearch | Previously `platform_integration_validate_ok` |
| Extended cache-compaction | Not rerun. Collector cache retention did not change. |
| Paid model evaluation | Not run |

This continuation reran the frontend build, Vitest, gateway tests and Playwright after the dashboard and catalogue changes. The backend suite was not rerun in this continuation because backend code did not change.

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
- Harbor administrator credentials and revoked robots were not used.
- Tenant isolation and HA are not claimed.
- SBOM licence inventory is in [SENTINEL_SBOM.json](SENTINEL_SBOM.json). Forty-two frontend packages remain `UNKNOWN` where local metadata did not declare a licence.

## 10. MVP acceptance checklist

| Item | Result |
| --- | --- |
| Fresh installation | Validated earlier on disposable kind with the Helm chart |
| Upgrade and rollback | Chart upgrade and rollback validated on disposable kind. Lab remains on last known-good images. |
| SSO and role enforcement | Lab login and gateway remain deployed. Overnight source was not rolled out. |
| Data-source configuration | Local catalogue and setup flow updated. Lab adapters remain unconfigured. |
| Live telemetry ingestion | Existing lab Prometheus path preserved. Overnight adapters not deployed. |
| Anomaly detection | Local detectors and fixtures covered by backend tests. Live `0.2.8` shadow not run. |
| Incident persistence | Lab persistence remains on the running `0.2.6` release. Candidate persistence stays gated. |
| RCA and evidence grounding | Local investigation contracts preserved. No paid model evaluation overnight. |
| Recovery and retirement | Lifecycle states preserved. No bulk reconciliation. |
| Secret management | Secrets stay in cluster configuration. Browser storage is not used for credentials. |
| API compatibility | Existing `/api/v1` contracts preserved. New cluster and metrics routes are additive. |
| Database migrations | Idempotent `Store.open()` bootstrap. No destructive migration. |
| Backup and recovery | Documented. Lab database was not mutated by this overnight run. |
| Sentinel operational health | Local `/metrics` implemented. Lab still runs `0.2.6`, which does not include the overnight metrics commit. |

## 11. Known limitations

- Backend remains one replica with Recreate.
- Tenant isolation is not implemented.
- One backend instance collects one cluster.
- Tracing stays disabled until an endpoint is authorised.
- Live dashboard and Explorer backend switching is not enabled by default.
- Demonstration dashboards use labelled fixtures.
- Detector `0.2.8` and later overnight adapters are not running in the lab.
- High availability is not claimed.
- Frontend SBOM still contains packages with unknown licences.

## 12. Outstanding infrastructure approvals

1. Issue a current project-scoped Harbor publication credential.
2. Publish detector `0.2.8` and pin the digest.
3. Run the bounded shadow observation with persistence disabled.
4. Review shadow results before any persistence activation.
5. Build and publish a consolidated frontend, backend and gateway release from the reviewed overnight source if those adapters are to run in the lab.
6. Authorise SQL Server, Kafka, Elasticsearch, PostgreSQL monitor or tracing endpoints only where least-privileged credentials already exist.
7. Keep Grok, remediation and historical reconciliation disabled until separately approved.

## 13. Rollback procedures

The lab did not change, so no rollback was executed.

Current rollback targets remain:

```text
backend  0.2.6@sha256:db30cc7e6b42ecfc2a712146d45861993e60a11c32e48b0e59df6c6d0f30b4fe
frontend 1.8.2@sha256:8aab92e843b17886f2c10e8c508541322ab76a078ce4a9d55c926886587b958f
gateway  0.1.4@sha256:56b4795df4242444b4599e33a02f413d36e801818a7b46ab1dcc7db9bf13bfc5
```

If a later approved rollout fails, restore those digest-pinned images or run `helm rollback` for a Helm release. Rollback does not rewrite incident history. See [SENTINEL_UPGRADE_ROLLBACK.md](SENTINEL_UPGRADE_ROLLBACK.md).

## 14. Recommended next engineering priorities

1. Restore project-scoped Harbor publication and complete the `0.2.8` shadow window.
2. Build a consolidated lab release from the reviewed overnight source after that publication path works.
3. Activate SQL Server, Kafka, Elasticsearch and PostgreSQL connections only where approved endpoints already exist.
4. Keep tracing disabled until a Jaeger or Tempo endpoint is authorised.
5. Add server-side tenant isolation tests before any multi-tenancy claim.
6. Prove collector coordination before more than one backend replica.
7. Close remaining unknown frontend licences from installed package metadata.
8. Capture authenticated live lab workspace screenshots after SSO.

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
