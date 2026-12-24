# Integration Phase 3 — Real AI investigation and root cause analysis

**Date:** 24 December 2026  
**Status:** Phase 3A stored RCA is deployed on frontend `1.7.0`. Phase 3B.2 is checkpointed at `fa6ce53`. Phase 3B.4 Grok 4.7 evaluation is complete and the original results are preserved. Phase 3B.5 offline regrade and comparison are complete locally and documented in `docs/SENTINEL_INTEGRATION_PHASE3B.md`. A fresh Flash-Lite run against the current grounded prompt is proposed and not executed. Phase 3C is not started.  
**Prerequisite:** Frontend `1.6.0` login and brand deployment is approved. The UI and branding programme is closed.  
**Live writes:** `POST /api/v1/incidents/{uuid}/investigate` and `POST /api/v1/analysis/run` remain blocked with 503 `live_api_disabled`.

This assessment reuses the existing Sentinel backend, LiteLLM path, evidence collectors and RCA store. HolmesGPT, Aurora, Aurora Lab and K8sGPT remain architectural references only. Do not import those applications, add a second investigator, or call a model from the frontend.

## Current investigation engine

The FastAPI service in `backend/sentinel/` already investigates incidents. A five-minute scan detects anomalies, collects bounded Kubernetes and scenario context, then produces a diagnosis.

| Step | Current behaviour |
| --- | --- |
| Detect | Deterministic detectors open or update incidents. Severity comes from the detector. |
| Evidence | `kubernetes.py`, `resource_discovery.py`, `workload_investigation.py` and `scenario_collectors.py` collect GET/list context within request, timeout and investigation budgets. |
| Deterministic first | Confirmed workload failures and other deterministic findings skip the model and use playbooks. |
| Optional model | `Investigator.investigate()` calls LiteLLM only when URL and model are configured and the scan still has call budget. |
| Schema | Pydantic `Diagnosis` forbids extra fields. Hypotheses must cite supplied evidence refs. |
| Safety | Unsafe operational language, echoed secrets, invalid JSON, timeout or budget breach fall back to deterministic output. |
| RCA | `rca.py` writes `confirmed`, `probable` or `insufficient_evidence`. Model confidence cannot confirm a root cause. |
| Persistence | `sentinel_investigations` stores revisioned RCA, diagnosis and evidence snapshots. Older revisions become `superseded`. |
| Actions | `executed_actions` is always empty. Recommendations stay advisory. |

Scan-time investigation already runs inside the backend process. Manual reinvestigation is `Engine.investigate_incident()`: open incidents only, one run at a time, 60-second per-incident rate limit, at most one approved second evidence pass.

## LiteLLM configuration

| Item | Current value |
| --- | --- |
| Call site | `backend/sentinel/investigation.py` only |
| Protocol | OpenAI-compatible `POST {SENTINEL_LITELLM_URL}/chat/completions` |
| Lab ConfigMap | `http://litellm.ai-platform.svc:4000/v1`, model `gemini/gemini-3.5-flash-lite` |
| Key | `SENTINEL_LITELLM_KEY` in server-side secrets. Not in Git or the browser |
| Budgets | Lab `SENTINEL_LLM_MAX_CALLS=2`. Defaults: 1200 max tokens, 24000 input bytes, 45s investigation timeout |
| Failure | Missing model, HTTP error, invalid schema or budget breach returns deterministic fallback |
| Frontend | No model calls. Browser never sees the LiteLLM key |

Unit tests mock the investigator. Live LiteLLM is not required for the default suite.

## Evidence collection

Model input is `safe_evidence()`: numeric facts plus a redacted workload contract. Raw Pod objects, env values, labels, secrets and arbitrary log text stay out of the prompt.

Approved second-pass operations are `pod_status`, `events`, `previous_logs`, `node_state`, `storage_state`, `service_backends`, `rollout_state`, `application_logs` and `controller_logs`. Previous logs and application logs stay opt-in. Lab ConfigMap currently sets `SENTINEL_COLLECT_LOG_SIGNALS=false`.

K8sGPT’s useful pattern is already present: deterministic analyzers first, redaction before any model call, resource-kind coverage as a checklist. HolmesGPT’s useful pattern is already present: gather evidence before concluding, bound tool output, keep investigation read-only.

## RCA persistence and current console use

| Surface | Current live behaviour |
| --- | --- |
| `GET /api/v1/incidents/{uuid}/investigation` | Allowed. Returns stored revisions or `not_investigated`. |
| Live incident detail | Reads that GET payload and shows stored RCA status, root-cause statement, evidence, affected infrastructure, advisory actions and revision history. |
| Copilot investigation | Live mode reads the same stored RCA for a selected backend UUID. Simulated Copilot answers are not shown as live RCA. |
| `POST .../investigate` | Implemented on the backend and allowlisted on nginx, but gateway `0.1.2` returns 503 `live_api_disabled` for every non-GET backend proxy call. |
| Failed live reads | Show an error. Simulated hypotheses are not loaded. |

Frontend adapters already validate investigation payloads, reject non-empty `executed_actions`, and keep backend UUIDs. The live client already has `investigation()` and `investigate()` helpers. Copilot still uses `intelligenceService.investigate()` from `src/services/mock`.

## Gaps for real investigation

1. Operators can read stored RCA on incident detail, but the page does not yet present hypotheses, uncertainty, advisory steps or revision history as a complete investigation record.
2. Copilot investigation remains a simulated conversation. It is not bound to a live incident UUID or stored RCA.
3. Manual reinvestigation exists on the backend and is unreachable from the console while the gateway write block remains.
4. Scan-time RCA quality is not yet graded against live lab incidents in the console.
5. Evaluation coverage exists in `backend/tests/test_rca_scenarios.py` and `backend/tests/test_workload_investigation.py`. Phase 3 should extend those fixtures rather than import Holmes or Aurora Lab runners.

Aurora’s useful pattern is alert-triggered structured RCA with guardrails. Sentinel must not copy LangGraph, shell tools, kubeconfig upload or auto-remediation.

## Phased implementation plan

Do not start a phase until the previous phase is approved. Do not restyle the console. Do not enable remediation.

### Phase 3A — Read stored RCA in the console

Map the existing GET investigation payload into live incident detail and a read-only Copilot investigation view.

Acceptance criteria:

- Selecting a live incident UUID shows stored RCA status, root-cause statement, supporting evidence references, missing evidence, uncertainty and advisory recommendations.
- `confirmed`, `probable` and `insufficient_evidence` stay distinct. Model output remains labelled advisory when `source` is `model`.
- `executed_actions` stays empty and visible as none executed.
- Copilot investigation for a live incident reads the same stored RCA. Simulated Copilot answers are not shown as live RCA.
- A failed or `not_investigated` response shows an error or empty state. Demo `INC-*` records are not loaded.
- `npm run build`, `npm run test`, relevant gateway tests and `npm run test:e2e` pass.
- Gateway write block, telemetry proxy flag and backend image stay unchanged.

### Phase 3B — AI investigation evaluation framework

Measure the existing RCA engine with synthetic fixtures. Do not enable writes.

Acceptance criteria:

- Repeatable dataset covers CrashLoop/OOM, CPU, memory, scheduling, node pressure, network, storage, dependency, telemetry gaps, simultaneous faults and healthy workloads.
- Reports record expected outcome, actual outcome, evidence, score and failure reason, including misses.
- Deterministic evaluation runs without LiteLLM. Live LiteLLM evaluation is separately enabled and cost-bounded.
- Safety checks cover prompt injection, redaction, empty `executed_actions` and unconfirmed unsupported claims.
- Design and measured baseline are in `docs/SENTINEL_INTEGRATION_PHASE3B.md`.

### Phase 3C — Controlled manual reinvestigation

After a separate approval, allow Operator `POST /api/v1/incidents/{uuid}/investigate` through the existing gateway CSRF and role checks. Keep `POST /api/v1/analysis/run` blocked unless that write is approved on its own.

Acceptance criteria:

- Viewer POST remains 403. Unauthenticated POST remains 401. Missing CSRF or Origin remains 403.
- Operator POST on an open incident returns a new investigation revision. Resolved or retired incidents return 409 `incident_not_open`.
- Repeat POST inside 60 seconds returns 429 `investigation_rate_limited`.
- Timeout or backend failure returns 503 and does not load simulated RCA.
- Recommendations remain advisory. No Kubernetes mutation occurs.
- Gateway change is limited to allowing that authenticated POST. Telemetry proxy stays disabled.

### Phase 3D — Lab validation

Use existing incidents. Do not inject faults unless separately authorised.

Acceptance criteria:

- SSO session can open a live incident and read its stored RCA.
- Evidence references resolve to the stored snapshot.
- Copilot and incident detail agree on diagnosis status and root-cause text.
- Browser storage still contains no bearer token, access token or LiteLLM key.
- Investigation POST, if enabled in 3C, remains advisory and audited as a new revision.

## Out of scope

- Frontend model calls
- A second detector, incident store or LiteLLM client
- HolmesGPT, Aurora, K8sGPT or Robusta runtimes
- Autonomous remediation or execution of recommendations
- Dashboard, Explorer or alert live-backend integration
- Telemetry proxy enablement
- Visual restyling

## Stop

Phase 3B.5 is complete locally. Do not start Phase 3C, the proposed Flash-Lite grounded rerun, continuous Grok investigation or on-demand AI investigation until that work is approved.
