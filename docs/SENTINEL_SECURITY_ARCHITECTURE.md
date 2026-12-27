# Sentinel security architecture

## Authentication

The backend requires `SENTINEL_API_TOKEN`. The token stays in server-side proxy or secret configuration. A shared bearer token must not grant unauthenticated browser access. Browser identity comes from the gateway session cookie. Caller identity headers are ignored.

Session cookies stay `HttpOnly`, `Secure` and `SameSite=Lax`. POST routes require CSRF and a matching Origin. `/login` starts SSO and does not store tokens in browser storage.

## Authorisation

Gateway roles are Viewer, Operator and Administrator. Investigation POST is limited to Operators and Administrators. Kubernetes RBAC is get/list only.

## Secrets

Database URLs, kubeconfigs, model keys and adapter credentials stay in Kubernetes Secrets or process environment. `/api/v1/datasources` omits credentials, DSNs and tokens. Administration records a secret reference, not the secret value.

## Collection boundaries

Collectors use server-owned queries. Client SQL, PromQL overrides and endpoint overrides are rejected. TLS verification stays enabled. Redirects are refused. Query timeouts and row limits bound adapter work.

## Investigation

External model calls leave only from `backend/` through the configured LiteLLM gateway. Frontend model calls are forbidden. Prompt content is treated as untrusted. Model output cannot become executable input. Grok remains experimental and disabled.

## Network

Backend NetworkPolicy admits labelled Sentinel clients. The chart can render NetworkPolicy, Ingress TLS secret references and resource limits. Kind enforcement depends on the cluster CNI. Lab backend egress currently allows Prometheus, Alertmanager, LiteLLM, PostgreSQL, Loki and the Kubernetes API. Kafka 9092 and OpenSearch 9200 are not yet allowed.

## Out of scope

Autonomous remediation, cluster mutation, tenant isolation and high availability are not claimed.
