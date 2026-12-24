# Phase 3C investigation release preparation

**Date:** 24 December 2026  
**Status:** Local review complete. Live investigation activation remains disabled. Images are not built. Deployment is not started.  
**Depends on:** Phase 3C checkpoint `52de0de` and Command Centre restoration `85b7d5b`.

## Review summary

The on-demand investigation path is ready for a later deployment approval. Operators and Administrators can request Investigate or Reinvestigate in the console. Viewers remain read-only. The gateway still returns 503 `live_api_disabled` for `POST /investigate` while `SENTINEL_LIVE_INVESTIGATE_ENABLED` is false. `POST /api/v1/analysis/run` stays blocked.

## Provider selection and flags

| Control | Default | Review result |
| --- | --- | --- |
| `SENTINEL_INVESTIGATION_PROVIDER` | `litellm` | Allowlisted to `deterministic`, `litellm`, `grok` |
| `SENTINEL_LAB_GROK_ENABLED` | `false` | Grok stays unavailable until the flag and an official SDK key are present |
| `SENTINEL_GROK_MODEL` | `grok-4.7` | Unknown models are rejected |
| `SENTINEL_LIVE_INVESTIGATE_ENABLED` | `false` | Gateway write gate remains closed |
| Client payload | `{provider, model}` | Extra fields are forbidden. Endpoints and keys cannot be supplied |

The console now defaults to the server catalogue default provider and disables Investigate when the selected model is unavailable. It no longer falls back to a Grok request when the catalogue has not loaded.

## Concurrency, timeouts, rate limits and audit

- Scan and on-demand investigation share one engine lock. A second request returns `already_running`.
- Per-incident manual investigation interval is 60 seconds. The timestamp is recorded before the run, so a failed run still consumes the interval.
- Kubernetes correlation uses `investigation_timeout` (default 45s). LiteLLM uses the same timeout. Lab Grok uses `max(investigation_timeout, 90s)`. The gateway investigate proxy timeout is 120s.
- LiteLLM retries one 429. Model output is capped at 64 KiB.
- Successful investigations append a revision, supersede the previous revision, and write an `investigated` audit event.

## Permissions

| Role | Read stored RCA and model catalogue | Investigate | Analysis run |
| --- | --- | --- | --- |
| Viewer | Yes | No, 403 | No, 403 |
| Operator | Yes | Gateway 503 while the write flag is off | No, 403 |
| Administrator | Yes | Gateway 503 while the write flag is off | Gateway 503 while writes are blocked |

POST investigate still requires a session, CSRF token and matching Origin.

## Grounding, redaction and mutation boundary

- Deterministic confirmed findings skip the model.
- Model hypotheses need supplied evidence refs. Unsupported causal claims and operational recommendations fail closed.
- Model input is `safe_evidence()`. Kubernetes command, event and optional log excerpts are redacted.
- Echoed LiteLLM, Loki, Prometheus, database, API or Grok secrets cause `unsafe_model_response`.
- Kubernetes access remains GET/list. `executed_actions` is forced empty before persistence.
- Remediation remains advisory. No executor is present.

## Proposed images, not built

| Image | Proposed tag | Current rollback digest |
| --- | --- | --- |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.0` | `1.7.0@sha256:34ee645d6883b506866a2d19aac65b9a355597a5ac8999ab630a44d916212dcf` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.3` | `0.1.2@sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.3` | `0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

Keep these flags false after any later image rollout:

- `SENTINEL_LIVE_INVESTIGATE_ENABLED=false`
- `SENTINEL_LAB_GROK_ENABLED=false`
- `SENTINEL_TELEMETRY_PROXY_ENABLED=false`

Do not add Grok keys to the browser, frontend bundle or gateway ConfigMap. Do not change Keycloak, LiteLLM, Harbor, CNPG or Active Directory as part of this release.

## Rollback

1. Restore frontend `1.7.0` digest above.
2. Restore gateway `0.1.2` if `0.1.3` was deployed.
3. Restore backend `0.2.2` if `0.2.3` was deployed.
4. Leave investigation write flags disabled.

## Validation

- Backend: 229 tests, 4 skipped
- Gateway: 15 tests
- Frontend unit tests: 85
- `npm run build`: succeeded

Live Investigate against the lab was not exercised. Grok billing and unattended SDK activation remain unverified.

## Stop

Do not deploy, enable live investigation writes, activate Grok, or run paid model calls until visual review and deployment approval.
