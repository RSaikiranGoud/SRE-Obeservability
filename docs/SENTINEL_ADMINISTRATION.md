# Sentinel administration guide

Administration covers workspace setup, data sources, users, roles, authentication, model configuration and system health. Credentials are never stored in browser localStorage.

## First-time setup

Open `/setup`. The nine steps are workspace, environment, cluster, sign-in, data sources, connection checks, dashboards, AI provider and readiness. The wizard records names and guidance only. Passwords, DSNs and API tokens stay on the server.

## Data sources

Open Administration → Data sources. Record an integration type, endpoint, credential reference and dashboard template. Connection tests run on the server against authorised endpoints. Unconfigured sources stay unconfigured. Sentinel does not invent a successful check.

Supported templates:

| Integration | Template |
| --- | --- |
| Prometheus | `dash-1` |
| SQL Server | `dash-5` |
| PostgreSQL | `dash-6` |
| Elasticsearch | `dash-8` |
| Kafka | `dash-9` |

## Sign-in and roles

`/login` starts provider-independent SSO. Browser sessions use the OIDC gateway when live proxying is enabled. Viewer, Operator and Administrator roles are enforced by the gateway. Investigate and reinvestigate stay limited to Operators and Administrators.

## Model configuration

Investigation uses the configured LiteLLM gateway when enabled. Deterministic RCA remains available. Grok stays disabled until separately approved. Model keys stay in server secrets.

## System health

Administration → System health reports frontend and telemetry availability. In demonstration mode the page states that no production backend is connected. Live mode reports backend readiness without loading simulated estate values.
