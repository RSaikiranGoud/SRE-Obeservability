# Sentinel demonstration readiness report

**Date:** 26 December 2026  
**Verdict:** DEPLOYED. Live Copilot verified. Authenticated UI rehearsal outstanding.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`  
**High availability:** not claimed  
**Tenant isolation:** not claimed  
**Grok:** selectable, unavailable, lab flag `false`  
**Remediation:** disabled  
**Jira:** Not configured  
**Historical reconciliation flag:** remains `false` after the approved apply

The genuine Copilot and Jira release is deployed. Live Copilot answers come from LiteLLM Gemini 3.5 Flash-Lite and real infrastructure evidence. Simulated Copilot answers are not used in live mode. Jira Cloud is deployed for `https://lednexora.atlassian.net` and stays Not configured until an authorised credential and target project are provided. Ticket creation is not simulated.

Authenticated browser rehearsal of Command Centre, dashboards, investigation, Copilot and Jira preview could not be completed in this session: the previous SSO session had expired and Keycloak required a username and password. Unauthenticated Copilot and Jira APIs return 401.

## Exact deployed versions

| Component | Image |
| --- | --- |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.14@sha256:1e1b42cde7ccce5fe42c41332798cc589995327a7e011b466d47961a66e2142a` |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.10@sha256:4c19027b2c8c8abee9bc2a0f5a777ff49f1769eed7815eb5eff2d2846d0013d5` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.6@sha256:76ee41779adc3be84e41078945b93472e1c7b1bac13c09e38f614c61ae55583b` |

Source checkpoint: `8e8e8c9`. ReplicaSets: backend `sentinel-ccfcc9645`, frontend `sentinel-frontend-69c76b9f94`, gateway `sentinel-auth-gateway-844bc64f77`.

Rollback:

| Component | Image |
| --- | --- |
| Backend | `0.2.13@sha256:f87dd1707fc1aa0c984e9aa7f3897b08048455505f18de897fef64a86b8567a6` |
| Frontend | `1.8.9@sha256:016bdeb2d9557165b634a642a3c09a827e425652d8df3d2ad4c91a44cd36a0a6` |
| Gateway | `0.1.5@sha256:23f4e80ea7e003f6bdaf1e8ef8d21215b964d6e7c1d21ac3916dd9e12f0b3409` |

Rollback YAML is retained at `C:\Users\rkiran\AppData\Local\Temp\3\sentinel-rollback-189\`.

Backend health: `0.2.14` alive, read-only, ready. Restart count 0. After Copilot load, RSS about 343 MiB, `VmHWM` about 383 MiB, `kubectl top` 312Mi. CNPG `postgresql-cluster` is 3/3 healthy. Kafka bootstrap remains `kafka-kafka-bootstrap.kafka.svc:9092`. Gateway `SENTINEL_LIVE_INVESTIGATE_ENABLED=true`. Analysis POST remains disabled.

## Configured models

| Model | Live state |
| --- | --- |
| Deterministic playbooks | available |
| Gemini 3.5 Flash-Lite (`gemini/gemini-3.5-flash-lite`) | available, default, LiteLLM probe healthy |
| Grok 4.7 | selectable, unavailable. `SENTINEL_LAB_GROK_ENABLED=false`. Selecting it returns MODEL UNAVAILABLE and does not substitute another model |

LiteLLM currently serves only Gemini 3.5 Flash-Lite.

## Copilot and Jira live verification

In-cluster checks against backend `0.2.14` used the pod identity and did not print secrets.

- Catalogue listed Deterministic, Gemini 3.5 Flash-Lite and Grok 4.7.
- Six demonstration questions returned **LIVE AI**, provider `litellm`, model `gemini/gemini-3.5-flash-lite`.
- Answers cited live evidence: 6 ready nodes, 158 running pods, Kafka incidents `7040778f-b02b-496d-8599-30fd75722c47` and `a2390282-dc5c-4266-bf55-8328607dd67b`.
- Follow-up **What evidence supports that conclusion?** returned LIVE AI with incident citations.
- Conversation `343d3ec4-bde8-4ed9-94fd-959608f19cda` persisted 16 messages, environment `default`, cluster `aurowise`, incident context set.
- Token usage was recorded on Gemini answers. `executed_actions` stayed empty.
- Grok 4.7 returned MODEL UNAVAILABLE with observed evidence and `lab_grok_disabled`.
- Jira status: `not_configured`, site `https://lednexora.atlassian.net`, project unset, no token field.
- Connection test returned `jira_unconfigured`. Project discovery returned an empty list.
- Incident preview required confirmation, included the incident UUID, and did not create a ticket.
- Create without configuration returned 503 `jira_unconfigured`.
- Live telemetry query `node-cpu` returned 7 node series. Instant `ready-nodes` returned 6.
- Kafka snapshot: 3/3 brokers, 51 partitions, 0 consumers.

## Grok runtime

Local isolated evaluation authenticated the official Grok Build SDK key and listed `grok-4.7`. Kubernetes activation remains blocked.

Outstanding confirmations:

1. Operator-triggered server-side usage. Official documentation treats a personal key as the member's own SDK credential. Service-account keys are the documented choice for shared automation.
2. Subscription billing and a spend cap. SDK runs bill to the plan attached to the key. Local billed-cost lookup remains account-gated.
3. Data handling. Privacy Mode and zero-data-retention guarantees do not cover requests sent with a user's own API keys.

Runtime still unprepared in the cluster: production image has no `cursor-sdk`, backend `/tmp` is not writable, no `sentinel-grok-lab` Secret is mounted, and `sentinel-isolation` has no SDK egress. Prepared Stage G files remain unapplied. Scheduled or unattended Grok investigations stay disabled. The SDK key is not in Git, the frontend or the gateway.

LiteLLM Copilot was deployed without waiting for Grok activation.

## Dashboard completion status

| Dashboard | Live status |
| --- | --- |
| Kubernetes Operations `dash-1` | Complete. Live ready nodes, running pods, unavailable workloads, restarts, CPU, memory, disk and network |
| Command Centre | Complete. Current Kafka faults stay separate from the historical review queue |
| Kafka `dash-9` | Complete live snapshot from the activated adapter |
| Sentinel platform health `dash-24` | Complete live Prometheus panels |
| SQL Server `dash-5` | Honest unconfigured state. Demonstration values are not loaded |
| PostgreSQL `dash-6` | Honest unconfigured state. Demonstration values are not loaded |
| Elasticsearch / OpenSearch `dash-8` | Honest unconfigured state. Demonstration values are not loaded |

Local demonstration dashboards remain available only in the labelled local console.

## Live integration status

| Integration | State |
| --- | --- |
| Prometheus | configured |
| Alertmanager | configured |
| Loki | configured |
| Kubernetes | configured |
| Kafka | connected. 3/3 brokers, 51 partitions, 0 consumers, lag 0 |
| PostgreSQL monitor | unconfigured. No dedicated monitor DSN. Incident-store DSN was not reused |
| Elasticsearch / OpenSearch | unconfigured. Only the admin secret exists; it was not reused |
| SQL Server | unconfigured. No lab instance |
| Thanos | unconfigured |
| Tracing | unconfigured |
| LiteLLM Copilot | configured. Gemini 3.5 Flash-Lite |
| Grok 4.7 | unavailable |
| Jira Cloud | Not configured. Site URL set. Credential and project outstanding |

## Authenticated rehearsal

The deployed login page was captured after the `1.8.10` rollout. An authorised SSO session was not available: `/overview` redirected to `/login?error=unauthenticated`, and **Sign in with SSO** opened the Keycloak username and password form. Credential files for Playwright live specs are absent. No password was entered.

The previous authenticated rehearsal remains recorded against `1.8.9` / `0.2.13`. It is not evidence for the `1.8.10` Copilot and Jira screens.

Playwright live specs stayed skipped. Local Playwright logged `LiveApiError` 503 because the demo web server has no live backend. Those tests still passed.

## Screenshots

| Page | File |
| --- | --- |
| Login `1.8.10` | `release-1810-login-dark-1440.png` |

Authenticated Command Centre, Kubernetes, Kafka, investigation, Copilot, model selection, follow-up and Jira preview screenshots for this release remain outstanding until an authorised SSO session is available.

Earlier `1.8.9` / `0.2.13` images remain in [screenshots/demo-readiness](screenshots/demo-readiness/).

## Regression test results

- Backend unittest: 361 OK, 8 skipped
- `npm run build` passed
- Vitest 36 files / 117 tests passed
- Gateway unittest 15 OK
- Playwright 20 passed, 8 skipped

## Store and current findings

| Status | Count |
| --- | --- |
| Open | 57 |
| Resolved | 2338 |
| Retired | 506 |

Open categories: 50 `telemetry_gap`, 4 `collection_failure`, 1 `memory_growth`, 1 `kafka_missing_consumers`, 1 `kafka_consumer_availability`. Current anomalies: 2 Kafka criticals and 1 telemetry-gap warning for replaced frontend pod `sentinel-frontend-75dfd55bd5-hvs2k`.

Kafka currently has no consumer groups. That is a genuine live finding and a useful demonstration fault.

## Remaining blockers

1. Authenticated SSO rehearsal and `1.8.10` product screenshots.
2. Grok Kubernetes activation, pending usage, billing and data-handling confirmation plus runtime preparation.
3. Jira credential and target project.
4. PostgreSQL monitor remains unconfigured until a dedicated read-only DSN is provided.
5. OpenSearch remains unconfigured until a dedicated read-only credential is provided.
6. SQL Server and tracing are absent from the lab.
7. Open telemetry-gap incidents remain in the historical review queue.
8. Playwright live e2e remains skipped without SSO credential files.
9. High availability and tenant isolation are not claimed.

## Demonstration script

Follow the 15-minute live path in [SENTINEL_PRODUCT_DEMONSTRATION.md](SENTINEL_PRODUCT_DEMONSTRATION.md).

1. Sign in with SSO and open Command Centre.
2. Show the current Kafka fault, impact, next action and stored RCA.
3. Open Kubernetes Operations and the Kafka dashboard.
4. Open the current Kafka incident and the Jira Not configured preview.
5. Open Copilot, keep Gemini selected, ask the six demonstration questions and one follow-up.
6. Select Grok 4.7 and show MODEL UNAVAILABLE.
7. Open Administration integrations and confirm Jira Not configured.
8. Show unconfigured platform dashboards, Explorer, empty alerts and Kafka `connected`.

If the live estate later has no current verified faults, keep live pages honest and use the labelled local demonstration scenario.

## Evening acceptance checklist

- [x] Backend `0.2.14` is Ready, restart count 0, RSS well below 3Gi
- [x] Frontend `1.8.10` replicas are Ready
- [x] Gateway `0.1.6` replicas are Ready
- [ ] SSO reaches `/overview`
- [ ] Command Centre shows current faults separately from historical review
- [ ] Manual refresh and 30s auto refresh update last refresh
- [ ] Kubernetes dashboard shows live node and workload values
- [ ] Kafka dashboard shows 3 brokers and the current consumer findings
- [x] Live Copilot returns Gemini answers with evidence citations
- [x] Follow-up questions persist in the conversation
- [x] Grok 4.7 is selectable and unavailable without substitution
- [x] Jira remains Not configured and does not simulate ticket creation
- [ ] Authenticated Jira ticket preview is shown in the console
- [ ] SQL Server, PostgreSQL and OpenSearch dashboards stay unconfigured
- [ ] Current Kafka RCA and historical crashloop RCA both open
- [ ] Browser console has no unexpected errors
- [x] CNPG cluster remains healthy
- [x] Rollback images `0.2.13` and `1.8.9` remain available
- [x] Unattended Grok and remediation remain disabled
