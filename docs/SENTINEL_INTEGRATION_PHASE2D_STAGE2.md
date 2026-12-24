# Integration Phase 2D Stage 2 — Keycloak deployment

**Date:** 24 December 2026  
**Status:** Keycloak 26.8.4 is deployed and validated. Stage 2E LDAPS federation is documented in `docs/SENTINEL_INTEGRATION_PHASE2D_STAGE2E.md`. The Sentinel gateway is not deployed. Live API flags remain disabled.  
**Stage 1 checkpoint:** `bd8b0e2`  
**Kubernetes context:** `kubernetes-admin@kubernetes`  
**Keycloak installed:** yes  
**Active Directory modified:** Stage 2E objects only; see `docs/SENTINEL_INTEGRATION_PHASE2D_STAGE2E.md`  
**Live API flags:** remain disabled  
**Grafana, Harbor, Argo CD and LiteLLM authentication:** unchanged

Keycloak is running as a shared Aurowise identity platform in namespace `identity`.

## Image

The official Keycloak image cannot start with `readOnlyRootFilesystem: true` because unoptimized `kc.sh start` writes `/opt/keycloak/lib/quarkus/transformed-bytecode.jar`. Stage 2 therefore uses an optimized image built with `kc.sh build`.

| Item | Value |
| --- | --- |
| Base image | `quay.io/keycloak/keycloak:26.8.4@sha256:d6fa62cdbf02f731d58ecc23d26dc90d3696a7bd839d6452189ad19b454bb165` |
| Build host | `linux-jumpbox01`, Docker 29.9.3, linux/amd64 |
| Build options | `KC_HEALTH_ENABLED=true`, `KC_METRICS_ENABLED=true`, `KC_DB=postgres` |
| Runtime command | `start --optimized --import-realm` |
| Harbor image | `harbor.k8s.ad.aurowise.com/sentinel/keycloak:26.8.4-optimized@sha256:6c280185eed5183763d7fbfbafc2920d59bf2551ea62f4fa493beb180439e78f` |
| Registry auth | project-scoped push robot `robot$sentinel+keycloak-release-push`; revoked after publication |
| Runtime pull secret | `identity/keycloak-registry` from pull-only robot `robot$sentinel+keycloak-pull` |
| Root filesystem | `readOnlyRootFilesystem: true` retained |

Build file: `identity/Containerfile`.

## Runtime

| Item | Observed value |
| --- | --- |
| Namespace | `identity`, Pod Security restricted |
| StatefulSet | `keycloak` 2/2 Ready |
| Pods | `keycloak-0` on `k8s-worker03`, `keycloak-1` on `k8s-worker01` after the restart test |
| Image | Harbor digest above |
| Resources | requests 500m CPU / 1700Mi; limits 2 CPU / 2000Mi |
| Observed usage | `keycloak-0` 29m / 650Mi; `keycloak-1` 14m / 470Mi after restart |
| Database | CNPG `keycloak`, owner `keycloak_user`, JDBC `sslmode=verify-full` |
| Cache | Infinispan `jdbc-ping`, JGroups mTLS, both members in view |
| User hostname | `https://keycloak.k8s.ad.aurowise.com` |
| Admin hostname | `https://keycloak-admin.k8s.ad.aurowise.com` |
| Certificates | `keycloak-tls` and `keycloak-admin-tls` Ready, issuer `aurowise-adcs` |
| Realm | `aurowise` imported |
| Client | confidential `sentinel` |

## Validation

| Check | Result |
| --- | --- |
| Replicas | 2/2 Ready after optimized image rollout |
| Read-only root | retained; optimized start succeeded |
| PostgreSQL TLS | `keycloak_user` sessions `ssl=t` from both pod IPs |
| Cache cluster | `keycloak-1` joined `keycloak-0`; management cluster health `UP` |
| HTTPS | user hostname serves realm endpoints with the lab CA |
| HTTP redirect | `http://keycloak.k8s.ad.aurowise.com/realms/aurowise` returns 308 to HTTPS |
| OIDC discovery | issuer `https://keycloak.k8s.ad.aurowise.com/realms/aurowise` |
| JWKS | 2 keys |
| Public path isolation | `/admin`, `/realms/master`, `/health` and `/metrics` return 404 on the user hostname |
| Management port | `/health/ready`, `/health/live` and `/metrics` return 200 on port 9000 through a local port-forward; not published on Ingress |
| Temporary test user | created, signed in through the public OIDC form, then deleted |
| Session restart | account session remained valid after `keycloak-1` was deleted and replaced |
| Existing databases | `appdb`, `aurowise`, `litellm`, `postgres`, `registry`, `sentinel` unchanged; `keycloak` added |
| Existing login roles | previous roles preserved; `keycloak_user` added |
| Existing apps | Sentinel `0.2.2`, frontend, Harbor, Grafana, Argo CD and LiteLLM remained Running |
| LDAP | configured in Stage 2E |
| Gateway | not deployed |
| Live APIs | `SERVICE_MODE="demo"`, `LIVE_API_ENABLED=false` |

The first realm import omitted the built-in `openid`, `profile` and `email` client scopes. Those scopes were created on the live realm and attached to client `sentinel`. `identity/realm-configmap.yaml` now includes them for any later re-import.

## Admin hostname restriction

The admin Ingress allowlist remains `192.168.0.12/32` and `192.168.0.32/32`. From both of those hosts, `https://keycloak-admin.k8s.ad.aurowise.com` currently returns 403. Traefik Service `traefik/traefik` uses `externalTrafficPolicy: Cluster`, so Traefik does not see the original client address. Shared Traefik was left unchanged. Admin API validation used a local `kubectl port-forward` to Service `keycloak`.

## Security notes

- Official base image pinned by digest; runtime image pinned by Harbor digest.
- Database TLS `verify-full` with the CNPG public CA only.
- Admin, database and registry secrets were not printed and are not stored in Git.
- Public hostname does not expose admin, master realm, health or metrics paths.
- Temporary edge TLS termination at Traefik remains in place because Traefik has no AD CS CA mount.
- Bootstrap admin username created at first start is the value from Secret `keycloak-admin`.

## Rollback

1. Delete Ingress, Middleware, Certificate, StatefulSet, Services, NetworkPolicy and pull Secret in `identity`.
2. Leave the `keycloak` database in place unless database owners approve removal. The Database reclaim policy is `retain`.
3. Leave managed role `keycloak_user` in place unless database owners approve removal.
4. Do not modify Active Directory during rollback.
5. Do not change Grafana, Harbor, Argo CD, LiteLLM or Sentinel authentication.
6. Confirm `https://sentinel.k8s.ad.aurowise.com` still serves the demonstration console and live API flags remain disabled.

## Stop

Stage 2 Keycloak deployment and validation are complete. Stage 2E configured LDAPS federation. Do not deploy the Sentinel gateway, enable live APIs or change other applications' authentication until a later approval.
