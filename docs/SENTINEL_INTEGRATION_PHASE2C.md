# Integration Phase 2C — Home lab discovery, login experience and deployment readiness

**Date:** 24 December 2026  
**Status:** approved; Phase 2D deployment proceeds in gated stages  
**Phase 2B checkpoint:** `86094d0`  
**Kubernetes context:** `kubernetes-admin@kubernetes`  
**Kubeconfig used:** `C:\Users\rkiran\Sentinel\.kube\config`  
**Default `SERVICE_MODE`:** `demo`  
**Default `LIVE_API_ENABLED`:** `false`  
**Manifests applied:** no  
**Keycloak installed:** no  
**Active Directory modified:** no  
**Databases changed:** no  
**Live mode enabled:** no

Read-only discovery was authorised against the confirmed home lab context only. Secret values were not retrieved or printed. Login and SSO were implemented and tested locally against the mock OIDC provider.

## 1. Actual home lab infrastructure inventory

### Cluster

| Item | Observed value |
| --- | --- |
| Context | `kubernetes-admin@kubernetes` |
| Nodes | `k8s-master01`–`03`, `k8s-worker01`–`03`, all Ready, kubelet `v1.35.7` |
| CNI | Calico / Tigera |
| Ingress | Traefik `v3.7.11` DaemonSet on control-plane nodes, namespace `traefik` |
| Traefik Service | LoadBalancer `192.168.0.64`, ports 80, 443 and 5432 |
| Traefik CRDs | `traefik.io` including `IngressRoute` and `Middleware` |
| Wildcard DNS | `*.k8s.ad.aurowise.com` resolves to `192.168.0.64`. Unused names such as `keycloak.k8s.ad.aurowise.com` return HTTPS 404 |

Namespaces present: `adcs-issuer`, `adcs-test`, `ai-platform`, `argocd`, `calico-system`, `cert-manager`, `clickhouse`, `cnpg-system`, `default`, `fathom-ai`, `harbor`, `kafka`, `kube-node-lease`, `kube-public`, `kube-system`, `logging`, `longhorn-system`, `metallb-system`, `minio`, `monitoring`, `opensearch`, `postgresql`, `redis`, `sentinel-ai-sre`, `tigera-operator`, `traefik`, `uptime-kuma`, `vault`, `velero`.

### Identity and authentication services

No reusable OIDC provider is running in the cluster. Workload, Service and Ingress names were searched for Keycloak, Dex, Authentik, OAuth, OIDC, Okta, AD FS, Authelia, Zitadel and similar login services. None matched.

| Candidate | Result |
| --- | --- |
| Keycloak / Dex / Authentik / Okta / AD FS workloads | Absent |
| `adfs.ad.aurowise.com`, `sts.ad.aurowise.com` | Unresolved |
| Vault | Running as a secrets service, not a Sentinel login provider |
| Grafana | Own UI login; HTTPS 302. Not an OIDC issuer for Sentinel |
| Argo CD | Own UI; not an OIDC issuer for Sentinel |
| Microsoft Entra ID | No cluster registration or issuer URL found |

LDAP/LDAPS reachability to `ad.aurowise.com` was not probed. That check needs a directory bind account and remains a deployment prerequisite.

### Traefik, TLS and AD CS

| Item | Observed value |
| --- | --- |
| Sentinel host | `sentinel.k8s.ad.aurowise.com` |
| Sentinel Ingress | class `traefik`, TLS secret `sentinel-frontend-tls` |
| HTTPS redirect on Sentinel | Absent. HTTP and HTTPS both return 200 |
| Certificate | Ready, issuer `aurowise-adcs`, DNS `sentinel.k8s.ad.aurowise.com` |
| ClusterAdcsIssuer | `aurowise-adcs` |
| AD CS URL | `https://dc01.ad.aurowise.com/certsrv` |
| AD CS template | `KubernetesIngress` |
| AD CS credentials | Secret name `adcs-issuer-credentials` only |
| cert-manager | `v1.21.1` |
| AD CS issuer controller | `djkormo/adcs-issuer:2.2.1` |

Other published hosts use the same AD CS issuer, including Harbor, Grafana, Argo CD, Vault, OpenSearch Dashboards, MinIO, Longhorn, Kafka UI, ClickHouse, RedisInsight and Uptime Kuma. Several of those hosts already attach a Traefik HTTPS redirect Middleware. Sentinel does not.

### CNPG PostgreSQL

| Item | Observed value |
| --- | --- |
| Cluster | `postgresql/postgresql-cluster` |
| Health | 3/3 instances ready, healthy |
| Primary | `postgresql-cluster-2` |
| Services | `postgresql-cluster-rw`, `-ro`, `-r` on 5432 |
| Database CRs | `litellm-db` only, database `litellm` |
| Managed roles | `litellm_user` only |

The Sentinel application database is not declared as a CNPG `Database` CR. This assessment did not open PostgreSQL or list existing databases.

### Sentinel frontend and backend

| Item | Observed value |
| --- | --- |
| Frontend Deployment | `sentinel-frontend` 2/2 Ready |
| Frontend image | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.3.0@sha256:c773e0403f4dae3375f69cccf18b0049d7f660fd2a6720cdef34e41adecf1773` |
| Frontend Service | ClusterIP port 80 → container 8080 |
| Frontend endpoints | `10.244.39.218:8080`, `10.244.79.70:8080` |
| Frontend labels | `app.kubernetes.io/name=sentinel-frontend` |
| Frontend NetworkPolicy | None |
| nginx ConfigMap in use | `sentinel-frontend-nginx-live-v1` |
| Backend Deployment | `sentinel` desired 1, ready 0 |
| Backend image | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.1@sha256:79e945865c52c19d2be07ba09e95b73bbf3662021329fb211fbb7c3a2af3689c` |
| Backend pod | `sentinel-6689c95989-w7gkc` Running, not Ready, 1 restart |
| Backend readiness | `/ready` returns 503 |
| Backend Service | ClusterIP 8000, endpoints empty |
| Backend labels | `app=sentinel` |
| Secret names | `sentinel-frontend-tls`, `sentinel-registry`, `sentinel-secrets` |

Current backend NetworkPolicies:

- `sentinel-isolation`: ingress only from pods labelled `sentinel-client: "true"` on port 8000. Frontend pods do not carry that label.
- `sentinel-network-inventory`: extra node-exporter egress on 9100.

### Prometheus, registry and deployment mechanism

| Item | Observed value |
| --- | --- |
| Prometheus | `prometheus-monitoring-kube-prometheus-prometheus-0` 2/2 Running |
| Prometheus Service | `monitoring-kube-prometheus-prometheus.monitoring.svc:9090` |
| Live telemetry | `GET https://sentinel.k8s.ad.aurowise.com/api/telemetry/live?...` returned 200 |
| Current live API | `/api/v1/incidents` and `/api/sentinel/session` returned 404 on the running frontend |
| Source manifest | `k8s/deployment.yaml` fail-closes those routes with `503 live_api_disabled` |
| Registry | Harbor `v2.15.2` at `harbor.k8s.ad.aurowise.com` |
| Pull secret | `sentinel-registry` |
| GitOps | Argo CD apps from `https://github.com/aurowise/kubernetes-gitops.git` |
| Sentinel in Argo CD | No. Frontend and backend are not Argo applications |

The running frontend nginx still proxies the six allowlisted Prometheus queries directly. Live backend routes on the cluster currently 404. Source in this repository is ahead of the deployed ConfigMap.

## 2. Recommended identity provider configuration

No reusable OIDC provider exists, so Keycloak is the recommended lab issuer. The Sentinel gateway remains provider-independent and can later use Microsoft Entra ID, AD FS or Okta by changing issuer, client and claim mapping.

### Proposed Keycloak layout

- Dedicated namespace `identity`
- Keycloak Deployment and ClusterIP Service, not a public admin console without review
- Database `keycloak` on existing `postgresql-cluster`, with role `keycloak_user` and a dedicated credentials Secret
- Do not reuse the Sentinel or LiteLLM databases
- Traefik host `keycloak.k8s.ad.aurowise.com`
- TLS Certificate from ClusterAdcsIssuer `aurowise-adcs`, secret `keycloak-tls`
- HTTPS redirect Middleware, matching Grafana and Argo CD
- Realm `sentinel`
- Confidential client `sentinel-console`
- Redirect URI `https://sentinel.k8s.ad.aurowise.com/oauth2/callback`
- Post-logout redirect `https://sentinel.k8s.ad.aurowise.com/`
- PKCE S256 required
- Groups claim `groups`

### LDAP federation

- Provider: Active Directory `ad.aurowise.com`
- Prefer LDAPS
- Read-only bind account created by directory owners
- Username and group mapping owned by directory administrators
- Do not modify AD in this phase

### Role mapping

| Directory / Keycloak group | Sentinel role |
| --- | --- |
| `sentinel-viewers` | Viewer |
| `sentinel-operators` | Operator |
| `sentinel-administrators` | Administrator |
| Any other authenticated user | Denied |

Gateway environment after approval:

```text
SENTINEL_OIDC_ISSUER=https://keycloak.k8s.ad.aurowise.com/realms/sentinel
SENTINEL_OIDC_PROVIDER_NAME=Aurowise Keycloak
SENTINEL_OIDC_CLIENT_ID=sentinel-console
SENTINEL_OIDC_REDIRECT_URL=https://sentinel.k8s.ad.aurowise.com/oauth2/callback
SENTINEL_OIDC_SCOPES=openid profile email groups
SENTINEL_OIDC_GROUPS_CLAIM=groups
SENTINEL_ROLE_MAPPING={"sentinel-viewers":"Viewer","sentinel-operators":"Operator","sentinel-administrators":"Administrator"}
SENTINEL_PUBLIC_ORIGIN=https://sentinel.k8s.ad.aurowise.com
SENTINEL_COOKIE_SECURE=true
SENTINEL_LIVE_PROXY_ENABLED=false
SENTINEL_TELEMETRY_PROXY_ENABLED=false
```

If directory owners later publish AD FS or Entra ID OIDC, skip Keycloak and register `sentinel-console` on that issuer instead.

## 3. Required deployment changes

These changes are prepared or documented only. None were applied.

1. Create namespace `identity` and deploy Keycloak only after approval.
2. Create CNPG role `keycloak_user` and database `keycloak` on `postgresql-cluster`. Do not alter existing databases.
3. Issue `keycloak.k8s.ad.aurowise.com` from `aurowise-adcs`.
4. Publish Keycloak through Traefik with HTTPS redirect.
5. Create AD groups and LDAP federation after directory-owner approval.
6. Build and pin `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway`.
7. Create Secret `sentinel-auth-gateway-secrets` out of band.
8. Apply prepared gateway Deployment, Service and ConfigMap from `k8s/auth-gateway.prepared.yaml`.
9. Apply `k8s/networkpolicy-auth.prepared.yaml` after confirming Traefik namespace labels. Gateway egress now includes Keycloak in `identity` and Traefik `192.168.0.64:443`.
10. Apply `k8s/networkpolicy-backend-auth.prepared.yaml` so the backend admits the gateway. The current policy would block gateway-to-backend traffic.
11. Apply `k8s/traefik-https-redirect.prepared.yaml` so session cookies are issued only on HTTPS.
12. Mount `k8s/nginx-auth.prepared.conf`, including `/api/sentinel/auth-config`, `/oauth2/` and authenticated telemetry.
13. Rebuild and pin a frontend image that contains `/login` and the profile menu.
14. Repair backend readiness before any later live API activation. SSO login does not require the backend to be Ready; live incident reads do.
15. Keep `SERVICE_MODE="demo"`, `LIVE_API_ENABLED=false` and both gateway proxy flags false until a separate activation approval.

Current blockers for a later live activation:

- Backend pod is not Ready and Service `sentinel` has no endpoints.
- Running nginx returns 404 for `/api/v1/*`, while source fail-closes with 503.
- Frontend has no NetworkPolicy.
- Backend NetworkPolicy does not admit frontend or gateway pods.
- Sentinel HTTP is not redirected to HTTPS.

## 4. Exact deployment commands for review

Do not run these commands until deployment is approved.

```powershell
$env:KUBECONFIG = "C:\Users\rkiran\Sentinel\.kube\config"
kubectl config current-context
# Expect: kubernetes-admin@kubernetes

# Identity namespace, database and Keycloak remain approval-gated.
kubectl create namespace identity
# Create CNPG role keycloak_user and Database keycloak on postgresql-cluster.
# Create Secret keycloak-db-credentials out of band.
# Apply reviewed Keycloak, Certificate, Ingress and HTTPS redirect manifests.

# Gateway image
docker build -t harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.0 gateway
docker push harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.0
# Record the digest and pin it in k8s/auth-gateway.prepared.yaml before apply.

# Secrets created out of band; values are not stored in Git.
kubectl -n sentinel-ai-sre create secret generic sentinel-auth-gateway-secrets `
  --from-literal=SENTINEL_OIDC_CLIENT_SECRET= `
  --from-literal=SENTINEL_SESSION_SECRET= `
  --from-literal=SENTINEL_API_TOKEN=

kubectl apply -f k8s/auth-gateway.prepared.yaml
kubectl apply -f k8s/networkpolicy-auth.prepared.yaml
kubectl apply -f k8s/networkpolicy-backend-auth.prepared.yaml
kubectl apply -f k8s/traefik-https-redirect.prepared.yaml
kubectl -n sentinel-ai-sre create configmap sentinel-frontend-nginx-auth `
  --from-file=default.conf=k8s/nginx-auth.prepared.conf
# Switch the frontend volume to the auth nginx ConfigMap only after gateway /healthz and /api/sentinel/session succeed.
```

Leave proxy flags false. Do not set `SERVICE_MODE` to live in this deployment.

## 5. Resource requirements

| Workload | Replicas | CPU request / limit | Memory request / limit | Notes |
| --- | --- | --- | --- | --- |
| Sentinel auth gateway | 2 | 25m / 250m | 64Mi / 256Mi | Prepared values |
| Keycloak | 2 | 250m / 1000m | 512Mi / 1Gi | Proposed lab size |
| Keycloak database | existing CNPG | existing cluster | existing cluster | New database only |
| Frontend | 2 current | unchanged | unchanged | New image after approval |
| Backend | 1 current | unchanged | unchanged | Must become Ready before live API use |

Keycloak also needs a TLS Secret, LDAP bind Secret, admin Secret and database Secret, all created out of band.

## 6. Live end-to-end validation plan

Run only after deployment approval. Keep live proxy flags false during authentication validation.

1. Confirm `kubectl config current-context` is `kubernetes-admin@kubernetes`.
2. Confirm HTTP `sentinel.k8s.ad.aurowise.com` redirects to HTTPS.
3. Open `/login` and confirm the configured provider name is shown.
4. Confirm anonymous `/overview` redirects to `/login`.
5. Sign in as a Viewer, Operator and Administrator through Keycloak, including MFA if the realm requires it.
6. Confirm an existing Keycloak session returns to Sentinel without a second password prompt.
7. Confirm the originally requested path is restored after login.
8. Confirm `/api/sentinel/session` returns the mapped role and no token.
9. Confirm an unmapped user receives Access denied.
10. Confirm logout clears the Sentinel session and later API calls return 401.
11. Confirm idle or absolute session expiry returns the user to `/login`.
12. Confirm spoofed identity headers still fail.
13. Confirm Viewer POST investigate returns 403.
14. Confirm FastAPI is unreachable through Ingress.
15. Confirm `/api/v1/*` remains disabled until the separate live-activation approval.
16. After that later approval, confirm live incidents load only for an authorised session and never fall back to demo data.

Local validation already completed against the mock OIDC provider is listed in the Validation section.

## 7. Rollback procedure

1. Leave or restore `SERVICE_MODE="demo"` and `LIVE_API_ENABLED=false`.
2. Restore ConfigMap `sentinel-frontend-nginx-live-v1` on the frontend Deployment.
3. Remove the auth nginx ConfigMap, gateway Deployment, gateway Service and auth NetworkPolicies if they were applied.
4. Restore the original `sentinel-isolation` NetworkPolicy if the prepared backend policy was applied.
5. Remove the Sentinel HTTPS redirect Middleware if it was applied and HTTP access must return to the previous state.
6. Disable the Keycloak client `sentinel-console`. Do not modify AD as part of rollback.
7. Leave the Keycloak database in place unless the database owners approve removal.
8. Confirm the demonstration console is reachable and live backend routes remain closed.

## Authentication gateway security review

### Session expiration and revocation

Sessions are Fernet-encrypted cookies with idle timeout 1800 seconds and absolute timeout 28800 seconds. Load rejects expired idle or absolute sessions. Logout deletes `sentinel_session`, `sentinel_csrf` and `sentinel_login`, then redirects to the IdP end-session endpoint when discovery provides one. Cookie `max_age` now matches the absolute timeout. There is no server-side session store, so revocation is cookie deletion plus IdP logout. Stolen cookies remain valid until idle or absolute expiry.

### CSRF

POST routes require `X-CSRF-Token` matching the session and a matching `Origin` when Origin is present. The CSRF cookie is readable by the SPA and is not an access token. SameSite=Lax reduces cross-site POST risk. Login uses state and nonce.

### Role mapping

Only Viewer, Operator and Administrator are accepted. Unmapped users are denied and receive no session. The highest matching role wins. Frontend route protection is a convenience; the gateway enforces method and path permissions. Caller identity headers are stripped.

### Credential isolation

`SENTINEL_API_TOKEN`, client secret and session secret stay in gateway Secret configuration. The SPA stores theme and demo preferences only. Access tokens and passwords are not written to `localStorage`. `/api/sentinel/session` returns role, subject and display name, never a token. Auth config returns only `configured`, `providerName` and `loginPath`.

### Route allowlisting

Prepared nginx exposes `/oauth2/`, `/api/sentinel/auth-config`, `/api/sentinel/session`, the existing `/api/v1` allowlist and the six telemetry queries. Unknown `/api/` paths remain 404. Redirect restoration accepts only internal paths and rejects `//`, `://`, backslash, `/login` and `/oauth2`.

### Ingress bypass prevention

The gateway Service is ClusterIP and has no Ingress. Browsers reach it only through frontend nginx. Prepared gateway NetworkPolicy admits ingress only from frontend pods. FastAPI remains ClusterIP. Current gaps that deployment must close: frontend has no NetworkPolicy, backend admits only `sentinel-client: "true"`, Sentinel HTTP is not redirected to HTTPS, and the running frontend still proxies Prometheus without a user session.

## Login and SSO implementation

Local login work completed in this phase:

- Dedicated `/login` route outside the workspace shell
- Aurowise Sentinel branding, IBM Plex and existing colour tokens
- Dark and light themes
- Prominent `Sign in with SSO` action
- Configured identity provider name from `/api/sentinel/auth-config`
- Provider-independent redirect to the configured OIDC issuer
- Validated internal `next` restoration
- Unauthorised, expired, failed and unavailable states
- Profile menu with identity, role and logout
- Demo console remains available and labelled while the gateway is unconfigured
- No password form and no token storage in browser storage

When `/api/sentinel/auth-config` reports `configured: true`, application routes require a gateway session. Authorisation remains on the gateway.

## Validation

Recorded after the Phase 2C local run on 24 December 2026. Default flags remained `SERVICE_MODE="demo"` and `LIVE_API_ENABLED=false`. No manifests were applied.

| Suite | Result |
| --- | --- |
| `npm run build` | Passed |
| `npm run test` | 21 files, 68 tests passed |
| `npm run test:e2e` | 13 passed, 1 skipped (`live-prometheus`) |
| `python -m unittest discover -s tests -q` from `backend/` | 168 tests, OK, 2 skipped |
| Gateway unittest from `gateway/` | 12 tests, OK |

Playwright login tests used the local mock OIDC provider. Screenshots were captured at `test-results/login-dark.png` and `test-results/login-light.png`. Demo application tests ran before the login project so the demonstration console stayed available while the gateway was absent.

## Stop

Do not apply manifests, install Keycloak, modify Active Directory, change existing databases or enable live mode until deployment is approved.
