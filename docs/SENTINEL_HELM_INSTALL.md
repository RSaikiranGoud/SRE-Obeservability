# Sentinel Helm installation

**Chart:** `charts/sentinel`  
**High availability:** this chart does not claim high availability. The backend remains one replica with Recreate until concurrency, leader election and persistence are validated.

## Install

1. Create the namespace and a Secret named `sentinel-secrets` with `SENTINEL_DATABASE_URL`, `SENTINEL_API_TOKEN`, and optional Prometheus, LiteLLM and OIDC secrets.
2. Point `values.yaml` at the customer registry, Prometheus or Thanos URL, OIDC issuer, ingress host and TLS secret. Keep `frontend.liveProxyEnabled` and `gateway.liveProxyEnabled` false until OIDC is configured.
3. Use an existing PostgreSQL database. The chart does not install a database.
4. Render and review, then install only after change approval:

```sh
helm template sentinel charts/sentinel -f customer-values.yaml
helm upgrade --install sentinel charts/sentinel -n sentinel --create-namespace -f customer-values.yaml
```

The first backend activation keeps `detectorShadowEnabled=true` and `incidentPersistenceEnabled=false`. Enable persistence only after shadow acceptance. Keep `historicalReconciliationEnabled=false` and `labGrokEnabled=false`. Gateway probes use `/healthz`. Frontend and gateway live-proxy flags stay false until the customer OIDC issuer, client and public origin are configured.

The authorised lab currently runs digest-pinned backend `0.2.13`, frontend `1.8.9` and gateway `0.1.5` with persistence enabled for new detections. That lab ConfigMap is not the chart default.

Value examples:

- `charts/sentinel/values-minimal.yaml` — frontend and backend only
- `charts/sentinel/values-standard.yaml` — gateway, Ingress TLS secret reference and NetworkPolicy
- `charts/sentinel/values-enterprise.yaml` — larger resource requests and OIDC placeholders

The chart installs without home-lab DNS, Harbor, a specific identity provider or a certificate issuer. Supply a TLS Secret name; cert-manager is optional.

Disposable validation covers fresh install, external PostgreSQL, migration hook, OIDC placeholders, Ingress TLS secret references, NetworkPolicy, resource requests, upgrade, rollback and uninstall. Uninstall must leave the external database in place.

## Unsupported high availability

This chart does not claim high availability. Backend replicas stay at 1 with Recreate. There is no leader election, multi-writer persistence or PodDisruptionBudget. Frontend and gateway replica counts are availability aids for stateless processes only.

## Upgrade

1. Run the chart migration hook. `Store.open()` creates or verifies Sentinel tables.
2. Upgrade the release with the new image tags or digests.
3. Confirm `/health` and `/ready`.
4. Keep historical reconciliation disabled unless separately approved.

## Rollback

```sh
helm rollback sentinel <previous-revision> -n sentinel
```

Rollback restores the previous chart revision. It does not delete incident history.

## Database

Schema bootstrap is idempotent `CREATE TABLE IF NOT EXISTS` in `backend/sentinel/storage.py`. There is no separate destructive migration. Back up the Sentinel database before upgrades.
