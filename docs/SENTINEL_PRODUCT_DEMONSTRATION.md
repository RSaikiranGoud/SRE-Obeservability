# Sentinel product demonstration

The deployed lab console is `https://sentinel.k8s.ad.aurowise.com`. Live pages show backend incidents, Prometheus catalogue values, adapter snapshots and genuine Copilot answers. Demonstration fixtures stay on the local console and are not mixed into live mode.

Deployed release: frontend `1.8.11`, backend `0.2.17`, gateway `0.1.6`. Default Copilot model: Gemini 3.5 Flash-Lite through LiteLLM. Grok 4.7 is selectable and available for operator-triggered lab use. Jira Cloud is configured for `https://lednexora.atlassian.net`, project **Aurowise-Sentinal** (`AS`, ID `10100`), issue type `Task`. Automatic ticket creation and automatic ticket closure stay disabled.

## Repeatable 15-minute live path

Use an authorised SSO session. If `/login` is shown, continue with **Sign in with SSO**.

| Time | Surface | What to show |
| --- | --- | --- |
| 0:00–1:00 | `/login` then `/overview` | SSO, live incident mode, no `INC-2041`, no simulated fallback |
| 1:00–3:00 | Command Centre | What is broken: Kafka has topics and no consumer groups. Current faults stay separate from the historical review queue. Refresh now and 30s auto refresh. Stored RCA confidence 0.86 |
| 3:00–5:30 | `/dashboards/dash-1` | Live Kubernetes Operations: 6 ready nodes, running pods, unavailable workloads, restarts, CPU, memory, disk and network. Series use node instance names. Synopsis is evidence-backed |
| 5:30–7:00 | `/dashboards/dash-9` then `/incidents/7040778f-b02b-496d-8599-30fd75722c47` | Kafka live snapshot: 3/3 brokers online, 51 partitions, 0 consumer groups, lag 0. Confirmed RCA, `executed_actions` empty. Jira panel shows linked issue `AS-1` |
| 7:00–8:30 | `/incidents/a36c1b59-1cba-4d1d-8632-cd2d784c2778` | Historical retired crashloop. Deterministic confirmed root cause: startup command exits 1. Confidence 99% |
| 8:30–11:30 | `/copilot` | Live conversational Copilot. Default model Gemini 3.5 Flash-Lite. Ask the six demonstration questions, then a follow-up. Show LIVE AI, cited evidence, conversation persistence, incident context and environment `aurowise`. Select Grok 4.7 and show a LIVE AI answer with provider `grok` and model `grok-4.7`. Do not accept a silent Gemini substitution |
| 11:30–13:30 | Sentinel-to-Jira workflow | Follow the Jira path below. Do not create a second ticket |
| 13:30–14:15 | `/dashboards/dash-24` then `/dashboards/dash-5`, `dash-6`, `dash-8` | Platform health from live Prometheus. SQL Server, PostgreSQL and Elasticsearch/OpenSearch stay unconfigured |
| 14:15–15:00 | `/explore`, `/alerts`, `/administration/data-sources` | Catalogue query with node series, honest empty alerts, Kafka `connected`, other platform adapters `unconfigured` |

### Copilot demonstration questions

1. Summarise the current Kubernetes estate health.
2. Which pods have restarted recently?
3. Show active incidents and anomalies.
4. Explain an existing incident using stored evidence.
5. What should I investigate next?
6. Prepare a Jira ticket from an evidence-backed incident.

Then ask: **What evidence supports that conclusion?**

With the Kafka incident selected, also ask: **What Jira ticket is linked to this incident?** Copilot should retrieve `AS-1`.

Grok 4.7 is an operator-selected lab model. The default remains Gemini 3.5 Flash-Lite. Autonomous remediation stays disabled. Correlation is not proof of causation. Do not present a simulated ticket as created.

## Sentinel-to-Jira workflow

Use the authorised SSO session. Automatic ticket creation and automatic ticket closure remain disabled. Ticket creation still requires Operator or Administrator confirmation.

1. Open `/administration/integrations`. Confirm Jira Cloud site `https://lednexora.atlassian.net`, status **CONFIGURED**, project `AS`, issue type `Task`, automatic creation disabled and automatic resolution disabled. Use **Test Jira connection** if a live check is needed. Do not paste credentials into the browser.
2. Open `/incidents/7040778f-b02b-496d-8599-30fd75722c47`. The Jira panel shows linked issue [`AS-1`](https://lednexora.atlassian.net/browse/AS-1). The create button stays unavailable while a link exists.
3. Open `AS-1` in Jira. Confirm project **Aurowise-Sentinal**, issue type Task, label `sentinel-integration-test`, and the structured report: executive summary, incident UUID `7040778f-b02b-496d-8599-30fd75722c47`, severity, environment, Kafka resource, observed evidence, RCA, confidence classification, recommended diagnostic action and the Sentinel incident link.
4. State the observed Kafka facts: 3/3 brokers online, 51 partitions, 0 consumer groups, lag 0, 0 offline partitions. The recorded finding is the absence of consumer groups while topics are present. Do not describe the idle cluster as a broker failure.
5. Return to Copilot with the Kafka incident selected and ask **What Jira ticket is linked to this incident?** Show that Copilot retrieves `AS-1`.
6. If a second create is attempted, Sentinel returns the existing `AS-1` link and does not open another issue.
7. Refresh the Jira status from the incident if the control is available, or state that the stored link status was refreshed from Jira as `To Do`.
8. Do not enable automatic ticket creation or automatic ticket closure during the demonstration.

The authorised integration ticket is `AS-1`. It is a real Jira issue, not a simulated preview.

## Strongest live evidence

- Current fault: `7040778f-b02b-496d-8599-30fd75722c47` — Topics are present and no consumer groups are available. Confirmed, confidence 0.86.
- Linked Jira issue: `AS-1` in project `AS`. URL `https://lednexora.atlassian.net/browse/AS-1`.
- Historical RCA: `a36c1b59-1cba-4d1d-8632-cd2d784c2778` — retired `pod_restarts` on `cert-manager/crashloop-demo`. Confirmed intentional exit, confidence 0.99.
- Live Copilot: Gemini 3.5 Flash-Lite is the default. Grok 4.7 returns LIVE AI when selected. Answers stay grounded in estate, inventory, incident and Kafka evidence, with `executed_actions` empty.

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

The previously deployed `1.8.10` login page is [screenshots/demo-readiness/release-1810-login-dark-1440.png](screenshots/demo-readiness/release-1810-login-dark-1440.png). Authenticated incident-detail and Jira ticket screenshots for `AS-1` require a current Sentinel SSO session and an Atlassian login. Those captures remain outstanding after the `1.8.11` rollout. Earlier before-and-after demonstration screenshots remain in [screenshots/demo-readiness](screenshots/demo-readiness/). Overnight and MVP acceptance screenshots remain in [screenshots/overnight](screenshots/overnight/) and [screenshots/mvp-acceptance](screenshots/mvp-acceptance/).
