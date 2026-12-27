# Sentinel Stage F investigation report

**Date:** 25 December 2026  
**Status:** Stage F is approved and closed at checkpoint `240140e`. Manual investigations remain active. Stage G remains disabled.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`  
**Images:** frontend `1.8.2`, gateway `0.1.4`, backend `0.2.6`

Stages B–E were approved and closed before this work. Observability limitation fixes were checkpointed at `525dc6c` and `08f9429`. Unsupported investigation requests now return HTTP 400 (`e889ad2`). Grok, analysis POST, autonomous remediation and fault injection stayed disabled.

## Deployed images

| Component | Image | Digest |
| --- | --- | --- |
| Frontend `1.8.2` | `sentinel-frontend:1.8.2` | `sha256:8aab92e843b17886f2c10e8c508541322ab76a078ce4a9d55c926886587b958f` |
| Gateway `0.1.4` | `sentinel-auth-gateway:0.1.4` | `sha256:56b4795df4242444b4599e33a02f413d36e801818a7b46ab1dcc7db9bf13bfc5` |
| Backend `0.2.6` | `sentinel:0.2.6` | `sha256:db30cc7e6b42ecfc2a712146d45861993e60a11c32e48b0e59df6c6d0f30b4fe` |

Frontend `1.8.2` accepts Stage F diagnosis fields `routing` and LiteLLM token-usage details. Without that contract change, live incident lists failed closed after the first LiteLLM investigations.

## Limitation fixes now live

- Shell banners report runtime catalogue, inventory, Alertmanager, Loki and investigation-write status.
- Command Centre estate health uses Prometheus ready-nodes, CPU and memory plus inventory node count. Live values during validation: 6 ready nodes, CPU 27.4%, memory 43.1%, 6 inventory nodes, 164 pods, 0 alerts.
- Cluster-wide pod inventory paginates with continuation tokens and fail-closed page, item, byte and time limits.
- Loki redaction preserves date-prefixed timestamps. The resolved Kafka operator excerpt kept `2026-12-24 17:51:43` and recorded 0 phone redactions.
- Investigation collection reuses the Loki adapter. Displaying logs in the UI is separate from engine analysis.

## Stage F controls

| Check | Result |
| --- | --- |
| Viewer investigate | 403; stored RCA readable |
| Operator and Administrator investigate | enabled |
| CSRF missing / Origin mismatch | 403 |
| Unsupported provider or extra field | 400 `unsupported_investigation_request` |
| Grok catalogue | unavailable; `SENTINEL_LAB_GROK_ENABLED=false`; no Grok key in the backend secret |
| Grok selection while disabled | deterministic fallback `lab_grok_disabled`; no token usage |
| Duplicate request within 60s | 429 `investigation_rate_limited` |
| Concurrent / in-flight duplicate | one 200, one 429 |
| Investigation timeout budget | backend 45s, gateway 120s; live LiteLLM runs completed in 1.3–2.8s |
| Model usage | `SENTINEL_LLM_MAX_CALLS=1`; validation cap 5 successful LiteLLM calls |
| Revision history and audit | `investigated` events appended; prior revisions superseded |
| Evidence grounding | LiteLLM answers cited supplied refs, including `evidence.loki.status` where Loki was collected |
| Kubernetes RBAC | list pods allowed; create/delete pods and get secrets denied |
| `executed_actions` | empty on every stored result |
| Analysis POST | 503 `live_api_disabled` |

The engine lock is present. Live overlapping requests were rejected by the 60-second per-incident limit after the first request completed. Scan `already_running` remains covered by unit tests.

LiteLLM budget used: 5 successful calls, 6,735 total tokens across the recorded successful runs. No second evidence pass ran because `llm_max_calls` was 1.

## Evidence handling

The investigation engine collects Loki when the incident resource maps to a namespace and pod. UI log display does not by itself mean the model saw those lines.

When a bounded excerpt is supplied to the model it is:

- truncated to 4,000 characters
- marked `untrusted: true`
- marked `approved_for_processing: true` in model input
- treated as untrusted evidence in the system prompt

Resolved Kafka incident `f5252b73-fb56-4685-b5cb-fd0eb22f537d` currently has 50 Loki lines and 33 error signals. That incident is resolved, so Stage F did not reinvestigate it. The stored revision 7 RCA predates Loki collection and does not contain Loki evidence.

## Five-incident comparison

Historical RCA is distinct from current infrastructure state. A currently missing or healthy resource does not prove or disprove the historical finding.

### 1. Confirmed deterministic CrashLoop — `064d858d-7292-42e6-afe4-75d9e31d0e96`

| Item | Record |
| --- | --- |
| Historical RCA | Revision 58, confirmed, deterministic. Cause: container command exits 1. Confidence 0.99. |
| Current state | Incident still open. Pod `cert-manager/crashloop-demo` is absent. Inventory relationships empty. Loki empty. |
| Prometheus / Kubernetes | Workload evidence unavailable. Investigation Kubernetes context stored as an error. |
| Deterministic now | `insufficient_evidence`. Current missing pod does not reconfirm the historical CrashLoop. |
| LiteLLM request | Returned deterministic fallback. No model tokens. Missing current Kubernetes evidence blocked a confirmed finding. |
| AI beyond deterministic | No. |
| Latency | Deterministic about 70–90 ms. |
| Diagnostic action | Inspect container status, startup command, events and permitted previous logs. |

Revision 58 remains in history as superseded. Later revisions 59–63 record current insufficient evidence. That does not erase the historical confirmed finding.

### 2. Probable stored LLM RCA — `07b81568-6064-40bf-9f32-86481beeb164`

| Item | Record |
| --- | --- |
| Historical RCA | Revision 1, probable, model. Cause: target pod deleted or failed to schedule. Confidence 0.7. |
| Current state | Incident resolved. Original pod absent. Loki empty. |
| Reinvestigation | 409 `incident_not_open`. Stored revision 1 preserved. |
| AI beyond deterministic | Not re-run. |
| Note | Current absence of the historical pod is consistent with resolution. It does not independently prove the stored probable cause. |

### 3. Insufficient evidence — `f5252b73-fb56-4685-b5cb-fd0eb22f537d`

| Item | Record |
| --- | --- |
| Historical RCA | Revision 7, insufficient evidence, deterministic. Memory working set above 90% of limit. |
| Current state | Incident resolved. Pod `kafka/strimzi-cluster-operator-7c5cb8bd94-mkq72` is present on `k8s-worker02`. Loki collected 50 lines, 33 errors, timestamps preserved. |
| Reinvestigation | 409 `incident_not_open`. Stored revision 7 preserved. |
| AI beyond deterministic | Not re-run. Current pod presence and current logs do not prove the historical OOM-risk cause. |
| Engine note | A future open investigation of this mapped pod would be eligible to collect Loki. The stored historical RCA did not analyse those logs. |

### 4. LLM advisory — `3d4bdf56-f5c6-4f32-92c6-d2ccbbefdaf3`

| Item | Record |
| --- | --- |
| Historical RCA | Revision 2, insufficient evidence, model. Missing telemetry; no independent infrastructure failure. Confidence 0.5. |
| Current state | Incident open. Resource unmapped (`metric_category=memory`). Loki 503 `incident_resource_unmapped`. |
| Deterministic | Revision 3, `insufficient_evidence`, 0.27 ms engine / 46 ms request. |
| LiteLLM | Revision 4 then later revisions 5–6 during control tests. `insufficient_evidence`, confidence 0.4, model `gemini/gemini-3.5-flash-lite`. Cited graph status and unavailable context. |
| Tokens / latency | First LiteLLM run: 1,300 tokens, 2,645 ms request / 2,563 ms engine. |
| AI beyond deterministic | No new root cause. LiteLLM added cited uncertainty and a diagnostic comparison step. Status stayed `insufficient_evidence`. |
| Diagnostic action | Compare current resource identity, lifecycle and fresh telemetry coverage. |

### 5. Not investigated — `acdfbdf2-8ea5-4a6e-affb-4965a454514e`

| Item | Record |
| --- | --- |
| Historical RCA | None. |
| Current state | Open telemetry gap for `cert-manager/crashloop-demo`. Pod absent. Loki empty. |
| Deterministic | Revision 1, `insufficient_evidence`. |
| LiteLLM | Revision 3, `insufficient_evidence`, confidence 0.5. Cited graph status, unavailable context and `evidence.loki.status`. |
| Tokens / latency | 1,541 tokens, 2,809 ms request / 2,705 ms engine. |
| AI beyond deterministic | No new root cause. LiteLLM used the empty Loki status as evidence of missing logs. |
| Diagnostic action | Continue read-only collection. A metric gap alone does not justify an infrastructure change. |

## AI contribution

On the three open incidents, LiteLLM did not produce a meaningful additional root cause beyond deterministic analysis. Two incidents remained `insufficient_evidence` because telemetry or the mapped workload was missing. The CrashLoop incident skipped the model because current Kubernetes evidence was unavailable. LiteLLM did add evidence-cited advisory wording and token/latency records.

## Screenshots

- `docs/screenshots/activation/stage-f-command-centre-dark-1440.png`
- `docs/screenshots/activation/stage-f-incidents-dark-1440.png`
- `docs/screenshots/activation/stage-f-incident-crashloop-dark-1440.png`
- `docs/screenshots/activation/stage-f-investigation-progress-dark-1440.png`
- `docs/screenshots/activation/stage-f-investigation-result-dark-1440.png`
- `docs/screenshots/activation/stage-f-incident-loki-dark-1440.png`
- `docs/screenshots/activation/stage-f-copilot-dark-1440.png`
- `docs/screenshots/activation/stage-f-viewer-readonly-dark-1440.png`

## Rollback

1. Set gateway `SENTINEL_LIVE_INVESTIGATE_ENABLED=false` and restart the gateway. Investigation POST returns 503.
2. Keep Grok disabled.
3. Frontend rollback: `1.8.1@sha256:8507af048d46ed9db847727f70be86857b8fec9db3fd642c8fd23c8aa9c490e3`.
4. Backend rollback: `0.2.5@sha256:4037563fd394668b6fd7001b48a725887cffd88f91f369aec6d5e3eb5dd6ce64`.
5. Confirm `/health`, `/ready`, SSO, incident reads and stored RCA.
6. Do not restore demonstration data.

`SENTINEL_LLM_MAX_CALLS` remains `1` from the bounded validation window. The previous lab value was `2`.

## Stage G proposal — not activated

Retain Grok 4.7 as the preferred experimental lab investigation model. Compare the same five incidents with the same eligible evidence and independent grading used above.

Prepared change: `k8s/activation/stage-g-grok.prepared.yaml`. Do not apply it yet.

### Authentication

Supported method: official Grok Build SDK with `GROK_BUILD_API_KEY` or `CURSOR_API_KEY`. User keys come from the Grok dashboard. Service-account keys are Enterprise-only. Team Admin keys are not supported for SDK runs.

Current lab state: backend secret contains LiteLLM, database and API credentials only. No Grok key is mounted. Personal editor login and unofficial proxies must not be used.

### Subscription, usage and billing

Official SDK documentation bills runs to the plan attached to the key and records spend under the SDK tag. Local `getUsage()` billed-cost lookup may be unavailable per account. Dashboard usage after the earlier synthetic evaluation remains unverified. Stage G needs a dedicated lab key or approved service account, a spending cap, and confirmation that the attached plan permits unattended SDK investigation.

### Data handling

SDK Privacy Mode and zero-data-retention controls are documented for team/Enterprise settings. Those guarantees do not automatically cover requests made with a personal API key. Investigation input must stay bounded, redacted and free of tools, MCP, repository context and infrastructure mutation. Lab Grok transport already disables tools and uses an empty working directory.

### Proposed Stage G validation

1. Confirm a dedicated official key, plan, spending limit and data-handling approval.
2. Mount the key server-side only.
3. Enable `SENTINEL_LAB_GROK_ENABLED=true` with model `grok-4.7`.
4. Re-run the same five incidents with the same evidence rules and a bounded call/spend cap.
5. Grade Grok independently against deterministic and LiteLLM results.
6. Keep analysis POST, remediation and fault injection disabled.

## Stop

Stage F is approved and closed at `240140e`. Grok remains disabled. Stage G preparation is in [SENTINEL_STAGE_G_PREPARATION.md](SENTINEL_STAGE_G_PREPARATION.md).
