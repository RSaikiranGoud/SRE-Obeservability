# Integration Phase 2B — Authentication and live activation preparation

**Date:** 23 December 2026  
**Status:** approved; implementation recorded in `docs/SENTINEL_INTEGRATION_PHASE2B_IMPLEMENTATION.md`  
**Phase 2 checkpoint:** `cefe6c3`  
**Default `SERVICE_MODE`:** `demo`  
**Default `LIVE_API_ENABLED`:** `false`  
**Application code changed:** no  
**Identity provider installed:** no  
**Deployed:** no  
**Live API activated:** no  
**Cluster inspected:** no

This assessment is repository-only. It recommends a standards-based OIDC architecture for self-hosted Kubernetes and enterprise use. It does not install an identity provider, change application code, deploy infrastructure or activate live mode.

## Current state

| Surface | Current behaviour |
| --- | --- |
| Browser console | Unguarded SPA routes. Administration users, roles and OIDC fields are local mock records. |
| Frontend nginx | Serves the SPA. `/api/telemetry/live` proxies six allowlisted Prometheus queries with no user session. Allowlisted `/api/v1/*` and `/api/sentinel/*` routes return `503 live_api_disabled`. Unknown `/api/` paths return `404`. |
| Backend FastAPI | ClusterIP `:8000`, no Ingress. `/health` and `/ready` are public on the cluster network. All `/api/v1/*` routes require `Authorization: Bearer` `SENTINEL_API_TOKEN`. Missing configuration returns `503 api_auth_not_configured`. A bad or absent token returns `401 invalid_credentials`. There is no user identity, role check or CORS middleware. |
| Ingress | Traefik host `sentinel.k8s.ad.aurowise.com`, TLS secret `sentinel-frontend-tls` from ClusterAdcsIssuer `aurowise-adcs`. README also records `http://sentinel.k8s.ad.aurowise.com`. |
| NetworkPolicy | Backend ingress admits only pods labelled `sentinel-client: "true"`. Frontend pods are labelled `app.kubernetes.io/name: sentinel-frontend`. The prepared amendment is unapplied. The frontend Deployment has no NetworkPolicy. |
| Live session probe | `GET /api/sentinel/session` is reserved and fail-closed. Phase 2 expects `{ authenticated, authorised, role }` and never a token. |
| Live role gate | `src/services/live/access.ts` currently authorises `Administrator`, `SRE` and `Operator`. `Viewer` is not authorised. Demo administration identities are rejected. |

The backend token authenticates a trusted server to FastAPI. It does not authenticate a browser user. A shared bearer token must not grant unauthenticated browser access.

## Existing identity infrastructure

Repository evidence, not a live cluster inventory:

| Component | Evidence | Assessment use |
| --- | --- | --- |
| On-prem Active Directory naming | Hosts and registry use `*.k8s.ad.aurowise.com` and `ad.aurowise.com` | Reuse the existing directory as the user source. |
| AD Certificate Services | Ingress certificate issuer `aurowise-adcs` | Keep TLS on the existing AD CS chain. |
| Traefik | Frontend Ingress class `traefik` | Keep Traefik as the TLS edge. Add authentication in front of Sentinel, not a second public backend Ingress. |
| Harbor | `harbor.k8s.ad.aurowise.com` | Pull any later gateway image through the existing registry after approval. |
| Keycloak | No manifest, URL or realm in this repository | Candidate self-hosted OIDC broker only if no existing OIDC issuer is found. |
| Microsoft Entra ID | No tenant, app registration or issuer in this repository | Candidate enterprise IdP only if the organisation already operates Entra. |
| AD FS or another OIDC issuer | Not documented here | Must be confirmed before any install decision. |
| oauth2-proxy or Traefik ForwardAuth | Not present | Recommended gateway pattern; not installed in this assessment. |

Live discovery of Keycloak, Entra ID, AD FS or LDAP was not performed. Cluster reads require later explicit authorisation.

## Recommended architecture

Use OpenID Connect Authorization Code with PKCE, terminated at a same-origin gateway. The browser receives an `HttpOnly` session cookie. The SPA never stores an access token, refresh token or `SENTINEL_API_TOKEN`.

```text
Browser
  -> Traefik TLS (sentinel.k8s.ad.aurowise.com)
    -> Sentinel frontend nginx
      -> oauth2-proxy (OIDC login, session cookie, role claims)
        -> existing IdP (Entra ID, AD FS, or later approved Keycloak)
      -> auth_request / session handler
      -> FastAPI ClusterIP with server-side SENTINEL_API_TOKEN
```

Recommended building blocks:

1. **Identity provider.** Reuse the organisation IdP that already issues OIDC tokens for this estate. Prefer Microsoft Entra ID when that tenant is already the enterprise login. Prefer AD FS when the estate is on-prem AD and AD FS already publishes OIDC. Use Keycloak only when no existing OIDC issuer exists and a later approval authorises a new self-hosted broker federated to AD.
2. **Gateway.** Run `oauth2-proxy` as a ClusterIP service in `sentinel-ai-sre`, or Traefik ForwardAuth to that service. nginx `auth_request` remains the enforcement point already prepared in `k8s/nginx-backend-proxy.prepared.conf`.
3. **Session.** Cookie name scoped to the Sentinel host, `Secure`, `HttpOnly`, `SameSite=Lax`, short idle timeout, absolute timeout, and rotation after login.
4. **Authorisation.** Map IdP groups to Sentinel roles on the server. Enforce those roles in the gateway before any backend token is injected.
5. **Backend.** Keep FastAPI bearer-token auth unchanged. Only the frontend gateway may present `SENTINEL_API_TOKEN`.

This matches the existing constraints: same-origin `/api/v1`, token stays server-side, no frontend model calls, no second detector or incident store.

### Identity-provider choice

| Option | Fit | Use when | Do not use when |
| --- | --- | --- | --- |
| Existing Entra ID | Strong enterprise OIDC, MFA, conditional access, group claims | The organisation already has an Entra tenant and can register a confidential or PKCE web app for Sentinel | No tenant exists; do not create one in this assessment |
| Existing AD FS | Strong on-prem OIDC in front of AD | AD FS already serves `ad.aurowise.com` applications | AD FS is absent; do not stand it up solely for Sentinel without approval |
| Keycloak | Strong self-hosted OIDC, LDAP/AD federation, realm roles | No existing OIDC issuer exists and a later phase approves a new IdP | An Entra or AD FS issuer already exists |
| nginx basic auth or a shared UI password | Weak | Never for live Sentinel | Always insufficient |
| SPA-held OIDC tokens | Poor fit | Avoid | Tokens in browser storage violate the current secret rules |

**Recommendation:** keep the IdP decision as a discovery result. Implement one OIDC client against the existing issuer. Do not install Keycloak unless discovery proves that no reusable OIDC issuer exists and a later approval authorises that install.

## `GET /api/sentinel/session`

This route establishes the browser identity. It is a gateway route. It does not call FastAPI and never returns `SENTINEL_API_TOKEN`, an OIDC access token or a refresh token.

Required behaviour after a later approved implementation:

| Caller state | Response |
| --- | --- |
| No session cookie, expired session, or invalid cookie | `401` `{ "detail": "unauthenticated" }` |
| Valid session, no Sentinel role | `403` `{ "detail": "unauthorised" }` |
| Valid session with Viewer, Operator or Administrator | `200` `{ "authenticated": true, "authorised": true, "role": "Viewer" }` |

Rules:

- The handler reads identity only from the verified gateway session.
- Browser headers such as `X-User`, `X-Forwarded-User`, `X-Auth-Request-User`, `X-Email`, `Remote-User` and `Authorization` are ignored for identity.
- Demo administration users in `localStorage` cannot create this session.
- The Phase 2 client already calls this path with `credentials: "same-origin"` and fails closed on `401`, `403`, non-JSON and schema mismatch.

Login start is `GET /oauth2/start` or the IdP redirect owned by oauth2-proxy. The SPA does not collect passwords.

## Server-side authorisation and roles

Authorisation is enforced at the gateway for every sensitive route, including `curl` and other clients that never load the SPA.

Proposed live roles:

| Role | Live read | Live telemetry | `POST .../investigate` | `POST /api/v1/analysis/run` | Administration |
| --- | --- | --- | --- | --- | --- |
| Viewer | Incidents, incident detail, investigation, anomalies, metrics status, health, ready | Yes, allowlisted queries only | No | No | No |
| Operator | Same as Viewer | Yes | Yes, still read-only investigation | No | No |
| Administrator | Same as Operator | Yes | Yes | Yes | Later server-side admin only |

Mapping notes:

- Phase 2 currently authorises `Administrator`, `SRE` and `Operator`. After approval, map existing `SRE` IdP or demo labels to **Operator**.
- Administration **Editor** remains a dashboard-editing label. It is not a live API role.
- **Viewer** can read live operational data and cannot start investigation or analysis.
- FastAPI continues to treat any valid service token as fully authorised. Role checks therefore belong on the gateway, before token injection. Direct ClusterIP calls that already possess `SENTINEL_API_TOKEN` remain an operator break-glass path and must stay off Ingress.

Unauthenticated callers receive `401`. Authenticated callers without the required role receive `403`. The gateway must not inject the backend token on either failure.

## Token, header and route protection

`SENTINEL_API_TOKEN` stays in the existing server-side secret. nginx may inject `Authorization: Bearer …` only after `auth_request` succeeds. `proxy_pass_request_headers` stays off so a browser `Authorization` header cannot become the service token.

Protect these same-origin routes with the session and role check:

- `GET /api/sentinel/session`
- `GET /api/sentinel/health`
- `GET /api/sentinel/ready`
- `GET /api/v1/metrics/status`
- `GET /api/v1/anomalies`
- `GET /api/v1/incidents`
- `GET /api/v1/incidents/{uuid}`
- `GET /api/v1/incidents/{uuid}/investigation`
- `POST /api/v1/incidents/{uuid}/investigate`
- `POST /api/v1/analysis/run`
- `GET /api/telemetry/live`

Unknown `/api/` paths, including `/api/v1/query`, remain `404`.

Direct-request controls:

- Traefik continues to expose only the frontend Service. FastAPI stays ClusterIP with no Ingress.
- A request to `https://sentinel.k8s.ad.aurowise.com/api/v1/incidents` without a valid session returns `401` even when the SPA is not loaded.
- Port-forward to the backend remains an operator path that still needs the service token. It is not a browser login.

Browser-supplied identity headers:

- Traefik and nginx must clear client-supplied identity headers before the auth subrequest.
- Only oauth2-proxy, after verifying the session, may set identity headers on the internal auth response.
- nginx must not copy those headers to FastAPI. The backend authenticates the gateway token, not a user header.

CSRF: cookie sessions require `SameSite=Lax` at minimum and an Origin/Referer or CSRF check on `POST` investigate and analysis routes.

## Telemetry proxy

`GET /api/telemetry/live` needs the same user-session protection.

Current Kubernetes nginx forwards six fixed aggregate queries to in-cluster Prometheus with `proxy_pass_request_headers off`. The query allowlist is necessary and remains. The route is reachable through the same Traefik host as the SPA and currently requires no login. After live activation, an anonymous caller could read cluster memory, CPU, node, pod, restart and scrape-health aggregates.

Required later change:

- Keep the six-query allowlist and header stripping.
- Require a valid Viewer, Operator or Administrator session before proxying to Prometheus.
- Leave local Docker `/api/telemetry/live` as `404`.
- Do not send `SENTINEL_API_TOKEN` to Prometheus.

Dashboards and the demo Explorer stay on mock telemetry until a later approved phase. Live Prometheus Explorer already uses this route on Kubernetes and would inherit the session check.

## NetworkPolicy, ingress, TLS, session and logout

### NetworkPolicy

- Keep backend ingress closed except `sentinel-client: "true"` and, after approval, `app.kubernetes.io/name: sentinel-frontend`.
- Do not admit Traefik, oauth2-proxy or other namespaces directly to backend port 8000.
- Add frontend ingress later so only Traefik, and oauth2-proxy if it is a separate pod, can reach frontend port 8080.
- Allow frontend egress to backend 8000, Prometheus 9090, DNS, and the oauth2-proxy or IdP endpoints required for login.
- Do not apply `k8s/networkpolicy-frontend-backend.prepared.yaml` until live activation is approved.

### Ingress and TLS

- Keep host `sentinel.k8s.ad.aurowise.com` and the existing AD CS certificate.
- Redirect HTTP to HTTPS before session cookies are issued. The current README still lists an HTTP URL.
- Trust the AD CS chain on validation workstations. README records that this workstation did not trust that chain.
- oauth2-proxy redirect URI: `https://sentinel.k8s.ad.aurowise.com/oauth2/callback`.
- Do not publish FastAPI on Ingress.

### Session security

- `Secure`, `HttpOnly`, `SameSite=Lax` cookies.
- Idle timeout suitable for an operations console, plus an absolute timeout.
- Session cookie scoped to the Sentinel host.
- No tokens in `localStorage`, sessionStorage or frontend bundles.
- `GET /api/sentinel/session` uses `Cache-Control: no-store`.

### Logout

- `POST` or `GET /oauth2/sign_out` clears the Sentinel session cookie.
- Perform OIDC RP-initiated logout against the IdP `end_session_endpoint` when the issuer publishes one.
- After logout, `/api/sentinel/session` and all live API routes return `401`.
- Browser back-button access to a cached SPA shell must still fail live API calls.

## Prepared deployment configuration

Do not apply this configuration until Phase 2B implementation and live activation are separately approved.

| Item | Current source state | Later activation requirement |
| --- | --- | --- |
| Mode flags | `SERVICE_MODE="demo"`, `LIVE_API_ENABLED=false` | Change only in an approved enablement commit |
| nginx ConfigMap | Live backend and session routes return `503` | Mount the authenticated proxy after the session handler exists |
| Prepared proxy | `k8s/nginx-backend-proxy.prepared.conf`, unmounted | Add session, role and telemetry `auth_request` locations |
| oauth2-proxy | Absent | Deploy ClusterIP, confidential client secret, cookie secret |
| IdP application | Absent from this repo | Register redirect URI, groups and logout URL on the chosen issuer |
| `SENTINEL_API_TOKEN` | Backend Secret `sentinel-secrets` | Mount into the frontend gateway only; never into the SPA |
| NetworkPolicy | Active backend policy unchanged | Apply the prepared backend amendment and a frontend ingress policy |
| Ingress TLS | Traefik + AD CS | Add HTTP-to-HTTPS redirect |
| Image digest | Frontend digest unchanged | Rebuild and pin only in an authorised deployment |

Illustrative later objects, not created in this assessment:

- Secret `sentinel-oidc` with client secret and cookie secret
- ConfigMap values for issuer URL, client ID, redirect URL and role-group mapping
- Deployment and Service `sentinel-oauth2-proxy`
- nginx locations for `/oauth2/`, `/api/sentinel/session` and authenticated `/api/`

## Home lab validation plan

Run only after a later approval authorises cluster reads, then a later approval authorises deployment. This assessment does not run these steps.

1. Confirm default flags remain demo and live API disabled.
2. With authorisation, inventory existing OIDC issuers: Entra ID, AD FS, Keycloak, oauth2-proxy, Traefik middlewares. Record issuer URL and group claim names. Do not install anything during discovery.
3. Register a Sentinel OIDC client on the chosen existing issuer. Use Authorization Code with PKCE. Store the client secret server-side.
4. Create Viewer, Operator and Administrator groups or app roles. Assign one lab user to each.
5. Deploy oauth2-proxy and the authenticated nginx configuration to a non-production validation window. Keep FastAPI off Ingress.
6. Confirm HTTPS login, then `GET /api/sentinel/session` returns the expected role and no token.
7. Confirm an Operator can read `/api/v1/incidents` and `/api/v1/anomalies` through the UI and through `curl` with the session cookie.
8. Confirm `/api/telemetry/live?metric=memory&start=…&end=…&step=30` succeeds only with a session.
9. Run the negative tests below.
10. Log out and confirm live routes return `401`.
11. Confirm dashboards, demo Explorer and Copilot investigation remain on their current paths while `SERVICE_MODE` is still demo, or follow the later approved enablement sequence if live incident mode is also authorised.
12. Keep a rollback window open until the negative tests pass.

## Negative authentication tests

These tests belong to the later implementation and validation phases. They were not executed against a cluster in this assessment.

| Case | Expected result |
| --- | --- |
| Anonymous `GET /api/sentinel/session` | `401 unauthenticated` |
| Anonymous `GET /api/v1/incidents` through Ingress | `401`, no incident payload |
| Anonymous `GET /api/telemetry/live` with a valid metric query | `401` after telemetry protection |
| Expired or forged session cookie | `401` |
| Browser `Authorization: Bearer` with any value, including a guessed service token | Header stripped; `401` without a session |
| Browser `X-Forwarded-User`, `X-Auth-Request-User` or `Remote-User` | Ignored; `401` without a session |
| Authenticated user with no Sentinel role | `403 unauthorised` |
| Viewer `POST /api/v1/incidents/{uuid}/investigate` | `403` |
| Viewer `POST /api/v1/analysis/run` | `403` |
| Operator `POST /api/v1/analysis/run` | `403` |
| Direct FastAPI `/api/v1/incidents` without bearer token | `401 invalid_credentials` |
| Direct FastAPI with the service token from a browser | Must be impossible; token absent from bundles and storage |
| `/api/v1/query` | `404` |
| Demo administration user only | Live session remains unauthenticated |
| Live request failure | UI error or unavailable state; no mock incident fallback |
| After logout | Session and live routes `401` |

Positive checks: authorised Viewer reads; Operator investigates; Administrator can run analysis; incident IDs remain UUIDs; statuses remain `open|resolved|retired`.

## Rollback

1. Set `SERVICE_MODE` to `demo` and `LIVE_API_ENABLED` to `false`.
2. Restore fail-closed nginx locations that return `503 live_api_disabled`.
3. Remove oauth2-proxy routing and restore the previous frontend ConfigMap.
4. Revert NetworkPolicy to `backend/deploy/networkpolicy.yaml` if the prepared amendment was applied.
5. Leave the IdP application registration disabled or unused; do not delete an organisation IdP.
6. Redeploy the previous frontend image digest only if an authorised deployment occurred.
7. Confirm `/incidents` shows demonstration `INC-*` records and anonymous live API calls fail closed.

Rollback does not modify the backend detector, incident store, Prometheus allowlist queries or AD CS issuer.

## Dependencies

- Existing Traefik Ingress, AD CS certificate and Harbor registry
- An existing OIDC issuer, confirmed by later authorised discovery
- oauth2-proxy or an equivalent standards-based gateway, after approval
- Server-side secrets for the OIDC client, cookie key and `SENTINEL_API_TOKEN`
- Group or app-role claims for Viewer, Operator and Administrator
- Prepared nginx `auth_request` proxy and NetworkPolicy amendment
- Workstation trust of the AD CS chain for HTTPS validation

## Implementation plan after approval

Phase 2B implementation is not started. After approval, the next code-and-config phase should:

1. Record the chosen existing IdP from authorised discovery.
2. Add oauth2-proxy manifests and secret references, still unapplied until deployment approval.
3. Implement `/api/sentinel/session`, login, logout and role mapping on the gateway.
4. Extend the prepared nginx proxy so every sensitive route, including telemetry, requires `auth_request`.
5. Strip client identity headers and keep backend token injection server-side.
6. Add frontend NetworkPolicy and HTTP-to-HTTPS redirect as prepared files.
7. Add automated negative authentication tests with mocked gateway responses.
8. Keep `SERVICE_MODE="demo"` and `LIVE_API_ENABLED=false`.
9. Stop again before any cluster apply or live activation.

Phase 3 is not started.

## Stop

Do not install an identity provider, change application code, deploy infrastructure, apply NetworkPolicy, inject credentials or activate live API access until this assessment is approved.
