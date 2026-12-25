# Sentinel activation stages B–G

**Date:** 25 December 2026  
**Status:** Stage A approved at `0fa190b`. Stages B, C and D are activated. Stages E–G remain disabled.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`

Each stage has its own prepared files under `k8s/activation/`. Those files are marked `PREPARED ONLY` and `sentinel.aurowise.com/apply: "false"`. Do not apply them until the matching stage is approved.

Thanos, SQL Server, Elasticsearch and Kafka remain deferred. No fault injection, autonomous remediation or scheduled Grok investigations.

## Shared acceptance rules

- Keep session enforcement, route-level RBAC and server-side credentials.
- Live failures stay labelled. Demonstration fixtures must not appear.
- Viewer remains read-only. Operator may investigate only after Stage F. Administrator analysis writes stay blocked.
- POST routes still require CSRF and a matching Origin.
- Roll back by restoring the previous flag or RBAC, not by mixing demo data into live mode.

## Stage B — Prometheus live dashboards and Explorer

Prepared change: `k8s/activation/stage-b-telemetry.prepared.yaml`

**Activated:** 25 December 2026. Backend and gateway `SENTINEL_TELEMETRY_QUERY_ENABLED=true`. `SENTINEL_TELEMETRY_PROXY_ENABLED` remains false. Prometheus URL and backend egress were already present.

Acceptance tests:

1. `GET /api/v1/telemetry/catalogue` returns 200 for Viewer, Operator and Administrator.
2. Catalogue lists server-owned query ids and hides PromQL, URLs and credentials.
3. Explorer returns live series, labelled empty, or labelled unavailable.
4. Kubernetes Operations panels `ready-nodes`, `window-restarts`, `memory-capacity`, `memory-ranking` and `memory-trend` use catalogue ids. Unmapped panels stay explicitly unavailable.
5. Client PromQL, URL or credential fields are rejected.
6. Live dashboards still omit fixture values such as `36 nodes` and Elasticsearch pods.
7. Rollback: set the catalogue flag false on backend and gateway.

## Stage C — Kubernetes inventory with minimum required RBAC

Prepared change: `k8s/activation/stage-c-inventory.prepared.yaml`

**Activated:** 25 December 2026. Applied `namespaces` get/list on `sentinel-investigator-read` and enabled `SENTINEL_INVENTORY_QUERY_ENABLED=true` on backend and gateway. Secrets, ConfigMaps and mutation verbs remain denied. Cluster-wide pod listing exceeds the 1 MB Kubernetes response budget and fails closed; namespaced and incident-scoped pod reads succeed.

Acceptance tests:

1. `kubectl auth can-i list namespaces --as=system:serviceaccount:sentinel-ai-sre:sentinel` returns yes.
2. `kubectl auth can-i get secrets --as=system:serviceaccount:sentinel-ai-sre:sentinel` remains no.
3. `GET /api/v1/inventory?scope=incident&namespace=<ns>&name=<pod>` returns the incident pod, namespace services, node and owner workload only.
4. Incident Related resources shows node, workload and service, or a labelled unavailable state.
5. List responses stay capped at 200 items. Sensitive labels stay redacted.
6. Rollback: set the inventory flag false. Revert the ClusterRole only if separately required.

## Stage D — Alertmanager read-only integration

Prepared change: `k8s/activation/stage-d-alertmanager.prepared.yaml`

**Activated:** 25 December 2026. Enabled `SENTINEL_ALERTMANAGER_QUERY_ENABLED=true` on backend and gateway. Alertmanager currently reports no active, silenced or inhibited alerts; Sentinel matches that empty live result. Acknowledge, silence and routing writes stay absent.

Acceptance tests:

1. `GET /api/v1/alerts` returns 200 for all three roles.
2. Command Centre firing alerts and `/alerts` show live Alertmanager data or labelled unavailable.
3. Acknowledge, silence, routing and remediation controls stay absent in live mode.
4. Sensitive labels stay redacted. Response stays capped at 200 alerts.
5. Demonstration alerts such as `KubePodCrashLooping` do not appear unless Alertmanager actually reports them.
6. Rollback: set the Alertmanager flag false.

## Stage E — Loki URL and narrowly scoped NetworkPolicy egress

Prepared change: `k8s/activation/stage-e-loki.prepared.yaml`

Set `SENTINEL_LOKI_URL=http://loki.logging.svc:3100`, add backend egress to `logging` pods labelled `app.kubernetes.io/name=loki` and `app.kubernetes.io/component=single-binary` on port 3100, then enable `SENTINEL_LOKI_QUERY_ENABLED=true`. Do not open egress to Loki canary, Alloy or Fluent Bit.

Acceptance tests:

1. Backend can reach `loki-0:3100`. Loki canary remains unreachable.
2. `GET /api/v1/incidents/{uuid}/logs` returns a redacted excerpt or labelled unavailable.
3. Browser LogQL, URLs and credentials are rejected.
4. Model prompts still exclude raw logs.
5. Line limit 50, window 15 minutes and 64 KB budget hold.
6. Rollback: set the Loki flag false. Leave NetworkPolicy in place unless separately approved to revert.

## Stage F — Manual deterministic and LiteLLM investigations

Prepared change: `k8s/activation/stage-f-investigate.prepared.yaml`

Enable gateway `SENTINEL_LIVE_INVESTIGATE_ENABLED=true`. Keep `SENTINEL_LAB_GROK_ENABLED=false` and `SENTINEL_INVESTIGATION_PROVIDER=litellm`.

Acceptance tests:

1. Operator and Administrator `POST /api/v1/incidents/{uuid}/investigate` succeed with CSRF and Origin.
2. Viewer investigate remains 403. Missing CSRF remains 403.
3. Duplicate concurrent runs return `already_running`. The 60-second manual interval holds.
4. Confirmed deterministic incident `064d858d-7292-42e6-afe4-75d9e31d0e96` stays confirmed and is not overridden by a model.
5. Successful runs append a revision. `executed_actions` stays empty.
6. `POST /api/v1/analysis/run` remains blocked.
7. Rollback: set the investigate flag false.

## Stage G — Grok 4.7 experimental lab investigations

Prepared change: `k8s/activation/stage-g-grok.prepared.yaml`

Enable only after supported unattended usage and billing confirmation, then set `SENTINEL_LAB_GROK_ENABLED=true`. Keep LiteLLM as the default provider. Do not schedule investigations. Do not place a Grok key in Git, the browser, the frontend bundle or the gateway ConfigMap.

Acceptance tests:

1. Official SDK authentication stays server-side.
2. Tools, MCP, skills, repository context and infrastructure mutation stay disabled.
3. Budgets, audit and fail-closed grounding hold.
4. Unknown models are rejected. `grok-4.7` is the only lab model.
5. Confirmed deterministic findings still skip the model.
6. Rollback: set the Grok flag false. LiteLLM remains the default provider.

## Stop

Do not activate Stages B–G until Stage A is approved and the matching stage is separately authorised.
