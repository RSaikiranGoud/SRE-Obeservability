# Backend 0.2.8 prepared release

**Status:** image built on the authorised jumpbox. Not published or deployed. Publish remains blocked without a valid project-scoped Harbor robot.  
**Do not reuse:** backend `0.2.7`  
**Current lab rollback image:** `sentinel:0.2.6@sha256:db30cc7e6b42ecfc2a712146d45861993e60a11c32e48b0e59df6c6d0f30b4fe`

This package corrects the mixed-resolution telemetry-gap regression. The next authorised deploy must start with shadow validation and incident persistence disabled.

## Activation controls

| Setting | First 0.2.8 activation | Later persistence, separate approval |
| --- | --- | --- |
| `SENTINEL_DETECTOR_SHADOW_ENABLED` | `true` | `false` |
| `SENTINEL_INCIDENT_PERSISTENCE_ENABLED` | `false` | `true` |
| `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED` | `false` | `false` |
| `SENTINEL_LAB_GROK_ENABLED` | `false` | `false` |
| `SENTINEL_LLM_MAX_CALLS` | keep live value `1` | keep live value `1` |

Shadow mode evaluates candidate detector output and writes bounded diagnostics to `GET /api/v1/detectors/shadow`. It does not persist incidents, change lifecycle state, call models, notify or remediate.

## Immutable build

Build only after review approval. Do not deploy in the same step.

1. Build `backend/Dockerfile` on the authorised linux-jumpbox01 path.
2. Tag `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.8`.
3. Record the immutable digest.
4. Pin that digest in `backend/deploy/v0.2.8/deployment.yaml` before any later apply.

Do not retag or reuse `0.2.7`.

## ConfigMap

Do not apply `backend/deploy/configmap.yaml` wholesale. The live ConfigMap still uses `SENTINEL_LLM_MAX_CALLS=1`. Patch only the reviewed keys in `configmap-activation-shadow.yaml`.

## Rollback

If a later authorised 0.2.8 deploy fails validation:

1. Restore backend image `sentinel:0.2.6@sha256:db30cc7e6b42ecfc2a712146d45861993e60a11c32e48b0e59df6c6d0f30b4fe`.
2. Restore the pre-0.2.8 ConfigMap keys.
3. Leave frontend `1.8.2` and gateway `0.1.4` unchanged.
4. Do not reconcile incidents as part of rollback.

## Local build record

The authorised jumpbox built `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.8` from `6fa4db1`. The local image ID is `sha256:392e0009432e2f343b52b39f01412904f54081b21ebcbfba8f5f9afa19aa8f24`. The digest in `deployment.yaml` stays `PENDING_APPROVED_BUILD` until a registry push succeeds.

Shadow observation can use `scripts/shadow_observe_live.py` after a digest-pinned shadow deploy. Persistence, Grok, remediation and historical reconciliation stay disabled.

## Stop

Do not publish with Harbor administrator credentials. Do not deploy until the image is published and digest-pinned.
