# Integration Phase 2B — Authentication gateway implementation

**Date:** 23 December 2026  
**Status:** approved; home lab activation remains disabled pending Phase 2C discovery  
**Phase 2 checkpoint:** `cefe6c3`  
**Default `SERVICE_MODE`:** `demo`  
**Default `LIVE_API_ENABLED`:** `false`  
**Default gateway proxy flags:** `SENTINEL_LIVE_PROXY_ENABLED=false`, `SENTINEL_TELEMETRY_PROXY_ENABLED=false`  
**Keycloak installed:** no  
**Active Directory modified:** no  
**Deployed:** no  
**Live API activated:** no

This phase implements a provider-independent OIDC gateway. Active nginx still fail-closes `/api/v1/*` and `/api/sentinel/*`. Live incident mode stays off. Prepared manifests are unapplied.

## Implementation

| Component | Location |
| --- | --- |
| Gateway process | `gateway/sentinel_gateway/` |
| OIDC client, PKCE S256, discovery, JWKS | `gateway/sentinel_gateway/oidc.py` |
| Encrypted server-side session cookie | `gateway/sentinel_gateway/session.py` |
| Group-to-role mapping and method/path permissions | `gateway/sentinel_gateway/roles.py` |
| Login, logout, session, auth_request, protected routes | `gateway/sentinel_gateway/main.py` |
| Mock identity provider | `gateway/tests/mock_idp.py` |
| Prepared nginx | `k8s/nginx-auth.prepared.conf` |
| Prepared gateway, NetworkPolicy, Traefik redirect | `k8s/auth-gateway.prepared.yaml`, `k8s/networkpolicy-auth.prepared.yaml`, `k8s/traefik-https-redirect.prepared.yaml` |

The gateway uses Authlib-compatible OIDC discovery and joserfc for ID-token signature validation. Issuer, client, redirect URL, scopes, groups claim and role mapping are configuration. Keycloak and Microsoft Entra ID are not hardcoded.

Authorization Code with PKCE S256 is required. The gateway validates token signature, issuer, audience, expiry, issued-at, state and nonce. Users without a mapped Viewer, Operator or Administrator role are denied.

`GET /api/sentinel/session` returns `{ authenticated, authorised, role }` from the verified session cookie and never returns a token.

Sessions are Fernet-encrypted cookies: `HttpOnly`, `Secure` by default, `SameSite=Lax`, idle timeout and absolute timeout. Logout clears the cookies and redirects to the IdP end-session endpoint when one is configured.

Untrusted headers are stripped: `Authorization`, `X-Forwarded-User`, `X-Auth-Request-*`, `Remote-User` and similar identity headers. Permissions are enforced for every protected path and method, including direct gateway requests. `POST` routes require CSRF and a matching Origin. Sensitive responses use `Cache-Control: no-store`.

`SENTINEL_API_TOKEN` is read only by the gateway process. The SPA and active nginx ConfigMap do not contain it.

`/api/v1/*`, `/api/sentinel/health`, `/api/sentinel/ready` and `/api/telemetry/live` require a session. Telemetry keeps the six server-owned queries. While proxy flags remain false, an authorised caller receives `503 live_api_disabled` rather than backend or Prometheus data.

The gateway Service is ClusterIP only. FastAPI remains ClusterIP with no Ingress.

## Role permissions

| Role | GET live reads and telemetry | POST investigate | POST analysis/run |
| --- | --- | --- | --- |
| Viewer | Yes | No | No |
| Operator | Yes | Yes | No |
| Administrator | Yes | Yes | Yes |
| Unmapped authenticated user | Denied | Denied | Denied |

The frontend live gate now accepts Viewer, Operator and Administrator. Editor and demo administration users remain insufficient.

## Optional Keycloak LDAP federation plan

Use this only if later authorised discovery finds no existing OIDC issuer. Do not install Keycloak without separate approval.

1. Confirm AD `ad.aurowise.com` LDAP/LDAPS reachability and a read-only bind account created by directory owners. Do not modify AD in this phase.
2. Deploy Keycloak in a dedicated namespace with TLS from `aurowise-adcs`, ClusterIP plus Traefik host, and a CNPG or dedicated database approved by the owners. Do not reuse the Sentinel `sentinel` database.
3. Create realm `sentinel`, LDAP federation to AD, and groups `sentinel-viewers`, `sentinel-operators`, `sentinel-administrators`.
4. Create confidential client `sentinel-console` with redirect `https://sentinel.k8s.ad.aurowise.com/oauth2/callback`, PKCE S256, and group mapper on claim `groups`.
5. Set gateway `SENTINEL_OIDC_ISSUER` to the Keycloak realm URL. Leave live proxy flags false until activation approval.

If Entra ID or AD FS already publishes OIDC, skip Keycloak and register the Sentinel client on that issuer instead.

## Deployment procedure

Do not apply this procedure until home lab activation is approved.

1. Keep `SERVICE_MODE="demo"` and `LIVE_API_ENABLED=false`.
2. Discover the existing OIDC issuer. Prefer Entra ID or AD FS over a new Keycloak install.
3. Register the Sentinel client, groups and logout URL on that issuer.
4. Create Secret `sentinel-auth-gateway-secrets` out of band with client secret, session secret and `SENTINEL_API_TOKEN`.
5. Set ConfigMap issuer URL and role mapping. Keep both proxy flags false.
6. Build and pin the gateway image. Apply gateway Deployment, Service and NetworkPolicy.
7. Apply frontend NetworkPolicy and Traefik HTTPS redirect after confirming the Traefik namespace and CRD version.
8. Mount `k8s/nginx-auth.prepared.conf` only after the gateway session endpoint works.
9. Validate login, session, negative tests and logout while live proxy flags remain false.
10. Enable `SENTINEL_TELEMETRY_PROXY_ENABLED` and later `SENTINEL_LIVE_PROXY_ENABLED` only in a separate approved activation.
11. Change frontend `SERVICE_MODE` and `LIVE_API_ENABLED` only after that activation.

Active `k8s/deployment.yaml` is unchanged in this phase, so a source-only review does not switch the running fail-closed routes.

## Home lab validation plan

Run only after activation approval:

1. Confirm HTTP redirects to HTTPS.
2. Confirm anonymous `/api/sentinel/session`, `/api/v1/incidents` and `/api/telemetry/live` return `401`.
3. Confirm spoofed identity headers still return `401`.
4. Log in as Viewer, Operator and Administrator and check `/api/sentinel/session` roles.
5. Confirm Viewer `POST` investigate returns `403`.
6. Confirm a user with no mapped group is denied.
7. Confirm logout returns later API calls to `401`.
8. Confirm FastAPI is unreachable through Ingress.
9. Keep live proxy flags false until the separate live-activation approval.

## Negative tests automated in this phase

- Unauthenticated session and direct API access
- Header spoofing
- Login, session payload and role
- Unmapped role denial
- Viewer and Operator method denials
- CSRF required on POST
- Session expiry
- Logout
- Invalid state, expired token and nonce mismatch
- Internal `auth_request` checks
- Prepared manifests remain unapplied

## Rollback

1. Leave or restore `SERVICE_MODE="demo"` and `LIVE_API_ENABLED=false`.
2. Restore the current fail-closed nginx ConfigMap `sentinel-frontend-nginx-live-v1`.
3. Remove the prepared gateway, auth NetworkPolicies and Traefik redirect if they were applied later.
4. Keep the IdP client disabled. Do not modify AD as part of rollback.
5. Confirm `/api/v1/*` again returns `503 live_api_disabled` on the active frontend.

## Validation

Recorded after the Phase 2B implementation run on 23 December 2026. Default flags remained `SERVICE_MODE="demo"`, `LIVE_API_ENABLED=false`, `SENTINEL_LIVE_PROXY_ENABLED=false` and `SENTINEL_TELEMETRY_PROXY_ENABLED=false`. No cluster commands, credential injection, Keycloak install or Active Directory changes were performed.

| Suite | Result |
| --- | --- |
| `npm run build` | Passed |
| `npm run test` | 20 files, 65 tests passed |
| `npm run test:e2e` | 10 passed, 1 skipped (`live-prometheus`) |
| `python -m unittest discover -s tests -q` from `backend/` | 168 tests, OK, 2 skipped |
| Gateway unittest from `gateway/` | 12 tests, OK |

Gateway tests used a local mock OIDC provider. They were run with the existing backend virtual environment after installing the gateway requirements.

## Stop

Do not install Keycloak, modify Active Directory, deploy infrastructure, inject production credentials or activate live access until this implementation is approved.
