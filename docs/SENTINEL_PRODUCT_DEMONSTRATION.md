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

## Live lab distinction

The deployed lab console is `https://sentinel.k8s.ad.aurowise.com`. Unauthenticated `/login` shows Aurowise Keycloak. `/api/sentinel/health` returns 401 without a session. Live workspace screenshots require an authorised SSO session and were not captured in this overnight run.

## Screenshots

Demonstration screenshots are in [screenshots/overnight](screenshots/overnight/). `lab-login.png` is the live lab sign-in page.
