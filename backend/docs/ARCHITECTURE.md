# Phase 1 architecture

The FastAPI lifespan opens a dedicated incident store and starts one scheduler. Scheduled and authenticated manual scans share an in-process lock. One process/replica is required; there is no distributed leader election. The Kubernetes template uses Recreate to prevent rollout overlap. Scheduled scans start every configured interval when processing fits within it; overlong scans run serially without overlap, with a minimum 100ms pause. Provider/network request deadlines and retry limits bound individual work, not total scan wall time.

Data flow:

```text
Prometheus / Thanos -- verified GETs --> bounded rolling cache
                                          |
                                     deterministic detectors
                                          |
Kubernetes -- GET pod/events/log counts --> numeric evidence
                                          |
                         bounded LiteLLM advisory / deterministic fallback
                                          |
                           PostgreSQL incidents and append-only audit
                                          |
                                   authenticated FastAPI
```

## Collector

Fixed server-owned PromQL uses rate/increase for counters and preserves workload identity through namespace/pod/container aggregation. Chunked range requests avoid the usual sample-per-series query limit. Retries apply to transient network errors, 429 and selected 5xx codes. Authentication failures are not retried. TLS verification cannot be disabled; private CAs are configurable. Redirects are rejected to prevent credential forwarding. Warnings/partial responses fail that category instead of pretending completeness.

Trend/spike categories (CPU, node CPU, memory, disk and network traffic) cache the configured historical baseline. Cold-start and incremental collection use the same mixed-resolution policy: samples older than 24h use `baseline_resolution` (default 1800s), recent samples use `resolution` (300s). After each merge the cache evicts samples outside the baseline window and compacts historical points onto an epoch-aligned baseline grid before series and sample budgets are enforced. Incremental updates overlap two recent steps. Identity context keeps 24h and other auxiliary categories keep 1h. A seven-day trend baseline stays at approximately 577 samples per continuously present series. Caps: 500 series, 250,000 samples per metric range/cache, 500,000 total cached samples by default (1,000,000 in the lab ConfigMap), 16 MB per HTTP response. The global cap can deliberately reject categories on large clusters: narrow source filters and metric selection before increasing memory budgets. Admission order for concurrently completing categories is unspecified; budget failures remain visible. Restart cold-starts the cache. Statistics are computed from cached samples; no persistent baseline cache is implemented.

Missing/nonfinite/stale samples and recent holes become telemetry findings. Gap detection uses the query cadence that produced each cache region, so a later 60s condition scan does not treat earlier 300s samples as missing high-resolution points. Optional Kubernetes condition metrics do not open telemetry-gap incidents when series absence is the healthy state. Identity stays on the 300s baseline grid. First-time absent optional metric families are reported as unavailable, not infrastructure failures. Retired or scaled-down resources remain uncertain when their series disappears; absence never automatically resolves an incident. Detector shadow validation is default-off and does not persist incidents.

## Detection

| Signal | Decision |
|---|---|
| CPU spikes | Sustained recent median exceeds median ratio, p99/seasonal envelope and robust MAD score |
| CPU saturation | Sustained node fraction or container CPU divided by observed configured limit |
| Throttling | Sustained period ratio >25%, with active CPU consumption |
| Memory growth | Continuous hour, positive slope, >20% and >32MiB growth, mostly increasing, no observed restart/identity change, not explained by cache growth |
| OOM risk | Sustained working set >=90% of observed memory limit |
| Disk | Sustained utilization >=85% warning / >=95% critical; linear capacity forecast within 72h warning |
| Network | Traffic above robust envelope; error rate >1% only with meaningful packet volume |
| Workload/target/PG availability | Explicit unhealthy values sustained for ten minutes |
| Restarts/OOM | >=3 restarts/hour; OOM termination with a recent restart |
| PostgreSQL performance | Connection pressure relative to max connections and nonzero deadlock increase |

Thresholds identified in `.env.example` are configurable. Other minimum coverage/duration safeguards are code constants. Anomaly evidence records observed sample extent, p95/p99 and baseline median where applicable. Critical current capacity/availability incidents are separate from warning predictions. Memory growth is never a confirmed leak. Missing cache or restart exporters increase uncertainty; production tuning and review of per-exporter label semantics are required.

Seasonal suppression uses prior same-hour observations and the historical p99. This is deliberately conservative: recurring high peaks can hide a real regression, and gradual baseline contamination can reduce spike sensitivity. Disk prediction is linear and ignores future cleanup/capacity changes. PostgreSQL metrics depend on exporter versions and privileges; query catalog adaptation may be necessary. CPU uses configured limits, not dynamic node contention/headroom for each container.

## Investigation and safety

Kubernetes context is fetched only for new/reopened/escalated incidents within the per-scan investigation budget. Allowed event reasons are counted over the last hour; optional log collection counts three fixed patterns from at most 50 lines/8KiB. Pagination truncation is reported. Raw messages and lines are discarded. The model sees numeric evidence only, excluding resource labels and arbitrary strings. Its schema disallows extra fields and validates confidence and supplied evidence paths. Model calls fail back to category playbooks during outages, malformed output, token truncation or unsafe echoes. Commands never become executable input.

LLM severity cannot overwrite deterministic severity. References constrain citations but cannot prove model prose; all model output is explicitly marked `unverified_advisory`. An open same-severity incident retains a successful diagnosis. Budget-deferred findings can be investigated on subsequent scans; transient provider/schema/reference failures retry after one hour, only when a model is configured and under the same per-scan call budget. Exact allowed evidence references are supplied in the prompt. The optional temperature parameter is omitted for compatibility with the configured Gemini model; token/byte limits remain enforced.

## Persistence and lifecycle

Sentinel owns `sentinel_incidents` and `sentinel_audit` in a dedicated database. Payloads retain resource/cluster, category, severity, confidence, uncertainty, evidence, diagnosis and timestamps. Stable fingerprints exclude transient container IDs and condition/reason labels. A transaction upserts deduplicated incidents and appends observations/investigations to the audit. Two consecutive sufficiently covered, fresh, healthy observations resolve an incident; missing data/failures reset the clean count. A later detection reopens it. Condition metrics that disappear instead of emitting zero conservatively stay open.

SQLite is a local test adapter. PostgreSQL uses psycopg transactions, parameterized values and a shared connection guarded across threads. Storage requests and detector computation run outside the event loop. Startup creates idempotent tables/indexes; no schema migration framework, audit retention policy, distributed lock or connection reconnection/pool exists yet. PostgreSQL integration is an explicit deployment gate.
