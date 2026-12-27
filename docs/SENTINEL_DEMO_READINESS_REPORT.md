# Sentinel demonstration readiness report

**Date:** 26 December 2026  
**Verdict:** DEPLOYED. Live Gemini and Grok Copilot, structured Jira `AS-1`, and operator-selected Grok 4.7 verified. Authenticated UI rehearsal outstanding.  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`  
**High availability:** not claimed  
**Tenant isolation:** not claimed  
**Grok:** selectable, available, lab flag `true`. Default provider remains LiteLLM  
**Remediation:** disabled  
**Jira:** configured for Aurowise-Sentinal (`AS` / `10100`). Automatic creation and closure disabled  
**Historical reconciliation flag:** remains `false` after the approved apply

The genuine Copilot and Jira release is deployed. Live Copilot answers come from LiteLLM Gemini 3.5 Flash-Lite by default, and from Grok 4.7 when an operator selects it. Simulated Copilot answers are not used in live mode. Jira Cloud is configured for `https://lednexora.atlassian.net`, project **Aurowise-Sentinal**, key `AS`, ID `10100`, issue type `Task`. One authorised integration ticket, `AS-1`, was created from Kafka incident `7040778f-b02b-496d-8599-30fd75722c47` and later updated in place with a structured ADF report. Ticket creation is not simulated.

Authenticated browser rehearsal of Command Centre, dashboards, investigation, Copilot, incident detail and the Jira ticket could not be completed in this session: Sentinel redirected to `/login?error=unauthenticated`, and Jira redirected to the Atlassian login page. Unauthenticated Copilot and Jira APIs return 401.

## Exact deployed versions

| Component | Image |
| --- | --- |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.17@sha256:ae1a0ca73a537746da436b83bf00d5b7909b648cbc337d09cf2364ac8b0a310e` |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.11@sha256:212daa6eb0deea047f62a01ec7c9061d849f2fc8b6cd9bf09d5f538532651ff7` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.6@sha256:76ee41779adc3be84e41078945b93472e1c7b1bac13c09e38f614c61ae55583b` |

ReplicaSets: backend `sentinel-98b6b6fdf`, frontend `sentinel-frontend-5c9cbb7446`, gateway `sentinel-auth-gateway-844bc64f77`.

Rollback:

| Component | Image |
| --- | --- |
| Backend | `0.2.15@sha256:ab2642710daee8372facae13a66c3349dfbe22477719e6bd6cbe7f9063a947b5` |
| Frontend | `1.8.10@sha256:4c19027b2c8c8abee9bc2a0f5a777ff49f1769eed7815eb5eff2d2846d0013d5` |
| Gateway | `0.1.5@sha256:23f4e80ea7e003f6bdaf1e8ef8d21215b964d6e7c1d21ac3916dd9e12f0b3409` |

Rollback YAML is retained at `C:\Users\rkiran\AppData\Local\Temp\3\sentinel-rollback-189\`.

Backend health: `0.2.17` alive, read-only, ready. CNPG `postgresql-cluster` is 3/3 healthy. Kafka bootstrap remains `kafka-kafka-bootstrap.kafka.svc:9092`. Gateway `SENTINEL_LIVE_INVESTIGATE_ENABLED=true`. Analysis POST remains disabled.

## Configured models

| Model | Live state |
| --- | --- |
| Deterministic playbooks | available |
| Gemini 3.5 Flash-Lite (`gemini/gemini-3.5-flash-lite`) | available, default, LiteLLM probe healthy |
| Grok 4.7 | selectable, available. `SENTINEL_LAB_GROK_ENABLED=true`. Operator-selected answers report provider `grok` and model `grok-4.7`. Gemini is not substituted |

LiteLLM currently serves only Gemini 3.5 Flash-Lite.

## Copilot and Jira live verification

In-cluster checks against backend `0.2.17` used the pod identity and did not print secrets. Earlier Gemini checks on `0.2.15` remain recorded below where noted.

- Catalogue listed Deterministic, Gemini 3.5 Flash-Lite and Grok 4.7.
- Six demonstration questions returned **LIVE AI**, provider `litellm`, model `gemini/gemini-3.5-flash-lite`.
- Answers cited live evidence: 6 ready nodes, 158 running pods, Kafka incidents `7040778f-b02b-496d-8599-30fd75722c47` and `a2390282-dc5c-4266-bf55-8328607dd67b`.
- Follow-up **What evidence supports that conclusion?** returned LIVE AI with incident citations.
- Conversation `343d3ec4-bde8-4ed9-94fd-959608f19cda` persisted 16 messages, environment `default`, cluster `aurowise`, incident context set.
- Token usage was recorded on Gemini answers. `executed_actions` stayed empty.
- Grok 4.7 returned **LIVE AI**, provider `grok`, model `grok-4.7` for estate health, Kafka investigation, evidence follow-up, Jira preview and historical RCA. Gemini was not substituted. `executed_actions` stayed empty.
- Jira connection test: authenticated as Saikiran, scoped-token routing, project `AS` found, Task available, Browse Projects and Create Issues granted.
- Previous project configuration was removed. Live ConfigMap now sets `SENTINEL_JIRA_PROJECT=AS` and `SENTINEL_JIRA_PROJECT_ID=10100`.
- Authorised ticket `AS-1` was created from Kafka incident `7040778f-b02b-496d-8599-30fd75722c47`. URL `https://lednexora.atlassian.net/browse/AS-1`. Project `AS`, issue type Task, status `To Do`, label `sentinel-integration-test`.
- Ticket `AS-1` was updated in place. The ADF description now includes Executive summary, incident details, affected resources, evidence, timeline, confirmed findings, diagnostic actions, recovery criteria and the Sentinel incident link. Issue key, URL, PostgreSQL mapping and earlier audit rows were preserved. Audit events: `created`, `refreshed`, `description_updated`.
- Incident Jira API returns the `AS-1` link. PostgreSQL `sentinel_jira_links` stores the incident UUID and `AS-1`.
- Copilot retrieved the associated `AS-1` link for the selected incident.
- A second create returned `exists` and did not open another issue.
- Jira status refresh updated `last_sync` and kept status `To Do`.
- Automatic ticket creation and automatic ticket closure remain `false`.
- Live telemetry query `node-cpu` returned 7 node series. Instant `ready-nodes` returned 6.
- Kafka snapshot: 3/3 brokers online, 51 partitions, 0 consumer groups, lag 0, 0 offline partitions.

## Grok runtime

Operator-triggered server-side Grok use is approved. The official SDK key is stored in Secret `sentinel-grok-lab` and is not in Git, the frontend or the gateway. Backend `0.2.17` includes `cursor-sdk`, mounts the Secret, and uses a writable `/tmp`. `sentinel-isolation` allows HTTPS only to the SDK destinations resolved on 26 December 2026. Those addresses can change. Unrestricted HTTPS was not opened.

Live catalogue: Grok 4.7 available and selectable. Default provider remains LiteLLM. Scheduled or unattended Grok investigations stay disabled. Privacy Mode and zero-data-retention guarantees do not cover requests sent with a user's own API keys. The key was pasted in chat and should be rotated.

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
| Grok 4.7 | available, operator-selected |
| Jira Cloud | configured. Site `https://lednexora.atlassian.net`, project `AS` / `10100`, issue type Task. Linked issue `AS-1`. Automatic creation and closure disabled |

## Authenticated rehearsal

An authorised SSO session was not available after the `1.8.11` rollout: the incident page redirected to `/login?error=unauthenticated`. Credential files for Playwright live specs are absent. No password was entered.

The previous authenticated rehearsal remains recorded against `1.8.9` / `0.2.13`. It is not evidence for the `1.8.11` Copilot and Jira screens.

Playwright live specs stayed skipped. Local Playwright logged `LiveApiError` 503 because the demo web server has no live backend. Those tests still passed.

## Screenshots

| Page | File |
| --- | --- |
| Login `1.8.10` | `release-1810-login-dark-1440.png` |

Authenticated Command Centre, Kubernetes, Kafka, investigation, Copilot, incident detail and Jira ticket screenshots remain outstanding until an authorised Sentinel SSO session and an Atlassian login are available.

Earlier `1.8.9` / `0.2.13` images remain in [screenshots/demo-readiness](screenshots/demo-readiness/).

## Regression test results

- Backend unittest: 363 OK, 8 skipped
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

1. Authenticated SSO rehearsal and `1.8.11` product screenshots.
2. Authenticated screenshots of incident detail and Jira issue `AS-1`.
3. Rotate the Grok SDK key that was pasted in chat.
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
4. Open the current Kafka incident and show linked Jira issue `AS-1`.
5. Open Copilot, keep Gemini selected, ask the six demonstration questions and one follow-up. Ask which Jira ticket is linked to the Kafka incident.
6. Select Grok 4.7 and show a LIVE AI answer with provider `grok` and model `grok-4.7`.
7. Open Administration integrations and confirm Jira configured for project `AS`, with automatic creation disabled. Open `AS-1` in Jira. Do not create a second ticket.
8. Show unconfigured platform dashboards, Explorer, empty alerts and Kafka `connected`.

If the live estate later has no current verified faults, keep live pages honest and use the labelled local demonstration scenario.

## Evening acceptance checklist

- [x] Backend `0.2.17` is Ready
- [x] Frontend `1.8.11` replicas are Ready
- [x] Gateway `0.1.6` replicas are Ready
- [ ] SSO reaches `/overview`
- [ ] Command Centre shows current faults separately from historical review
- [ ] Manual refresh and 30s auto refresh update last refresh
- [ ] Kubernetes dashboard shows live node and workload values
- [ ] Kafka dashboard shows 3 brokers and the current consumer findings
- [x] Live Copilot returns Gemini answers with evidence citations
- [x] Follow-up questions persist in the conversation
- [x] Grok 4.7 is selectable and returns LIVE AI without substituting Gemini
- [x] Jira is configured for project `AS` and does not simulate ticket creation
- [x] Authorised ticket `AS-1` is linked to the Kafka incident
- [ ] Authenticated incident detail and Jira ticket screenshots are captured
- [ ] SQL Server, PostgreSQL and OpenSearch dashboards stay unconfigured
- [ ] Current Kafka RCA and historical crashloop RCA both open
- [ ] Browser console has no unexpected errors
- [x] CNPG cluster remains healthy
- [x] Rollback images `0.2.15` and `1.8.10` remain available
- [x] Unattended Grok and remediation remain disabled
