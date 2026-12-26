# Sentinel product demonstration

The deployed lab console is `https://sentinel.k8s.ad.aurowise.com`. Live pages show backend incidents, Prometheus catalogue values, adapter snapshots and genuine Copilot answers. Demonstration fixtures stay on the local console and are not mixed into live mode.

Deployed release: frontend `1.8.10`, backend `0.2.14`, gateway `0.1.6`. Default Copilot model: Gemini 3.5 Flash-Lite through LiteLLM. Grok 4.7 remains selectable and unavailable. Jira Cloud for `https://lednexora.atlassian.net` is **Not configured**.

## Repeatable 15-minute live path

Use an authorised SSO session. If `/login` is shown, continue with **Sign in with SSO**.

| Time | Surface | What to show |
| --- | --- | --- |
| 0:00–1:00 | `/login` then `/overview` | SSO, live incident mode, no `INC-2041`, no simulated fallback |
| 1:00–3:00 | Command Centre | What is broken: Kafka has topics and no consumer groups. Current faults stay separate from the historical review queue. Refresh now and 30s auto refresh. Stored RCA confidence 0.86 |
| 3:00–5:30 | `/dashboards/dash-1` | Live Kubernetes Operations: 6 ready nodes, running pods, unavailable workloads, restarts, CPU, memory, disk and network. Series use node instance names. Synopsis is evidence-backed |
| 5:30–7:00 | `/dashboards/dash-9` then `/incidents/7040778f-b02b-496d-8599-30fd75722c47` | Kafka live snapshot: 3 brokers, 51 partitions, 0 consumers. Confirmed RCA, `executed_actions` empty. Jira panel shows **NOT CONFIGURED** and a ticket preview that requires confirmation |
| 7:00–8:30 | `/incidents/a36c1b59-1cba-4d1d-8632-cd2d784c2778` | Historical retired crashloop. Deterministic confirmed root cause: startup command exits 1. Confidence 99% |
| 8:30–12:00 | `/copilot` | Live conversational Copilot. Default model Gemini 3.5 Flash-Lite. Ask the six demonstration questions, then a follow-up. Show LIVE AI, cited evidence, conversation persistence, incident context and environment `aurowise`. Select Grok 4.7 and show MODEL UNAVAILABLE without substituting another model |
| 12:00–13:00 | `/administration/integrations` | Jira Cloud site `https://lednexora.atlassian.net`, status **NOT CONFIGURED**. Do not create a ticket |
| 13:00–14:00 | `/dashboards/dash-24` then `/dashboards/dash-5`, `dash-6`, `dash-8` | Platform health from live Prometheus. SQL Server, PostgreSQL and Elasticsearch/OpenSearch stay unconfigured |
| 14:00–15:00 | `/explore`, `/alerts`, `/administration/data-sources` | Catalogue query with node series, honest empty alerts, Kafka `connected`, other platform adapters `unconfigured` |

### Copilot demonstration questions

1. Summarise the current Kubernetes estate health.
2. Which pods have restarted recently?
3. Show active incidents and anomalies.
4. Explain an existing incident using stored evidence.
5. What should I investigate next?
6. Prepare a Jira ticket from an evidence-backed incident.

Then ask: **What evidence supports that conclusion?**

Grok 4.7 stays a selectable lab model and remains unavailable until operator-triggered server-side usage, subscription billing and data-handling are confirmed. Autonomous remediation stays disabled. Correlation is not proof of causation. Do not present a simulated ticket as created.

## Strongest live evidence

- Current fault: `7040778f-b02b-496d-8599-30fd75722c47` — Topics are present and no consumer groups are available. Confirmed, confidence 0.86.
- Historical RCA: `a36c1b59-1cba-4d1d-8632-cd2d784c2778` — retired `pod_restarts` on `cert-manager/crashloop-demo`. Confirmed intentional exit, confidence 0.99.
- Live Copilot: Gemini 3.5 Flash-Lite answers grounded in estate, inventory, incident and Kafka evidence, with `executed_actions` empty.

## Labelled demonstration scenario

If the live estate has no current verified faults, keep the live console honest and switch to the local demonstration console at `http://127.0.0.1:5173`.

1. Open `/login` and continue to the demonstration console.
2. Open `/overview`. The command centre shows what is broken, impact and the next action for `INC-2041`.
3. Open `/incidents/INC-2041`. Review the evidence timeline, verified evidence and simulated hypotheses.
4. Open `/dashboards/dash-1`, `dash-5`, `dash-6`, `dash-8` and `dash-9` for labelled demonstration templates.
5. State clearly that these values are demonstration fixtures.

Do not present local demonstration values as live lab telemetry.

## Local demonstration path

This demonstration uses the local console at `http://127.0.0.1:5173`. Every value on these pages is a labelled demonstration fixture. It is not live lab telemetry.

1. Open `/login` and continue to the demonstration console.
2. Open `/overview`. The command centre shows what is broken, impact and the next action for `INC-2041`.
3. Open `/alerts` and confirm the firing alerts linked to demonstration incidents.
4. Open `/incidents/INC-2041`. Review the evidence timeline, verified evidence and simulated hypotheses. The page states that correlation is not proof of causation.
5. Open `/copilot` and `/copilot?view=anomalies`. Simulated intelligence stays labelled.
6. Open `/dashboards/dash-1`, `dash-5`, `dash-6`, `dash-8` and `dash-9` for Kubernetes, SQL Server, PostgreSQL, Elasticsearch and Kafka demonstration templates.
7. Open `/setup` and walk the nine setup steps. Confirm there are no password, DSN or token fields.
8. Open `/administration/data-sources`. Unconfigured or unimplemented checks stay honest.

## Screenshots

The deployed `1.8.10` login page is [screenshots/demo-readiness/release-1810-login-dark-1440.png](screenshots/demo-readiness/release-1810-login-dark-1440.png). Authenticated `1.8.10` product screenshots require a current SSO session. Earlier before-and-after demonstration screenshots remain in [screenshots/demo-readiness](screenshots/demo-readiness/). Overnight and MVP acceptance screenshots remain in [screenshots/overnight](screenshots/overnight/) and [screenshots/mvp-acceptance](screenshots/mvp-acceptance/).
