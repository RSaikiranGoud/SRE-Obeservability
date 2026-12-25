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

Lab rollback images currently in service:

| Component | Image |
| --- | --- |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.6@sha256:db30cc7e6b42ecfc2a712146d45861993e60a11c32e48b0e59df6c6d0f30b4fe` |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.2@sha256:8aab92e843b17886f2c10e8c508541322ab76a078ce4a9d55c926886587b958f` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.4@sha256:56b4795df4242444b4599e33a02f413d36e801818a7b46ab1dcc7db9bf13bfc5` |

## Rollback

```sh
helm rollback sentinel <previous-revision> -n sentinel
```

For the current lab manifests, restore the digest-pinned 0.2.6 / 1.8.2 / 0.1.4 images. Rollback restores the previous revision. It does not rewrite incident history or delete the external database.

## Failed detector candidate

Backend `0.2.7@sha256:7fe4a46969aadc5b9d9e6fbf1ca279bf96c4f90cbb49f3f6c889928ac5028148` is a failed candidate and is not a rollback target. Detector `0.2.8` remains unpublished.
