# Integration Phase 2D Stage 2E — Active Directory LDAPS federation

**Date:** 24 December 2026  
**Status:** Keycloak realm `aurowise` is federated to Active Directory over LDAPS and validated. Temporary test users were removed. Stage 3 later deployed the Sentinel gateway; see `docs/SENTINEL_INTEGRATION_PHASE2D_STAGE3.md`. Live API flags remain disabled.  
**Stage 2 record:** `docs/SENTINEL_INTEGRATION_PHASE2D_STAGE2.md`  
**Kubernetes context:** `kubernetes-admin@kubernetes`  
**Active Directory modified:** yes, Stage 2E objects only  
**Gateway:** not deployed  
**Live API flags:** remain disabled  
**Grafana, Harbor, Argo CD and LiteLLM authentication:** unchanged

## Directory objects

Existing OU conventions were reused. No existing users, unrelated groups or domain-wide policies were changed.

| Object | Distinguished name | Purpose |
| --- | --- | --- |
| `svc-keycloak-ldap` | `CN=svc-keycloak-ldap,OU=Service Accounts,DC=ad,DC=aurowise,DC=com` | Read-only LDAPS bind account |
| `sentinel-viewers` | `CN=sentinel-viewers,OU=Lab Groups,DC=ad,DC=aurowise,DC=com` | Viewer access group |
| `sentinel-operators` | `CN=sentinel-operators,OU=Lab Groups,DC=ad,DC=aurowise,DC=com` | Operator access group |
| `sentinel-administrators` | `CN=sentinel-administrators,OU=Lab Groups,DC=ad,DC=aurowise,DC=com` | Administrator access group |

The bind account uses `userAccountControl=66048` (`NORMAL_ACCOUNT` + `DONT_EXPIRE_PASSWORD`) and is not a member of Domain Admins or other privileged groups. `userWorkstations=NO-INTERACTIVE` was not retained because it blocked LDAPS binds. Interactive use remains restricted by the dedicated service-account placement and the absence of privileged group membership.

Passwords were generated, stored in Secret `identity/keycloak-ldap` and a local ACL-restricted temporary file, and were not printed or committed. The temporary file was deleted after validation.

## Temporary validation users

These accounts were created in `OU=Lab Users,DC=ad,DC=aurowise,DC=com`, used for login checks, then deleted from Active Directory and Keycloak:

| Account | Membership | Result |
| --- | --- | --- |
| `stg2e-viewer` | `sentinel-viewers` | Login succeeded; groups claim `sentinel-viewers`; mapped role Viewer |
| `stg2e-operator` | `sentinel-operators` | Login succeeded; groups claim `sentinel-operators`; mapped role Operator |
| `stg2e-admin` | `sentinel-administrators` | Login succeeded; groups claim `sentinel-administrators`; mapped role Administrator |
| `stg2e-multi` | `sentinel-viewers`, `sentinel-operators` | Login succeeded; mapped role Operator |
| `stg2e-unmap` | none | Login succeeded with an empty groups claim; gateway role mapping would deny access |
| `stg2e-disabled` | `sentinel-viewers` | Login denied because the account is disabled |

An incorrect password for `stg2e-viewer` was rejected with `Invalid username or password`.

## Keycloak configuration

| Item | Value |
| --- | --- |
| Realm | `aurowise` |
| Provider | `aurowise-ad` |
| Connection | `ldaps://dc01.ad.aurowise.com:636` |
| Vendor / edit mode | Active Directory, `READ_ONLY` |
| Registration sync | `false` |
| Users DN | `DC=ad,DC=aurowise,DC=com` |
| Username attribute | `sAMAccountName` |
| Bind DN | `CN=svc-keycloak-ldap,OU=Service Accounts,DC=ad,DC=aurowise,DC=com` |
| Trust | `useTruststoreSpi=always` |
| Group mapper | `sentinel-groups`, `OU=Lab Groups,DC=ad,DC=aurowise,DC=com`, filter limited to the three Sentinel groups |
| Groups claim | `groups`, `full.path=false` |
| Session timeouts | idle `1800`, max `28800` |
| Changed sync | `300` seconds |

Prepared provider JSON without the bind password: `identity/ldap-federation.prepared.json`.

Trust ConfigMap `identity/keycloak-trust` now contains the CNPG CA as `ca.crt` and public `AUROWISE-LAB-ROOT-CA` as `ad-ca.crt`. NetworkPolicy `keycloak-isolation` allows LDAPS egress only to `192.168.0.10/32` TCP 636. Keycloak was restarted so both replicas loaded the updated truststore. After restart, `keycloak-0` and `keycloak-1` were Ready, `dc01.ad.aurowise.com` resolved to `192.168.0.10`, and TCP 636 from the pod succeeded.

LDAP authentication test returned 204. Full user sync imported 49 directory users. Group sync updated the three existing realm groups. Role precedence remains Administrator > Operator > Viewer in the undeployed gateway mapper.

## Unchanged surfaces

- Sentinel gateway is not deployed. `k8s/auth-gateway.prepared.yaml` remains `apply: false`.
- Frontend demonstration console remains available at `https://sentinel.k8s.ad.aurowise.com`.
- Live API flags remain at the default `SERVICE_MODE="demo"` and `LIVE_API_ENABLED=false`.
- Shared Traefik was not changed. Admin hostname `https://keycloak-admin.k8s.ad.aurowise.com` still returns 403 because Traefik uses `externalTrafficPolicy: Cluster`. Admin API work used a local port-forward.
- Public hostname still returns 404 for `/admin`.
- Sentinel backend remains `0.2.2`. Frontend remains 2/2 Ready.

## Rollback

1. Delete Keycloak user-federation provider `aurowise-ad` and mapper `sentinel-groups` from realm `aurowise`.
2. Remove Secret `identity/keycloak-ldap`.
3. Restore ConfigMap `identity/keycloak-trust` to the CNPG CA only, then restart StatefulSet `keycloak`.
4. Remove the LDAPS egress rule from NetworkPolicy `keycloak-isolation`.
5. Restore realm session max lifespan to the previous value `36000` if required.
6. Delete AD groups `sentinel-viewers`, `sentinel-operators` and `sentinel-administrators`, and account `svc-keycloak-ldap`, only if directory owners approve removal.
7. Do not deploy the gateway, enable live APIs or change other applications' authentication during rollback.

## Stop

Stage 2E Active Directory federation is complete. Do not deploy the Sentinel gateway, enable live APIs or change other applications' authentication until a later approval.
