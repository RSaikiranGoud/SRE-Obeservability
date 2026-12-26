# Sentinel upgrade and rollback

## Before upgrade

1. Back up the Sentinel PostgreSQL database.
2. Record the current image tags and digests.
3. Render the new chart and review Secret references, feature flags and resource limits.
4. Keep detector persistence, Grok, remediation and historical reconciliation in their currently approved states.

## Upgrade

```sh
helm upgrade sentinel charts/sentinel -n sentinel -f customer-values.yaml
```

The migration hook runs `Store.open()`. Schema bootstrap is idempotent `CREATE TABLE IF NOT EXISTS`. Confirm `/health` and `/ready`.

Lab images currently in service:

| Component | Image |
| --- | --- |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.10@sha256:587e6593e6d57974f088ef72a84d5456bb423f4c9e61260a2185931323b69990` |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.5@sha256:efe7478c2a55155dfc845c3059cfa9b628860138142bbccfc7d39c70f55279fa` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.5@sha256:23f4e80ea7e003f6bdaf1e8ef8d21215b964d6e7c1d21ac3916dd9e12f0b3409` |

## Rollback

```sh
helm rollback sentinel <previous-revision> -n sentinel
```

For the current lab manifests, restore digest-pinned frontend `1.8.4@sha256:3253cf6593e26097a0b5f0d35579cb472e65f66c78842e415651441c42719454` if the `1.8.5` console fails. If the consolidated backend fails, restore shadow-validated `0.2.8` / `1.8.2` / `0.1.4`, or the previous known-good `0.2.6` / `1.8.2` / `0.1.4` set. To disable persistence without an image rollback, set `SENTINEL_DETECTOR_SHADOW_ENABLED=true` and `SENTINEL_INCIDENT_PERSISTENCE_ENABLED=false`. Rollback restores the previous revision. It does not rewrite incident history or delete the external database.

## Failed detector candidate

Backend `0.2.7@sha256:7fe4a46969aadc5b9d9e6fbf1ca279bf96c4f90cbb49f3f6c889928ac5028148` and `0.2.9@sha256:cda098d5f18fe2c6d95696ae0d51c310fd42caae25df176517e2650c3e550460` are failed candidates and are not rollback targets. Detector `0.2.8@sha256:392e0009432e2f343b52b39f01412904f54081b21ebcbfba8f5f9afa19aa8f24` was shadow-validated and remains a backend rollback target.
