# Sentinel Integration Phase 2D — Stage 1 backend readiness fix

Status: backend `0.2.2` is deployed to the Aurowise home lab and validated. Rollback was not required. Stage 2 Keycloak deployment and validation are documented in `docs/SENTINEL_INTEGRATION_PHASE2D_STAGE2.md`. Stage 2E Active Directory LDAPS federation is documented in `docs/SENTINEL_INTEGRATION_PHASE2D_STAGE2E.md`. Stage 3 authentication gateway and frontend deployment are documented in `docs/SENTINEL_INTEGRATION_PHASE2D_STAGE3.md`. Stage 4 live incident and anomaly activation is documented in `docs/SENTINEL_INTEGRATION_PHASE2D_STAGE4.md`. The approved login and brand consolidation are documented in `docs/SENTINEL_INTEGRATION_PHASE2D_BRAND.md`. AI investigation Phase 3 remains disabled.

## Image build

The Windows workstation has no Docker. The image was built on `linux-jumpbox01` (`192.168.0.12`) from checkpoint `224c709`.

| Item | Value |
| --- | --- |
| Build host | `linux-jumpbox01`, Docker 29.9.3, linux/amd64 |
| Source | checkpoint `224c709`, backend version `0.2.2` |
| Registry auth | project-scoped robot `robot$sentinel+sentinel-release-push`, pull and push only; revoked after publication |
| AD CS trust | public `AUROWISE-LAB-ROOT-CA` installed on the build host |
| Image | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |
| Pull verification | digest matched; image OS/arch `linux/amd64` |
| Cluster at build time | `sentinel` remained revision 5 on `0.2.1@sha256:79e945865c52c19d2be07ba09e95b73bbf3662021329fb211fbb7c3a2af3689c` |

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

The approved source is version `0.2.2`. The running backend is now the digest-pinned `0.2.2` image described below.

## Controlled deployment

Recorded on 24 December 2026. Cluster context `kubernetes-admin@kubernetes`. Secret values were not retrieved.

### Pre-change checks

| Check | Result |
| --- | --- |
| Context | `kubernetes-admin@kubernetes` |
| Current revision | 5 |
| Current image | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.1@sha256:79e945865c52c19d2be07ba09e95b73bbf3662021329fb211fbb7c3a2af3689c` |
| Pull secret | `sentinel-registry` uid `7ce33ece-3844-480d-9796-d8757d2779b4`, resourceVersion `49285386` |
| Independent pull | Temporary pod `sentinel-pull-check` used only `sentinel-registry`, pulled `0.2.2`, printed version `0.2.2`, then was deleted |
| Build robot | `robot$sentinel+sentinel-release-push` remained revoked; runtime pull succeeded without it |

### Rollout

Only the Sentinel backend container image was updated:

`kubectl -n sentinel-ai-sre set image deployment/sentinel sentinel=harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d`

`backend/deploy/deployment.yaml` was synchronised to the same digest. Recreate completed in about 16 seconds.

| Item | After rollout |
| --- | --- |
| Deployment | `sentinel-ai-sre/sentinel`, revision 6, Recreate, 1 replica, Ready 1 |
| Image | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |
| Pod | `sentinel-5955bfd9-gq7dn` on `k8s-worker03`, Running, Ready, 0 restarts |
| ReplicaSet | `sentinel-5955bfd9` |
| Strategy, resources, probes | Recreate; requests 250m CPU / 512Mi; limits 1 CPU / 1536Mi; `/health` liveness and `/ready` readiness unchanged |
| Environment and secrets | `envFrom` still `sentinel-config` and `sentinel-secrets`; pull secret still `sentinel-registry` |
| ConfigMap | `sentinel-config` resourceVersion `49285790`; cache budget `1000000`, scan interval 300s, baseline 7 days |
| Secrets | `sentinel-secrets` uid `c825b367-21c0-4899-b45d-0db8ab635d4e`; `sentinel-registry` uid `7ce33ece-3844-480d-9796-d8757d2779b4` |
| NetworkPolicy | `sentinel-isolation`, `sentinel-network-inventory` |
| Frontend | `sentinel-frontend` 2/2 Ready, image `1.3.0@sha256:c773e0403f4dae3375f69cccf18b0049d7f660fd2a6720cdef34e41adecf1773` |
| Rollback image | revision 5, `0.2.1@sha256:79e945865c52c19d2be07ba09e95b73bbf3662021329fb211fbb7c3a2af3689c` |

The seven-day baseline cold-started with the new process. The first scan completed and `/ready` returned 200 before the first post-rollout probe.

## Validation

Observation ran from `2026-12-24T06:34:58Z` through `2026-12-24T06:56:56Z`. Authenticated checks ran inside the pod and printed no tokens or connection strings.

| Check | Result |
| --- | --- |
| `/health` | HTTP 200, `{"status":"alive","version":"0.2.2","mode":"read_only"}` |
| `/ready` | HTTP 200, `{"status":"ready"}` throughout the observation window |
| Service endpoint | `10.244.39.206:8000`; EndpointSlice ready `True` |
| Scan errors | `error` remained `null`; `failures` remained `{}` |
| Telemetry gaps | live engine `gap_count` remained `0` |
| Unavailable optional categories | `pod_error`, `oom`, `pg_up`, `pg_connections`, `pg_max_connections`, `pg_deadlocks` |
| Prometheus | in-cluster Prometheus pod `2/2` Running; collector reached `http://monitoring-kube-prometheus-prometheus.monitoring.svc:9090` |
| CNPG | `postgresql-cluster` 3/3 healthy, primary `postgresql-cluster-2`; database TLS `true` |
| Incident persistence | `sentinel_incidents` 2044; `sentinel_audit` rose from 127123 to 127130 across scans; incident API returned `open` and `resolved` |
| Cache budget errors | no `cache_budget_exceeded` or `total_cache_budget_exceeded` in logs or scan status |
| Keycloak | namespace `identity` was not created |

### Scan intervals

Five successful scans completed at the configured 300-second interval:

| Scan | UTC | `last_scan` |
| --- | --- | --- |
| 1 | `2026-12-24T06:34:58Z` | 1798094098.373 |
| 2 | `2026-12-24T06:39:58Z` | 1798094398.374 |
| 3 | `2026-12-24T06:44:58Z` | 1798094698.376 |
| 4 | `2026-12-24T06:49:58Z` | 1798094998.377 |
| 5 | `2026-12-24T06:54:58Z` | 1798095298.377 |

That covers four successful five-minute intervals after the baseline warm-up.

### Cache sample counts

The live API does not export cache occupancy. Counts were measured by running the deployed collector once in the pod with the same ConfigMap settings, after the first scan and again after the later incremental scans.

| Category | Series | Samples after warm-up | Samples after later scans |
| --- | --- | --- | --- |
| `cpu` | 190 then 191 | 105,225 | 105,408 |
| `memory` | 191 | 105,226 | 105,409 |
| `disk` | 38 | 21,850 | 21,888 |
| `network_traffic` | 130 then 131 | 71,300 | 71,424 |
| `node_cpu` | 7 | 4,025 | 4,032 |
| Total cache | | 377,456 | 377,995 |

CPU and memory stayed near 552 samples per series, inside the mixed-resolution seven-day shape of about 577 samples per series. Both categories remained below `max_samples=250000`. The total cache remained below `SENTINEL_MAX_CACHE_SAMPLES=1000000`. Collector `failures` were empty.

### Resources

| Point | CPU | Memory |
| --- | --- | --- |
| Pre-deploy `0.2.1` | 4m | 400Mi |
| First warm-up scan | 346m | 151Mi |
| Idle between later scans | 4–5m | 198–232Mi |
| Scan in progress | 99m | 232Mi |
| Process high-water mark after observation | | 276Mi RSS |

Usage stayed inside the existing 1 CPU / 1536Mi limits. Memory is lower than the previous densified `0.2.1` process.

## Outcome

The `0.2.2` rollout restored readiness, kept the Service endpoint Ready, completed repeated scans without cache-budget failures, and preserved CNPG persistence. Rollback was not required. The frontend, live API flags, Keycloak and Phase 3 were left unchanged.

Stage 1 is complete. Stage 2 Keycloak is deployed and validated. Stage 2E Active Directory LDAPS federation is configured and validated. The Sentinel gateway and live APIs remain unchanged.
