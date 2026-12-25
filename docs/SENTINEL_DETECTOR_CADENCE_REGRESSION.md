# Sentinel detector cadence regression

**Date:** 25 December 2026  
**Status:** Permanent correction prepared as backend `0.2.8`. Not deployed.  
**Failed release:** backend `0.2.7`  
**Approved rollback checkpoint:** `5043fc0`  
**Lab remains:** backend `0.2.6`, frontend `1.8.2`, gateway `0.1.4`  
**Grok:** disabled  
**Second fault-lab evaluation:** not started

## Root cause

The failed `0.2.7` deploy opened hundreds of false `telemetry_gap` incidents because condition, telemetry and trend scans shared one collector cache while using incompatible freshness rules.

Production scheduling is:

1. Process start, empty cache.
2. First trend tick runs a **full** scan. Every category is queried at `resolution=300`.
3. Lightweight **condition** scans then run every 60s.
4. Lightweight **telemetry** scans run every 180s.
5. Later trend scans refresh historical categories at 300s.
6. Restart cold-starts the cache and repeats the same sequence.

`0.2.7` set the lightweight query step to `min(resolution, condition_scan_interval)` = 60s for every lightweight category, including identity. After the first full scan the cache still held 300s samples. Gap detection then used the current 60s step:

- a sample was stale if it was older than 120s
- a hole existed if adjacent recent samples were more than 120s apart
- a cached series missing from the current query was also a gap

A healthy 300s history therefore looked like missing 60s telemetry. Compaction then snapped retained points to the current step, which hid the original cadence. Condition metrics such as `pod_not_ready` and `pod_succeeded` also treated normal series absence as a gap, so healthy pods opened one incident each.

Condition and trend scans do not share category caches except `identity`. The incompatibility was mixed cadence inside a category after full scan → lightweight scan, plus freshness evaluated against the latest query step rather than the cadence that produced the stored samples.

Genuine outages must still open gaps: identity, targets, CPU and other required series that go stale or disappear, collection failures, and true holes at the cadence that produced those samples.

## Permanent correction

Gap detection now tracks the effective query step of each category and the cadence epochs in that cache.

| Scan | Categories | Query step |
| --- | --- | --- |
| Full | all | 300s |
| Condition | Kubernetes condition metrics | 60s |
| Condition / telemetry | `identity` | 300s, to keep the 24h identity cache on the baseline grid |
| Telemetry | `targets`, `pg_up` | 180s |
| Trend | historical and trend metrics | 300s recent / 1800s older than 24h |

Rules:

- Hole checks use the cadence that produced each adjacent pair. A 300s pair is not a 60s hole.
- After a cadence change, freshness uses the coarser prior step until a sample from the new cadence arrives.
- Historical coarse samples are retained as valid history. They are not rewritten into missing high-resolution samples.
- Optional condition metrics do not open telemetry-gap incidents when the series is absent, which is the healthy state.
- Required series still open gaps when samples are missing, stale or holed at their own cadence.
- Condition scans remain on a 60s schedule so Kubernetes condition detection stays faster than the 300s trend scan.
- Telemetry-gap detection stays enabled. Thresholds were not raised to hide the regression.

Scanner warm-up is the freshness rule above. The first lightweight scan after startup or restart does not require a 60s-old identity or condition sample while the cache still only has the full-scan grid.

## Local reproduction

`backend/tests/test_cadence_regression.py` runs the production sequence against a mixed-resolution cache:

1. Backend engine startup
2. Full scan at 300s, including a seven-day CPU/memory baseline
3. First lightweight condition scan at 60s
4. Repeated condition scans, then telemetry and trend scans
5. A later full scan
6. Restart with existing incident history
7. A genuine telemetry outage and recovery scans

Healthy representative workloads produced no false telemetry-gap incidents. The mixed cache contained both 300s and 60s `pod_not_ready` samples. Cache-budget rejection and `/ready` behaviour stayed enforced. Cadence unit tests cover coarse-history holes, warm-up, optional condition absence and genuine stale identity.

Validation on this correction:

- full backend suite: 315 tests, 4 skipped
- extended cache-compaction: 8 tests, including the 14-day and 79-hour simulations
- peak compacted cache remained 105,591 samples per historical category and 211,182 total

## Shadow validation

Default configuration:

- `SENTINEL_DETECTOR_SHADOW_ENABLED=false`
- `SENTINEL_INCIDENT_PERSISTENCE_ENABLED=true`

When shadow mode is enabled, the engine still collects and detects. It records bounded diagnostics and does not persist incidents, change lifecycle state, call models, notify or remediate. Shadow mode also forces persistence off.

`GET /api/v1/detectors/shadow` returns:

- proposed incident count and categories
- affected resources, capped at 50
- proposed resolutions and retirements
- candidate versus existing open-incident comparison
- bounded diagnostics, capped at 50

The gateway allowlist does not currently expose this path. Live review uses a direct authenticated backend read.

## Controlled live shadow-validation plan

Do not deploy until this correction is reviewed. After a later authorised deploy:

1. Activate backend `0.2.8` with shadow enabled and incident persistence disabled.
2. Keep historical reconciliation, Grok and remediation disabled.
3. Confirm `/health`, `/ready`, CNPG and existing open incidents are unchanged.
4. Watch at least one full scan, several 60s condition scans, telemetry scans, a later trend scan and a restart.
5. Read `/api/v1/detectors/shadow` after each phase. Proposed `telemetry_gap` counts on healthy workloads must stay at genuine outages only.
6. Compare candidate output with the current open population. Do not persist.
7. Stop and roll back to `0.2.6` if any false gap storm appears.
8. Enable incident persistence only after a separate approval. The 330 leftover incidents stay untouched until that later approval.

No new detector-generated incident storm is acceptable.

## Release package

Prepared, not applied:

- backend version `0.2.8`
- `backend/deploy/v0.2.8/` manifests, shadow-first ConfigMap keys and `0.2.6` rollback image
- immutable digest to be recorded after an approved build

Do not reuse the failed `0.2.7` tag.

## Leftover incidents

The separately reviewable preview is [SENTINEL_330_RECONCILIATION_PREVIEW.md](SENTINEL_330_RECONCILIATION_PREVIEW.md). No incident was deleted or reconciled.
