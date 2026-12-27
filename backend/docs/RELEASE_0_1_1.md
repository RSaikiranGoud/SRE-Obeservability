# Sentinel v0.1.1 — retired Calico interface telemetry

**Deployed and verified privately on 18 November 2026**, following the user's separate “deploy it” instruction. One Ready replica, zero restarts, health/readiness 200, zero active anomalies and zero open incidents at verification. The fix uses the existing CNPG cluster, LiteLLM configuration and monitoring installation.

## Live deployment evidence

Image: `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.1.1@sha256:aeaa0ab14157b739742165c631f42ce3fdea630d8adf2367adf991208a364326`. Running Pod: `sentinel-7dc79b89f4-hs9v8`. Service remains private `ClusterIP`, port 8000. Point-in-time observed use: 4m CPU and 141Mi memory; this is not a load-test result.

The reported 11 gaps had grown to **14 current Calico gaps** by the final predeployment snapshot. There were **18 open historical Calico incidents** in persistence. All 18, including all 14 active baseline incidents, were confirmed retired using healthy, complete current inventories and moved to `retired_resource`/`retired`. All original IDs/fingerprints, first-detection timestamps and saved audit entries were verified unchanged; each retirement appended exactly one audit event. No incident was deleted. The follow-up manual scan completed with zero query failures, zero active anomalies and zero open incidents. Its `retired_resources: 11` reports classifications of remaining historical series in that scan, not eleven new database state transitions.

The final worker03 inventory contained 24 current interfaces; it was healthy, complete and read directly from the existing exporter. Kubernetes correlation found seven terminated containers in the historical window, with no claimed exact interface-to-Pod link. Current other Calico interfaces were retained in the inventory. Active-interface/physical-interface/exporter-outage behavior passed the container regression suite; no real failure was injected into monitoring.

The exact Linux image passed **105 tests: 104 passed, one optional PostgreSQL test skipped** with container networking disabled. Authenticated read-only analysis succeeded; invalid API tokens returned 401 for reads and manual triggers. Runtime RBAC checks again allowed the required reads and denied Secrets, exec, scaling, patching, creation and deletion of workloads.

Only the Sentinel Deployment image and the Sentinel-only TCP 9100 egress policy were applied; its Service was unchanged. ConfigMap and Secret identity/resource version checks passed unchanged, retaining the 300-second schedule and seven-day baseline. Before/after UID/spec hashes matched for the existing CNPG cluster, LiteLLM, Fathom, Prometheus and node-exporter workloads. No database cluster/schema migration, credential rotation, exporter restart, Calico change or monitoring configuration change was performed.

Credential-free evidence is in `artifacts/release-0.1.1/`: `container-tests.txt`, `image-push.json`, `exporter-layout.json`, `incident-baseline.json`, `active-gap-baseline.json`, `incident-audit-verification.json`, `deployment-verification.json`, `unchanged-resources-verification.json` and `rbac-verification.json`. Image publication reused the private Harbor project and existing pull identity, with an ephemeral scoped push robot revoked afterward. The original release artifacts were preserved separately.

Rollback artifact: `artifacts/release-0.1.1/rollback-deployment.json`, pinning the previous v0.1.0 digest. An authorized operator can reapply it if needed; the prior version can reproduce/reopen the false telemetry incidents. Preserve the database and audit history. The new Sentinel inventory egress policy can separately be removed by an authorized operator; do not change monitoring policies or roll back the existing CNPG cluster. No rollback was needed.

The implementation notes below describe the fix and its original predeployment tests. Approval to deploy was subsequently supplied and completed as recorded above.

## Result

Historical network counters no longer establish that an interface must still exist. A `cali` plus eleven lowercase hexadecimal-character endpoint that is confirmed absent from a fresh, complete current host inventory is classified `retired_resource`. It is excluded from active anomalies. Matching existing telemetry incidents move from `open` to `retired`, keeping their ID, original detection category/fingerprint, original diagnosis, detection timestamps, occurrence count and append-only audit. A `retired_resource` event records the inventory and lifecycle evidence; the old diagnosis is explicitly marked superseded. This is resource retirement, not a claim of recovery.

An active Calico endpoint with missing metrics remains a telemetry failure. Physical interfaces and Calico tunnel devices are never automatically retired by this rule. Missing, stale, filtered, incomplete, failed or unavailable inventory cannot retire anything. An explicitly failed/stale matching Prometheus target also blocks retirement. Reappearance with a fresh gap reopens the same incident, preserving the retirement event.

## Current inventory source

The read-only adapter lists existing Pods with `app.kubernetes.io/name=prometheus-node-exporter` and matches the affected Prometheus instance to a Ready host-network exporter Pod's node/IP and container port. It checks the exporter arguments before reading its existing `/metrics` endpoint directly:

- Host networking must be enabled and the process must be the exporter, not an unknown shell wrapper.
- Netclass must be enabled; explicit interface exclusions must be absent or match no device. Unknown filters/configuration fail closed.
- The entire bounded HTTP response must succeed without redirects. No Kubernetes, Prometheus or LiteLLM credentials are forwarded.
- `node_network_info` must contain a nonempty, valid device inventory, and `node_scrape_collector_success{collector="netclass"}` must be exactly 1. Malformed, duplicate, timestamped, missing or nonfinite inventory samples are rejected.
- The inventory must be fresh, healthy and complete for the exact affected node/instance. An empty set does not count as proof of absence.

This inventory is independent of historical Prometheus rate/counter identity and metric relabeling. The use of `node_network_info` as current sysfs-derived metadata and the ignored-device check follow the [node-exporter netclass implementation](https://github.com/prometheus/node_exporter/blob/master/collector/netclass_linux.go). The adapter conservatively supports the existing plain-HTTP host-network exporter layout; unknown wrappers, TLS/web configuration, alternate ports without declared container metadata, filtered inventory and undiscovered exporters remain uncertain. It does not modify exporters or Calico.

Kubernetes workload lifecycle correlation uses one bounded Pod read per relevant node and reports termination/deletion counts within the retained historical window. It is explicitly **node/time correlation**, not proof that a particular deleted Pod owned a particular interface. Already-deleted Pods or unavailable/truncated lifecycle data do not establish termination or retirement. A complete current host inventory can independently establish interface absence even when exact Pod linkage is unavailable.

## Incidents and AI investigation

Existing open network-gap incidents are reevaluated even when their cached historical series has expired or Sentinel has restarted. No SQL schema change is required: the existing status column is text and the evidence remains in the existing payload/audit tables. `GET /api/v1/incidents?status=retired` returns retired history; `status=open` excludes it. Detail queries retain audit history. `/api/v1/metrics/status` exposes current inventory summaries and `retired_resources`. `/api/v1/anomalies` remains an active-anomaly view.

Related pending network gaps on one cluster/node form one investigation group. Eleven same-node gaps therefore use **one** model call rather than eleven, and each incident retains group scope metadata. Different nodes are separate groups. Confirmed retirements consume no model calls. Per-scan budgets, byte/token limits, transport, authentication, configured gateway and model remain unchanged.

The model receives numeric group facts and evidence references, not raw exporter exposition or arbitrary interface/Pod labels. Telemetry-only action fields are replaced with a server-owned read-only investigation playbook. Obvious restart/reboot/redeployment, command and network-policy suggestions anywhere in the structured response are rejected with deterministic fallback; paraphrasing an action cannot bypass the server-owned action fields. Hypotheses remain unverified. No command can be executed by Sentinel.

## Tests actually executed

```powershell
& 'C:\Users\gdivy\.venvs\fathom-stage10d\Scripts\python.exe' -m unittest discover -s tests -v
& 'C:\Users\gdivy\.venvs\fathom-stage10d\Scripts\python.exe' -m compileall -q sentinel tests
```

Final suite: **105 discovered, 104 passed, one optional PostgreSQL test skipped; no failures/errors.** Compilation passed. Full output: [v0.1.1-test-results.txt](v0.1.1-test-results.txt). Tests use synthetic current/historical inventories, mocked HTTP/Kubernetes/LLM responses, in-memory SQLite and in-process FastAPI. No live integration or PostgreSQL-specific v0.1.1 verification is claimed.

The deterministic eleven-incident regression seeds the old incidents, confirms current host inventory absence, runs the actual Engine/storage path, verifies zero open incidents and zero model calls, and verifies every original incident ID and detection audit event survives with one appended retirement event. Other cases cover active Calico gaps, exporter failure/timeouts, physical interface loss, absent/stale/partial/filtered inventory, another node's inventory, Calico tunnels, unavailable workload evidence, old incidents without cached metrics, idempotent retirement, reopening, grouped model cost, unsafe advice and API status/history behavior.

The first new-test run passed 99 tests with one skip. Subsequent coverage additions found a test placement error: an async lifecycle test was temporarily placed on a synchronous TestCase, producing an unawaited-coroutine warning. It was moved to an async TestCase and the final full suite was rerun; the final log has no such warning. No detector/runtime test failure occurred in this change.

## Changed files and deployment preparation

| Files | Change |
|---|---|
| `sentinel/network_inventory.py` | Bounded current inventory GETs, scope/health/freshness checks, endpoint retirement evidence |
| `sentinel/network_telemetry.py` | Network gap classification, legacy-incident reevaluation and investigation grouping |
| `sentinel/engine.py`, `models.py`, `prometheus.py` | Integrate classification before active detection; expose inventory/retirement evidence and sample timestamps |
| `sentinel/kubernetes.py` | Bounded node-level workload lifecycle evidence |
| `sentinel/storage.py` | Audited retirement/idempotence/reopening without removing history |
| `sentinel/investigation.py` | Telemetry-only read-only recommendation policy |
| `sentinel/main.py`, `pyproject.toml` | Version 0.1.1, retired API filter and inventory status |
| `tests/test_network_telemetry.py` | Regression, storage, grouping, inventory and API cases |
| `deploy/v0.1.1/network-inventory-egress.yaml`, `deploy/deployment.yaml` | Approved Sentinel-only exporter egress and pinned v0.1.1 image |
| `README.md`, `docs/RELEASE_0_1_1.md`, `docs/v0.1.1-test-results.txt` | Scope, prerequisites and verification evidence |

Five-minute scan interval and seven-day baseline are unchanged. The existing CNPG cluster, LiteLLM service/key/model configuration, other applications and monitoring infrastructure have not been changed. Operator scripts now support version-specific evidence directories; `preflight_v011.py` and `verify_v011.py` capture rollback state and verify incident/audit preservation and protected-resource hashes.

The original v0.1.0 policy did not allow Sentinel to read host-network exporters on TCP 9100. The separate approved **Sentinel-only** egress policy now permits the six verified node /32 addresses on TCP 9100. Actual exporter labels, arguments and declared ports were checked before rollout; no netclass exclusions were present. Future node-address, exporter-port or filter changes must be reviewed. Without verified inventory connectivity, the fix deliberately keeps incidents uncertain/open. Do not change monitoring filters to force retirement. `deploy/deployment.yaml` now pins the verified v0.1.1 digest.

PostgreSQL exporter metric categories remain absent, as in v0.1.0; incident storage still uses the existing CNPG database. No 30-day history, sustained load test or image vulnerability-scan result is claimed.
