# Sentinel private-lab release — 18 November 2026

Deployment authorized by the user's “deploy it” instruction, with the explicit constraint to use the existing CNPG cluster only. Sentinel runs in `sentinel-ai-sre`; its dedicated `sentinel` database and `sentinel_app` login are inside the existing `postgresql-cluster` in `postgresql`. No additional PostgreSQL cluster was created. Fathom/Polaris deployments and databases were not changed.

## Configuration

- One replica/worker, Recreate strategy, ClusterIP Service on port 8000, no Ingress or public address.
- Existing Prometheus: `monitoring-kube-prometheus-prometheus.monitoring.svc:9090`. Discovery reported 65/65 targets healthy, configured retention 10d, seven-day `up` data available, 30-day data unavailable. No Thanos service was found in the service inventory; this does not prove none exists elsewhere.
- Existing Alertmanager: `monitoring-kube-prometheus-alertmanager.monitoring.svc:9093`.
- Existing LiteLLM: `litellm.ai-platform.svc:4000/v1`, discovered alias `gemini/gemini-3.5-flash-lite`. Dedicated model-scoped key, $5 per 30-day ceiling, two model calls/scan, 1,200 output tokens/call.
- Database service: `postgresql-cluster-rw.postgresql.svc:5432`, dedicated credentials, `sslmode=verify-full`, mounted CNPG public CA only. No CA private key or superuser credential is mounted into Sentinel.
- Dedicated runtime Secret `sentinel-secrets`; separate pull-only Harbor robot in `sentinel-registry`. Harbor project `sentinel` is private. Image push used a temporary project-scoped push robot, revoked after publication; the workstation's saved Docker login was preserved.
- Resource request 250m CPU/512Mi; limit 1 CPU/1536Mi. Initial observed usage was 4m CPU/140Mi; this is a point measurement, not a load-test result.
- Scan interval 300s; last 24h at 300s resolution, older baseline at 1800s. Only trend/spike source metrics retain seven days. Identity context keeps 24h; other auxiliary rules keep 1h. Runtime cache limit 1,000,000 samples.

## Verification and evidence

Final deployed image: `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.1.0@sha256:632ebe1848b6fddb81ef9b7335bde83e2870d650a4b6afc9b968435e145a9006`. One Ready replica, zero restarts at verification. Both health and readiness returned 200 after the corrected rollout. A second authenticated manual scan completed with zero collection failures. The snapshot contained 15 persisted incidents (including prior observations) and 11 current telemetry-gap findings; diagnosis sources included real model output and deterministic playbooks.

Actual seven-day boundary queries returned 178 CPU series and 178 memory series. Kubernetes evidence read returned one Ready Sentinel container and zero restarts. The actual Investigator returned structured model output with two hypotheses, three remediation recommendations, and zero executed actions. PostgreSQL used TLSv1.3 with hostname/CA verification; its lifecycle test passed and the isolated schema was removed. Connection probes to external `1.1.1.1:443` and the unrelated Fathom service were blocked or unreachable, while required dependencies succeeded. These probes validate those destinations only, not every possible network path.

The final image passes 66 tests: 65 passed, one opt-in disposable-database test skipped. The actual PostgreSQL adapter is also exercised separately inside the deployed Pod using an isolated `sentinel_release_test` schema: deduplication, incident audit, two-scan recovery and ping; the test schema is removed afterward. This does not inject synthetic incidents into the real incident tables.

Live reports are in `artifacts/release-0.1.0/`:

| File | Evidence |
|---|---|
| `metrics-preflight.json` | Actual Prometheus version, sanitized flags, targets, historical probes and query cardinalities |
| `provisioning.json` | Dedicated database/login and model-key scope/budget; no credentials |
| `registry-provisioning.json`, `image-push.json` | Private registry configuration and final pushed image digest |
| `container-tests.txt` | Full Linux-container test output with networking disabled |
| `deployment-verification.json` | Actual image ID, replica readiness, authenticated API checks and completed scan |
| `live-integrations.json` | Actual PostgreSQL/TLS, storage lifecycle, model, Kubernetes evidence and outbound probes |
| `rbac-verification.json` | Positive read permissions and denied Secrets/control permissions |

The deployment manifests pin the image digest. `/health` and `/ready` returned 200; unauthorized incident reads and manual triggers returned 401. Actual collection and manual analysis completed with no query failures. The initial scan found 13 warning-level telemetry gaps, not confirmed infrastructure outages. Initial same-severity incidents received deterministic diagnoses when Gemini rejected the optional temperature parameter. The final image removes that unsupported parameter and explicitly provides allowed evidence references. Provider errors stay advisory and never trigger actions. Budget-deferred investigation resumes on later scans; transient provider/validation failures retry after an hour, under the same per-scan budget.

Read-only RBAC verification allowed get pods/list events/list services and denied get Secrets, patch Deployments, delete/create Pods, create pods/exec and update deployments/scale. NetworkPolicy permits only cluster DNS, discovered Prometheus/Alertmanager, existing LiteLLM, existing CNPG pods and the Kubernetes API. It has no general outbound Internet rule. It uses discovered API endpoint IPs and must be reviewed if control-plane addresses change. Optional pod log access is not enabled.

## Issues encountered and resolved

The first baseline configuration exceeded the measured workload cardinality budget. Coarser older samples and shorter auxiliary windows fixed this without weakening recent five-minute investigation data. Historical data for scaled-away Pods no longer creates missing-telemetry findings when fresh kube-state identities establish current membership; existing incidents are still not falsely resolved on absent data.

Local Windows PostgreSQL tunnel/bootstrap attempts failed after creating the empty database. Setup was completed through the existing CNPG primary's operator administration path, with the new role/database ownership and emptiness checked first. The deployed Linux process then verified PostgreSQL over TLS. Passwords traveled only through process memory/stdin and namespaced Secrets. No business database credential was rotated.

Harbor required a CSRF token plus its session cookie over the encrypted loopback tunnel. The bootstrap Harbor admin Secret was stale; the existing saved Docker admin identity succeeded. No Harbor configuration or admin password was changed. The first Gemini probe returned HTTP 400 for the optional temperature setting; omitting that setting returned HTTP 200 and valid structured JSON. The final Investigator retains token/byte budgets and schema/evidence validation.

## Access and rollback

For private local access:

```powershell
kubectl -n sentinel-ai-sre port-forward svc/sentinel 8001:8000 --address=127.0.0.1
```

Open `http://127.0.0.1:8001/docs`. Obtain the dedicated API token from `sentinel-secrets` through your approved Secret workflow; do not paste it into issue reports, source files or shared terminals. The local forward is not left running by deployment verification.

This is the first release; there is no previous stable Sentinel deployment. If rollback is necessary, an authorized operator can stop the Sentinel Deployment and preserve its database/audit trail. For image-only rollback during this initial rollout, the first deployment digest was `sha256:eebc5d37fd23de8e350868e72dfe455fe90a33f0568a5bbdad57bd5f36e2e719` (it has the Gemini optional-temperature incompatibility). Existing infrastructure must not be rolled back or changed as part of Sentinel rollback.

## Remaining limitations

PostgreSQL exporter metrics are absent in the discovered Prometheus installation; PostgreSQL SRE metric rules therefore report unavailable. This does not affect Sentinel's actual database connection or incident storage. 30-day investigation is unavailable with the observed retention. Metric/condition absence is not proof of health; retired resources and condition series may remain unresolved conservatively. Model prose is unverified advisory text even when schema and references pass. Single-process scheduling, in-memory cache cold starts, no automatic DB reconnection, no migration/retention framework, and no dedicated API TLS termination remain limitations. No vulnerability-scan result or sustained-load benchmark is claimed. Sentinel has no remediation executor.
