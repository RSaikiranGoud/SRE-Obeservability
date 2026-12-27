# Sentinel activation stages B–G

**Date:** 25 December 2026  
**Status:** Stages B–F are approved and closed. Stage F checkpoint `240140e`. Stage G is prepared and remains disabled.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`

Prepared files under `k8s/activation/` remain marked `PREPARED ONLY`. Live configuration now lives in the active ConfigMaps, ClusterRole and NetworkPolicy.

Thanos, SQL Server, Elasticsearch and Kafka remain deferred. No fault injection, autonomous remediation or scheduled Grok investigations. Stage F manual investigation writes are enabled. Grok, analysis POST and remediation stay disabled.

The consolidated evidence is in [SENTINEL_ACTIVATION_REPORT.md](SENTINEL_ACTIVATION_REPORT.md) and [SENTINEL_STAGE_F_INVESTIGATION_REPORT.md](SENTINEL_STAGE_F_INVESTIGATION_REPORT.md).

## Shared acceptance rules

- Keep session enforcement, route-level RBAC and server-side credentials.
- Live failures stay labelled. Demonstration fixtures must not appear.
- Viewer remains read-only. Operator may investigate only after Stage F. Administrator analysis writes stay blocked.
- POST routes still require CSRF and a matching Origin.
- Roll back by restoring the previous flag, RBAC or NetworkPolicy, not by mixing demo data into live mode.

## Stage B — Prometheus live dashboards and Explorer

**Activated:** 25 December 2026. Checkpoint `c0dce9e`.  
Backend and gateway `SENTINEL_TELEMETRY_QUERY_ENABLED=true`. `SENTINEL_TELEMETRY_PROXY_ENABLED` remains false.

Result: passed. Catalogue, Explorer and mapped Kubernetes Operations panels returned live Prometheus series. Direct Prometheus comparisons matched. Query limits and unavailable panels held. No fixture values such as `36 nodes` appeared.

Rollback: set `SENTINEL_TELEMETRY_QUERY_ENABLED=false` on backend and gateway, then restart those deployments.

## Stage C — Kubernetes inventory with minimum required RBAC

**Activated:** 25 December 2026. Checkpoint `64c81c8`.  
Applied `namespaces` get/list on `sentinel-investigator-read` and enabled `SENTINEL_INVENTORY_QUERY_ENABLED=true`.

Result: passed. Namespace, node, namespaced pod, workload, service and storage reads succeeded. Incident `780b1f21-d364-41ee-9970-15991225960a` resolved `identity/keycloak-0` to node `k8s-worker03`, StatefulSet `keycloak` and the Keycloak services. Create, update, patch, delete, exec, secrets and ConfigMaps remain denied.

Known limit: cluster-wide pod listing exceeds the 1 MB Kubernetes response budget and fails closed. Namespaced and incident-scoped pod reads succeed.

Rollback: set the inventory flag false. Revert the ClusterRole only if separately required.

## Stage D — Alertmanager read-only integration

**Activated:** 25 December 2026. Checkpoint `958147d`.  
Enabled `SENTINEL_ALERTMANAGER_QUERY_ENABLED=true` on backend and gateway.

Result: passed. Sentinel `GET /api/v1/alerts` matched Alertmanager: 0 active, silenced or inhibited alerts and 0 silences. Command Centre and Alerts showed live empty states. Demonstration alerts and mutation controls stayed absent.

Rollback: set the Alertmanager flag false.

## Stage E — Loki URL and narrowly scoped NetworkPolicy egress

**Activated:** 25 December 2026. Checkpoint `6d65c9f`.  
Set `SENTINEL_LOKI_URL=http://loki.logging.svc:3100`, added backend egress to `loki-0` only, and enabled `SENTINEL_LOKI_QUERY_ENABLED=true`.

Result: passed. Backend reached Loki ready. Loki canary and Alloy timed out. Incident `780b1f21-d364-41ee-9970-15991225960a` returned 9 redacted untrusted lines for `identity/keycloak-0`. Browser LogQL was rejected. Model prompts still exclude raw logs. Investigation writes stayed disabled.

Known limit: the phone redactor can replace timestamp fragments such as `09:42` with `[REDACTED_PHONE]`. Credential and injection redaction still hold.

Rollback: set the Loki flag false. Leave NetworkPolicy in place unless separately approved to revert.

## Stage F — Manual deterministic and LiteLLM investigations

**Activated:** 25 December 2026.  
**Approved and closed:** 25 December 2026. Checkpoint `240140e`.  
Gateway `SENTINEL_LIVE_INVESTIGATE_ENABLED=true`. Grok remains false. Analysis POST remains blocked.

Result: passed with recorded limits. Operators and Administrators can run deterministic and LiteLLM investigations. Viewers remain read-only. CSRF, Origin, model allowlisting, rate limits, revision history, empty `executed_actions` and read-only Kubernetes access held. Real-world comparison of the five lab incidents is in [SENTINEL_STAGE_F_INVESTIGATION_REPORT.md](SENTINEL_STAGE_F_INVESTIGATION_REPORT.md).

Known limits: two of the five incidents are resolved and cannot be reinvestigated. Concurrent duplicates were rejected with 429 after the first request completed. LiteLLM added advisory wording on telemetry-gap cases and no new confirmed root cause.

Rollback: set `SENTINEL_LIVE_INVESTIGATE_ENABLED=false` and restart the gateway.

## Stage G — Grok 4.7 experimental lab investigations

Prepared changes:

- `k8s/activation/stage-g-grok.prepared.yaml`
- `k8s/activation/stage-g-grok-secret.prepared.yaml`
- `k8s/activation/stage-g-grok-runtime.prepared.yaml`

**Not activated.** Official SDK authentication is documented. A dedicated lab key, plan entitlement, spending cap, operator-triggered server-side approval and data-handling confirmation remain outstanding. The backend image does not include `cursor-sdk`, the process has no writable `/tmp`, and SDK egress is not prepared as a destination-specific policy. `SENTINEL_LAB_GROK_ENABLED` remains false. No Grok key is mounted.

See [SENTINEL_STAGE_G_PREPARATION.md](SENTINEL_STAGE_G_PREPARATION.md) and [SENTINEL_FAULT_LAB_EVALUATION.md](SENTINEL_FAULT_LAB_EVALUATION.md).

## Stop

Stage F is closed. Do not enable Stage G, analysis POST, autonomous remediation or fault-lab deployment until separately approved.
