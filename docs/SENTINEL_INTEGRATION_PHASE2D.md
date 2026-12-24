# Sentinel Integration Phase 2D — Stage 1 backend readiness fix

Status: collector cache compaction fix approved. Controlled backend deployment to the Aurowise home lab is in progress. Keycloak deployment remains paused.

## Pre-deployment baseline

Recorded on 24 December 2026 before the image change. Cluster context `kubernetes-admin@kubernetes`. Secret values were not retrieved.

| Item | Observed value |
| --- | --- |
| Deployment | `sentinel-ai-sre/sentinel`, revision 5, Recreate, 1 replica |
| Rollback revision | 5, image `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.1@sha256:79e945865c52c19d2be07ba09e95b73bbf3662021329fb211fbb7c3a2af3689c` |
| Previous ReplicaSet | `sentinel-595c56fb44`, image `0.2.0@sha256:b6eacd60cd74c40cd78ba8dd6a268564815615a0a2a1cdd0e8ab75af62cee349` |
| Pod | `sentinel-6689c95989-w7gkc` Running, not Ready, 1 restart |
| Resources | requests 250m CPU / 512Mi; limits 1 CPU / 1536Mi |
| Current usage | 4m CPU, 400Mi memory |
| Readiness | `/health` 200, `/ready` 503 for 4d11h |
| Service | ClusterIP `10.105.162.71:8000`, endpoints empty |
| ConfigMap | `sentinel-config` unchanged; `SENTINEL_MAX_CACHE_SAMPLES=1000000`, scan interval 300s, baseline 7 days |
| Secrets | `sentinel-secrets` uid `c825b367-21c0-4899-b45d-0db8ab635d4e`; `sentinel-registry` uid `7ce33ece-3844-480d-9796-d8757d2779b4` |
| NetworkPolicy | `sentinel-isolation`, `sentinel-network-inventory` |
| CNPG | `postgresql-cluster` 3/3 healthy, primary `postgresql-cluster-2` |
| Frontend | `sentinel-frontend` 2/2 Ready, image unchanged |

## Root cause

The lab backend process started at `2026-12-19T18:55:34Z` and stayed ready until `2026-12-23T02:37:15Z`. `/ready` then returned `503 dependencies_or_scan_not_ready`.

Cold-start collection stored seven-day trend categories at mixed resolution: `baseline_resolution` (1800s) for samples older than 24 hours, and `resolution` (300s) for the latest 24 hours. Incremental scans then kept appending 300s points and never compacted the older region. After about 79 hours the CPU and memory caches crossed the default `max_samples=250000` cap, collection recorded `cache_budget_exceeded`, and readiness stayed failed.

Database ping, Prometheus reachability and scan execution were healthy. The failure was cache densification, not a dependency outage.

## Fix

`backend/sentinel/prometheus.py` now applies the same mixed-resolution retention policy to cold-start and incremental collection:

- Keep 300-second samples for the latest 24 hours.
- Compact samples older than 24 hours onto an epoch-aligned `baseline_resolution` grid.
- Evict samples outside the configured baseline window.
- Compact before enforcing per-category and total cache sample budgets.
- Align timestamps with half-up rounding, keep the nearest observation, and break ties toward the earlier timestamp.
- Recover an already densified cache on the next successful scan instead of remaining permanently degraded.

Configured sample budgets and readiness checks are unchanged. Database schemas, API contracts and frontend behaviour are unchanged.

## Before and after

Measured with 183 CPU series and 183 memory series, matching the lab collector cardinality.

| State | Samples per CPU or memory category | CPU + memory samples | Approximate cache bytes |
| --- | --- | --- | --- |
| Before: densified 7-day 300s cache | 369,111 | 738,222 | 25.3 MB per category |
| After: mixed-resolution cache | 105,591 | 211,182 | 5.9 MB per category |
| Uncompacted 80-hour cache | 251,808 | above 250,000 | would fail `max_samples` |

105,591 samples is 577 samples per series: 288 historical samples at 1800s plus 289 recent samples at 300s. That matches the documented seven-day baseline shape.

A controlled-clock simulation of 4,033 scans across 14 days kept every category at 105,591 samples and the combined CPU/memory cache at 211,182 samples. Both stayed inside `max_samples=250000` and the default total cache budget.

## Tests

- `backend/tests/test_cache_compaction.py` covers retention boundaries, duplicate and sparse samples, idempotent compaction, incremental equivalence, the 80-hour failure window, 14-day scans, over-budget recovery, and mixed-resolution CPU spike detection.
- The 80-hour reproduction kept compacted CPU and memory caches at 105,591 samples each. The uncompacted equivalent is 251,808 samples and would exceed `max_samples=250000`.
- Recovery from an already densified cache reduced each category from 369,111 samples to 105,591 samples on the next successful scan.
- `test_repeatable_seven_day_pipeline` now honours the requested query step and asserts a mixed-resolution baseline of 500 to 700 samples, while still detecting `cpu_spike` and `memory_growth`.
- Existing detector and RCA scenario suites remain the accuracy check for representative findings.
- Full backend suite: `.\.venv\Scripts\python.exe -m unittest discover -s tests -q` ran 176 tests in 1228.894s and finished `OK (skipped=2)`.

The approved source is version `0.2.2`. The running backend remains on `0.2.1` until the new image is built, digest-pinned and rolled out.
