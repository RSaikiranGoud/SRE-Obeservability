# Sentinel product demonstration

The deployed lab console is `https://sentinel.k8s.ad.aurowise.com`. Live pages show backend incidents, Prometheus catalogue values and adapter snapshots. Demonstration fixtures stay on the local console and are not mixed into live mode.

## Repeatable 15-minute live path

Use an authorised SSO session. If `/login` is shown, continue with **Sign in with SSO**.

| Time | Surface | What to show |
| --- | --- | --- |
| 0:00–1:00 | `/login` then `/overview` | SSO, live incident mode, no `INC-2041`, no simulated fallback |
| 1:00–3:30 | Command Centre | What is broken: Kafka has topics and no consumer groups. Current faults stay separate from the historical review queue. Refresh now and 30s auto refresh. Stored RCA confidence 0.86 |
| 3:30–6:30 | `/dashboards/dash-1` | Live Kubernetes Operations: 6 ready nodes, running pods, unavailable workloads, restarts, CPU, memory, disk and network. Series use node instance names. Synopsis is evidence-backed |
| 6:30–8:30 | `/dashboards/dash-9` then `/incidents/7040778f-b02b-496d-8599-30fd75722c47` | Kafka live snapshot: 3 brokers, 51 partitions, 0 consumers. Confirmed RCA, `executed_actions` empty |
| 8:30–10:30 | `/incidents/a36c1b59-1cba-4d1d-8632-cd2d784c2778` | Historical retired crashloop. Deterministic confirmed root cause: startup command exits 1. Confidence 99% |
| 10:30–12:00 | `/dashboards/dash-24` | Sentinel platform health from live Prometheus |
| 12:00–13:30 | `/dashboards/dash-5`, `dash-6`, `dash-8` | SQL Server, PostgreSQL and Elasticsearch/OpenSearch stay unconfigured. Demonstration values are not loaded |
| 13:30–15:00 | `/explore`, `/alerts`, `/administration/data-sources` | Catalogue query with node series, honest empty alerts, Kafka `connected`, other platform adapters `unconfigured` |

Grok and autonomous remediation stay disabled. Correlation is not proof of causation.

## Strongest live evidence

- Current fault: `7040778f-b02b-496d-8599-30fd75722c47` — Topics are present and no consumer groups are available. Confirmed, confidence 0.86.
- Historical RCA: `a36c1b59-1cba-4d1d-8632-cd2d784c2778` — retired `pod_restarts` on `cert-manager/crashloop-demo`. Confirmed intentional exit, confidence 0.99.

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

Before-and-after demonstration screenshots are in [screenshots/demo-readiness](screenshots/demo-readiness/). Earlier overnight and MVP acceptance screenshots remain in [screenshots/overnight](screenshots/overnight/) and [screenshots/mvp-acceptance](screenshots/mvp-acceptance/).
