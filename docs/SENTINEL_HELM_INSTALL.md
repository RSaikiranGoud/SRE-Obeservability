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

The first backend activation keeps `detectorShadowEnabled=true` and `incidentPersistenceEnabled=false`. Gateway probes use `/healthz`. Frontend and gateway live-proxy flags stay false until the customer OIDC issuer, client and public origin are configured.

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
