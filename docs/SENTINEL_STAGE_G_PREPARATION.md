# Sentinel Stage G preparation

**Date:** 26 December 2026  
**Status:** Stage F is approved and closed at checkpoint `240140e`. Stage G operator-selected lab Grok is activated.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`  
**Images:** frontend `1.8.11`, gateway `0.1.6`, backend `0.2.17`.

Grok 4.7 is the experimental lab investigation model. Deterministic investigation and LiteLLM stay available. LiteLLM remains the default provider. Operator-triggered server-side use was approved. The official SDK key is mounted from Secret `sentinel-grok-lab`. No unofficial proxy or editor credential was used.

## Official SDK authentication

Live documentation checked on 25 December 2026:

- [Grok Build Python SDK](https://docs.grok.com/build/agents-window/sdk/python)
- [API keys and service tokens](https://docs.grok.com/build/agents-window/security/api-keys)
- [Service accounts](https://docs.grok.com/build/agents-window/account/enterprise/service-accounts)

Supported authentication is an official Grok Build SDK key in `CURSOR_API_KEY` or, in this repository, `GROK_BUILD_API_KEY`. User keys come from the dashboard API Keys page. Service-account keys are Enterprise-only and are the documented choice for shared automation that should not depend on one person. Team Admin keys are not accepted for SDK runs. Browser `login()` and editor sessions are interactive host methods and are not approved for the Kubernetes service.

Sentinel already rejects `xai-` keys and non-`grok_` / non-`crsr_` prefixes.

## Account entitlement, billing and unattended use

SDK runs bill to the plan attached to the key and appear under the SDK tag. User keys bill to that user's plan. Service-account keys bill to the owning team and can take a monthly spend limit.

A personal SDK subscription does not by itself authorise an unattended Kubernetes investigation service. Operator-triggered lab use still needs:

1. A dedicated lab key or Enterprise service account, not a personal editor login.
2. Confirmation that the attached plan permits SDK investigation from a server process.
3. A spending cap and a bounded call window.
4. Written approval for operator-triggered server-side use.

Current lab state:

| Check | Result |
| --- | --- |
| `SENTINEL_LAB_GROK_ENABLED` | `true` |
| Backend secret keys | `SENTINEL_API_TOKEN`, `SENTINEL_DATABASE_URL`, `SENTINEL_LITELLM_KEY` |
| Grok key mounted | yes, Secret `sentinel-grok-lab` |
| `cursor-sdk` in backend `0.2.17` | yes |
| Writable `/tmp` on the backend | yes, 64Mi emptyDir |
| SDK HTTPS egress | destination CIDRs resolved on 26 December 2026; unrestricted HTTPS is not open |
| Investigation provider | `litellm` |
| `SENTINEL_LLM_MAX_CALLS` | `1` |

Local `getUsage()` billed-cost lookup remains account-gated. Dashboard usage after the earlier synthetic evaluation remains unverified.

## Data handling

SDK runs follow the same Privacy Mode rules as IDE and Cloud Agent runs. Privacy Mode is a team or account setting. Official privacy documentation states that Privacy Mode and zero-data-retention guarantees do not cover requests sent with a user's own API keys. Individual plans follow the Privacy Policy; the DPA applies to Teams and Enterprise.

Lab Grok transport already disables tools, MCP, repository context and infrastructure mutation, and uses an empty working directory. Investigation input must stay bounded, redacted and treated as untrusted. Any Loki excerpt supplied to a model remains opt-in, truncated, marked untrusted and approved for processing.

## Prepared credential mount

Prepared files, not applied:

- `k8s/activation/stage-g-grok.prepared.yaml`
- `k8s/activation/stage-g-grok-secret.prepared.yaml`
- `k8s/activation/stage-g-grok-runtime.prepared.yaml`

The dedicated Secret name is `sentinel-grok-lab`. The prepared Secret contains no key material. After approval, provision `GROK_BUILD_API_KEY` through the existing cluster secret workflow. Do not place the key in Git, the frontend bundle, the gateway ConfigMap or browser storage.

Activation also requires a backend image that includes `cursor-sdk`, a 64Mi `/tmp` emptyDir, and a destination-specific NetworkPolicy. The current isolation policy has no SDK egress. Do not open unrestricted HTTPS.

## Controls retained for a later activation

- Deterministic investigation remains available.
- LiteLLM remains the default configurable provider.
- Grok is lab-only and operator-selected.
- Operators and Administrators may investigate. Viewers remain read-only.
- Request, token, timeout and concurrency limits stay in force. Grok timeout is at least 90s.
- Evidence grounding and deterministic fallback remain.
- Revision history and server-side audit remain.
- `executed_actions` stays empty.

## Active incident snapshot

Read-only snapshot at 25 December 2026, about 04:39 UTC. Historical RCA revisions were not rewritten. No new investigation was started.

The cluster currently has no non-running pods. 812 incidents remain open, of which 803 are telemetry gaps. Only two incidents were detected in the previous 15 minutes.

| Incident | Stored finding | Current observation | Eligible as primary model-capability case |
| --- | --- | --- | --- |
| `780b1f21-d364-41ee-9970-15991225960a` | Open identity telemetry gap for `identity/keycloak-0`, stored UID `3e71670e-…`, last sample `1798096500` | Pod is Running, Ready, 0 restarts. Current UID is `4fd85972-…`. Identity series are fresh. Loki returned 4 recent lines. | No. Current healthy identity does not prove or disprove the historical gap. |
| `846c121e-7626-42e9-bfee-0a487df53e1b` | Open identity telemetry gap for `identity/keycloak-1` | Pod is Running. Loki returned 16 recent lines. | No. Same identity-refresh distinction. |
| `8256cc45-4504-41dc-9e99-865b9ddaf7f1` | Open `pod_error` for `identity/keycloak-0`, last detected about 21h ago | Pod is healthy now. | No. Current health is not historical proof. |
| `064d858d-7292-42e6-afe4-75d9e31d0e96` | Historical confirmed CrashLoop | `cert-manager/crashloop-demo` is absent. | No. Deleted resource. |
| `f609fc34-febf-46f8-8a09-3bd87801f2a3` | Stale `workload_unavailable` mapped to `sentinel-ai-sre` | Current kube-state-metrics pod is Running in `monitoring`, unavailable replicas 0. Loki empty. | No. Namespace mapping and current health do not measure model capability. |
| `3d4bdf56-f5c6-4f32-92c6-d2ccbbefdaf3` | Open collection failure, unmapped | No mapped resource. | No. |

Deleted resources and unavailable historical telemetry are not used as the primary measure of model capability. A three-way deterministic / LiteLLM / Grok comparison needs a later approved evidence snapshot from existing active faults or from the fault lab after deployment approval.

## Stop

Operator-selected lab Grok is enabled. Do not deploy `sentinel-fault-lab` or inject faults until separately approved. Scheduled or unattended Grok investigations stay disabled.
