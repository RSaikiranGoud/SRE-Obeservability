# Integration Phase 2D Stage 3 — Sentinel authentication gateway and frontend

**Date:** 24 December 2026  
**Status:** The Sentinel authentication gateway and frontend `1.4.0` are deployed and SSO validation passed. Temporary test users were removed. Live API flags remain disabled. AI investigation Phase 3 was not started.  
**Kubernetes context:** `kubernetes-admin@kubernetes`  
**Gateway deployed:** yes  
**Active Directory modified:** temporary validation users only; they were removed  
**Live API flags:** remain disabled  
**Grafana, Harbor, Argo CD and LiteLLM authentication:** unchanged

## Images

Both images were built on `linux-jumpbox01` (`192.168.0.12`) with Docker 29.9.3 for `linux/amd64`. Publication used a temporary project-scoped Harbor robot, `robot$sentinel+stage3-release-push`, which was revoked after each push. Runtime pulls use the existing `sentinel-ai-sre/sentinel-registry` secret. Pull robots `robot$sentinel+sentinel-pull` and `robot$sentinel+keycloak-pull` remain.

| Image | Digest |
| --- | --- |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.4.0` | `sha256:ef74014f0398ac061a074f612b11e36bb7cdba3e2da0e151c7a22634eba32b63` |
| `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.1` | `sha256:5b2e626787ae8dc2df8cdf5bb6671bf8b96daaade0da0c07baee91bb44f322ed` |

`0.1.1` adds the Keycloak client ID to logout so Keycloak can complete sign-out and return to Sentinel. The earlier `0.1.0` digest `sha256:74443457a1cf19f088bef647e4d94776ccc76706b5e70e7a6ebabe3f8afbf81f` was published and then replaced.

A temporary pull-check pod confirmed both digests with `sentinel-registry` and was deleted.

## Deployment

| Item | Value |
| --- | --- |
| Frontend | `sentinel-frontend` 2/2 Ready, image `1.4.0` above, nginx ConfigMap `sentinel-frontend-nginx-auth` |
| Gateway | `sentinel-auth-gateway` 2/2 Ready, ClusterIP `:8081`, not published on Ingress |
| Issuer | `https://keycloak.k8s.ad.aurowise.com/realms/aurowise` |
| Client | confidential `sentinel`, PKCE S256, redirect `https://sentinel.k8s.ad.aurowise.com/oauth2/callback` |
| Groups claim | `groups` |
| Role mapping | `sentinel-viewers` Viewer, `sentinel-operators` Operator, `sentinel-administrators` Administrator |
| Trust | ConfigMap `sentinel-lab-ca`, public `AUROWISE-LAB-ROOT-CA` |
| Secrets | `sentinel-auth-gateway-secrets`: OIDC client secret, generated session key, backend API token. Values are not in Git. |
| Proxy flags | `SENTINEL_LIVE_PROXY_ENABLED=false`, `SENTINEL_TELEMETRY_PROXY_ENABLED=false` |
| HTTPS | Middleware `sentinel-https-redirect`; HTTP returns 308 to HTTPS |
| Backend | remains `0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d`, `/health` and `/ready` 200 |
| Keycloak | StatefulSet `identity/keycloak` 2/2 Ready |
| Shared Traefik Service | unchanged |

Gateway egress to Keycloak uses the public HTTPS name. That name resolves to `192.168.0.64`, and Traefik terminates TLS on container port `8443`. NetworkPolicy `sentinel-auth-gateway-isolation` allows that Traefik port. Frontend ingress is limited to Traefik. Backend NetworkPolicy now also admits the gateway on port `8000`; the gateway does not call it while the live proxy flag is false.

`rkiran` and `gsupre` are enabled Keycloak users and members of `sentinel-administrators`.

## Validation

| Check | Result |
| --- | --- |
| Login page | `https://sentinel.k8s.ad.aurowise.com/login` returns the sign-in page |
| Deep link | `/incidents` without a session redirects to `/login?next=%2Fincidents` and returns to `/incidents` after sign-in |
| Email sign-in | Starts Keycloak with `login_hint`. The directory accounts have no `mail` attribute, so Keycloak accepts the `sAMAccountName` |
| SSO | Viewer, Operator and Administrator sign-in completed through Keycloak |
| Profile | Signed-in menu shows the role and `Authenticated` |
| Unmapped user | Keycloak login succeeds and Sentinel returns `/login?error=unauthorised` |
| Disabled user | Keycloak denies the account |
| Wrong password | Keycloak returns `Invalid username or password` |
| Logout | Sentinel session cookie is cleared. Keycloak asks for logout confirmation, then returns to the Sentinel login page. The old session returns 401 |
| Header spoofing | `Authorization` and forwarded-user headers do not grant access |
| CSRF | Administrator `POST /api/v1/analysis/run` without the CSRF token returns 403. With the token it returns 503 `live_api_disabled` |
| Roles | Viewer and Operator are denied Administrator analysis. Viewer is denied Operator investigation. Operator investigation returns 503 `live_api_disabled` |
| Unknown API | `/api/v1/query` returns 404 |
| Backend bypass | Backend remains ClusterIP-only. Gateway is not on Ingress |

Temporary users `stg3-viewer`, `stg3-operator`, `stg3-admin`, `stg3-unmap` and `stg3-disabled` were deleted from Active Directory and are absent from Keycloak after a full LDAP sync. `rkiran` and `gsupre` remain.

## Rollback

1. Point `sentinel-frontend` back to `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.3.0@sha256:c773e0403f4dae3375f69cccf18b0049d7f660fd2a6720cdef34e41adecf1773` and ConfigMap `sentinel-frontend-nginx-live-v1`.
2. Remove the HTTPS redirect annotation from Ingress `sentinel-frontend` and delete Middleware `sentinel-https-redirect`.
3. Delete Deployment and Service `sentinel-auth-gateway`, ConfigMaps `sentinel-auth-gateway-config` and `sentinel-lab-ca`, and Secret `sentinel-auth-gateway-secrets`.
4. Delete NetworkPolicies `sentinel-auth-gateway-isolation` and `sentinel-frontend-isolation`.
5. Restore NetworkPolicy `sentinel-isolation` so backend ingress admits only pods labelled `sentinel-client=true`.
6. Do not change Keycloak, Active Directory groups, the shared Traefik Service, or backend image `0.2.2`.

## Stop

Stage 3 SSO validation is complete. Stage 4 later enabled read-only live incident and anomaly retrieval. AI investigation Phase 3 remains disabled.
