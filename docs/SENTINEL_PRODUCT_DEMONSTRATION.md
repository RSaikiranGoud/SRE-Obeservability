# Sentinel product demonstration

This demonstration uses the local console at `http://127.0.0.1:5173`. Every value on these pages is a labelled demonstration fixture. It is not live lab telemetry.

## Repeatable path

1. Open `/login` and continue to the demonstration console.
2. Open `/overview`. The command centre shows what is broken, impact and the next action for `INC-2041`.
3. Open `/alerts` and confirm the firing alerts linked to demonstration incidents.
4. Open `/incidents/INC-2041`. Review the evidence timeline, verified evidence and simulated hypotheses. The page states that correlation is not proof of causation.
5. Open `/copilot` and `/copilot?view=anomalies`. Simulated intelligence stays labelled.
6. Open `/dashboards/dash-1`, `dash-5`, `dash-6`, `dash-8` and `dash-9` for Kubernetes, SQL Server, PostgreSQL, Elasticsearch and Kafka demonstration templates.
7. Open `/setup` and walk the nine setup steps. Confirm there are no password, DSN or token fields.
8. Open `/administration/data-sources`. Unconfigured or unimplemented checks stay honest.

## Live lab path

The deployed lab console is `https://sentinel.k8s.ad.aurowise.com`. Unauthenticated `/login` shows Aurowise Keycloak. `/api/sentinel/health` returns 401 without a session.

After an authorised SSO session:

1. Open `/overview`. Confirm live backend incidents, no `INC-2041`, and no simulated fallback.
2. Open `/dashboards/dash-1`. Connected Kubernetes panels show live Prometheus values. Unconnected panels state that demonstration values were not loaded.
3. Open `/explore` and run a catalogue query.
4. Open `/alerts`. Confirm Alertmanager results or the honest empty state.
5. Open `/incidents` and one live UUID. Confirm verified evidence, audit history and that correlation is not proof of causation.
6. Open `/copilot`. Confirm stored RCA for a backend UUID. Simulated Copilot answers stay unavailable.
7. Open `/administration/data-sources`. Prometheus, Alertmanager, Loki and Kubernetes are configured. SQL Server, Kafka, Elasticsearch, PostgreSQL, Thanos and OpenTelemetry stay `unconfigured`.
8. Open `/dashboards/dash-5`, `dash-6`, `dash-8` and `dash-9`. Unconfigured integrations must not load demonstration values.

Grok and autonomous remediation stay disabled. Historical leftover incidents remain visible until a separately approved reconciliation.

## Screenshots

Demonstration screenshots are in [screenshots/overnight](screenshots/overnight/). `lab-login.png` is the live lab sign-in page. Authenticated live acceptance screenshots are in [screenshots/mvp-acceptance](screenshots/mvp-acceptance/).
