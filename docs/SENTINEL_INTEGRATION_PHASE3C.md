# Integration Phase 3C — Lab investigation workflow

**Date:** 24 December 2026  
**Status:** Phase 3B is closed and checkpointed at `18b6480`. Phase 3C is checkpointed at `52de0de`. Release preparation is in `docs/SENTINEL_INTEGRATION_PHASE3C_RELEASE.md`. The live Command Centre restoration is documented in `docs/SENTINEL_COMMAND_CENTRE_RESTORE.md`. Live investigation activation remains disabled. Deployment is not started.  
**Prerequisite:** Phase 3A stored RCA is deployed. Phase 3B synthetic evaluation is closed.  
**Live writes:** `POST /api/v1/incidents/{uuid}/investigate` remains blocked with 503 `live_api_disabled` until `SENTINEL_LIVE_INVESTIGATE_ENABLED=true` is approved. `POST /api/v1/analysis/run` stays blocked.

## Phase 3B close

Approved evaluation changes and results are preserved:

- Flash-Lite baseline: `backend/artifacts/evaluation/phase3b2-after-corrected/`
- Grok 4.7 original results: `backend/artifacts/evaluation/phase3b4-original-expanded/`
- Offline regrade: `backend/artifacts/evaluation/phase3b5-grok-regrade/` and `phase3b5-flash-lite-regrade/`

Synthetic evaluation is sufficient for now. Further fixture-only model comparison is stopped.

### Limitations of synthetic evaluation

- Fixtures are internally consistent and smaller than live incidents.
- Ground truth is known in advance and kept out of investigator input, which live incidents do not provide.
- Stored Flash-Lite answers used the pre-3B.3 prompt.
- Grok 4.7 ran through an isolated evaluation SDK harness, not the production LiteLLM path.
- Rejected Grok hypotheses were not retained after fallback.
- Additional Grok charges after the evaluation remain unverified.
- Synthetic results do not prove live root-cause accuracy.

Grounding and security controls remain in force: evidence refs, confirmed-leak rejection, operational recommendation rejection, empty `executed_actions`, no frontend model calls, and no silent mock fallback.

## Grok 4.7 lab integration

Grok 4.7 is the preferred experimental lab investigation model. LiteLLM and Gemini Flash-Lite remain configurable alternatives. Sentinel is not hardcoded to one provider.

| Control | Default | Purpose |
| --- | --- | --- |
| `SENTINEL_INVESTIGATION_PROVIDER` | `litellm` | Scan-time provider |
| `SENTINEL_LAB_GROK_ENABLED` | `false` | Lab Grok path |
| `SENTINEL_GROK_MODEL` | `grok-4.7` | Allowlisted lab model |
| Official SDK key | server-side `GROK_BUILD_API_KEY` or `CURSOR_API_KEY` | Never sent to the browser |
| `SENTINEL_LIVE_INVESTIGATE_ENABLED` | `false` | Gateway write gate |

The lab Grok transport reuses the evaluation isolation rules: `tools=[]`, shell/MCP/task disallowed, empty temporary working directory, no repository context, synthetic-or-redacted evidence only, existing Diagnosis validation and grounding.

### Terms and billing

Official Grok Build SDK documentation supports programmatic SDK use with a personal or service-account key. SDK runs bill to the plan attached to the key and appear under the SDK tag. Service accounts are Enterprise-only; this home lab uses a personal `grok_` key.

The Acceptable Use Policy still contains a broad automated-access prohibition. Official SDK documentation is the supported method for unattended SDK calls. Unattended lab activation still requires explicit approval.

The separately billed xAI API and a LiteLLM `xai/grok-4.7` route are not used. Adding Grok to the shared LiteLLM deployment would be a production model-configuration change and a different billing arrangement.

Post-evaluation dashboard usage remains unverified. Grok is not enabled.

## Phase 3C workflow

- Operators and Administrators can request Investigate or Reinvestigate.
- Viewers remain read-only.
- Lab investigations can select Deterministic, LiteLLM or Grok 4.7 from the server catalogue.
- The console shows progress, model name, evidence, findings, confidence, duration and token usage.
- Investigation revisions and audit records are preserved.
- The engine lock prevents duplicate concurrent investigations. The 60-second per-incident limit remains.
- Remediation stays disabled. `executed_actions` stays empty.

## Real-world investigation scenarios

Use existing historical and active lab incidents. Do not inject faults into current workloads.

Prepared cases from Phase 3A stored records:

| Case | Incident | Why it is useful |
| --- | --- | --- |
| Confirmed deterministic CrashLoop | `064d858d-7292-42e6-afe4-75d9e31d0e96` | Model must not override a confirmed finding |
| Probable stored LLM RCA | `07b81568-6064-40bf-9f32-86481beeb164` | Compare stored advisory output with a fresh lab investigation |
| Insufficient evidence | `f5252b73-fb56-4685-b5cb-fd0eb22f537d` | Check whether Grok adds a supported cause the deterministic engine cannot establish |
| LLM advisory record | `3d4bdf56-f5c6-4f32-92c6-d2ccbbefdaf3` | Review evidence refs and recommendation policy |
| Not investigated | `acdfbdf2-8ea5-4a6e-affb-4965a454514e` | First investigation of a stored incident |

Each live run should record outcome, supporting evidence, accuracy against operator review, latency and usage. These live investigations are not started.

An isolated fault-testing namespace is proposed for a separately approved later stage. It is not created here.

## Security review notes

- Browser requests still carry no backend token or model key.
- POST investigate requires session, Operator role, CSRF and matching Origin.
- Model selection is an allowlist. Clients cannot supply endpoints, keys or PromQL.
- Grok credentials stay server-side.
- Investigation concurrency remains one engine lock.
- Analysis run, telemetry proxy, Kubernetes mutation and remediation stay disabled.

## Deployment plan, not executed

The restored Command Centre and Phase 3C share the deployment, rollback and real-incident validation plan in `docs/SENTINEL_COMMAND_CENTRE_RESTORE.md` and `docs/SENTINEL_INTEGRATION_PHASE3C_RELEASE.md`. Keep `SENTINEL_LIVE_INVESTIGATE_ENABLED=false` and `SENTINEL_LAB_GROK_ENABLED=false`. Do not deploy until visual review and deployment approval.

## Stop

Phase 3C is checkpointed locally with live activation disabled. The Command Centre restoration is ready for visual review. Do not deploy or enable live investigation until that work is approved.
