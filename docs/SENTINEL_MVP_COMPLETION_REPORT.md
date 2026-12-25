# Sentinel MVP completion report

**Date:** 25 December 2026  
**Approved baseline:** `62eae4e`  
**Chart:** `charts/sentinel` 0.3.0  
**Backend detector candidate:** 0.2.8  
**High availability:** not claimed  
**Tenant isolation:** not claimed  
**Grok / remediation / historical reconciliation:** disabled

This report records the MVP completion programme after the approved product-engineering checkpoints. Production infrastructure was not changed. Live paid model calls and new fault injection were not started.

## Implemented

| Area | Status |
| --- | --- |
| Detector 0.2.8 cadence correction | Implemented in `6fa4db1`. Image built on the authorised jumpbox. |
| Portable Helm chart | Fresh install, external PostgreSQL, migration hook, OIDC placeholders, Ingress TLS secret, NetworkPolicy, resource requests, upgrade, rollback and uninstall validated on disposable kind. |
| SQL Server intelligence | Read-only server-owned DMV collection for availability, blocking, deadlocks, waits, long-running queries, CPU/memory pressure, capacity and transaction-log usage. |
| Kafka intelligence | Prometheus exporter metrics plus optional read-only AdminClient metadata. Topics, offsets and broker settings are not modified. |
| Elasticsearch intelligence | Bounded `/_cluster/health`, `/_nodes/stats` and `/_cat/shards` reads. Indices, shards and allocation are not modified. |
| Cluster and environment identity | Telemetry, anomalies and investigations are stamped with `SENTINEL_CLUSTER` and `SENTINEL_ENVIRONMENT`. Foreign labels are rejected. `environment` is excluded from fingerprints so existing incident IDs stay stable. |
| Data-source onboarding | Administration UI records integration type, endpoint, credential reference and dashboard template. Live catalogue reports capabilities, templates, health and last successful collection. Credentials are not returned. |
| Release documentation | [SENTINEL_MVP_RELEASE.md](SENTINEL_MVP_RELEASE.md) and [SENTINEL_HELM_INSTALL.md](SENTINEL_HELM_INSTALL.md). |

## Validated

| Check | Result |
| --- | --- |
| Backend unittest | 335 tests, OK, 7 skipped |
| Gateway unittest | 15 OK |
| Frontend `npm run build` | Passed |
| Vitest | 102 OK |
| Playwright | 19 passed, 6 live skipped |
| Helm lint/template | Default, minimal, standard and enterprise values |
| Disposable kind Helm lifecycle | `helm_kind_validate_ok`. Backend `/ready` returned `{"status":"ready"}`. Uninstall left external PostgreSQL running and `SELECT 1` succeeded. |
| Disposable SQL Server 2022, Kafka 3.8.1 and Elasticsearch 8.15.3 | `platform_integration_validate_ok` |
| Browser administration | SQL Server and Kafka records added locally. Test connection did not fabricate a result. `dash-5`, `dash-8` and `dash-9` opened. |

Kind NetworkPolicy enforcement depends on the cluster CNI. The chart still renders the policies. The product installs without home-lab DNS, Harbor, a specific identity provider or a certificate issuer.

## Unavailable or blocked

| Item | Reason |
| --- | --- |
| Publish backend 0.2.8 | No valid project-scoped Harbor push robot remains. Leftover robot `/v2/` returned 401. Harbor administrator credentials were not used. |
| Live 0.2.8 shadow observation | Requires a published digest-pinned image. |
| Controlled detector activation | Persistence stays disabled until shadow acceptance is observed. |
| Historical incident reconciliation | Remains approval-gated and was not run. |
| Tenant isolation | Server-side enforcement is not implemented. |
| High availability | Backend remains one replica with Recreate. |

The locally built 0.2.8 image is `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.8` with local image ID `sha256:392e0009432e2f343b52b39f01412904f54081b21ebcbfba8f5f9afa19aa8f24`. It was built from `6fa4db1` and does not include the later MVP adapters. `backend/deploy/v0.2.8/deployment.yaml` still has digest `PENDING_APPROVED_BUILD`.

## Architecture decisions

- Keep one detector, one incident store and one LiteLLM client.
- Keep intelligence collection outside the seven-day Prometheus cache.
- Keep SQL text, login names and connection secrets out of evidence.
- Reject client SQL and fabricated connection results.
- Stamp `environment` on resources without changing incident fingerprints.
- Package `python-tds` and `kafka-python` so the backend image can collect SQL Server and Kafka metadata without extra OS packages.
- Keep default frontend `SERVICE_MODE=demo` and `LIVE_API_ENABLED=false`.
- Keep Grok, remediation and historical reconciliation disabled.

## Test commands

```sh
# backend
python -m unittest discover -s tests -q

# gateway
python -m unittest discover -s tests -q

# frontend
npm run build
npm test
npm run test:e2e

# disposable environments
bash scripts/helm_kind_validate.sh
bash scripts/platform_integration_validate.sh
```

## Remaining release blockers

1. Publish backend 0.2.8 with a project-scoped robot, then pin the digest.
2. Run the bounded shadow observation window with persistence, Grok and remediation disabled.
3. Review shadow results before any persistence activation.
4. Do not reconcile historical incidents as part of that activation.
5. Build and publish an MVP image if the later adapters are to run in the lab. The current 0.2.8 image is the detector candidate only.
6. Tenant isolation and HA remain future work.

## Activation package

Shadow-first keys remain in `backend/deploy/v0.2.8/configmap-activation-shadow.yaml`. Persistence activation remains a separate approval in `backend/deploy/v0.2.8/configmap-activation-persist.yaml`. Neither file was applied.
