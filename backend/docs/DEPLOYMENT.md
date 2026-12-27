# Deployment plan and prerequisites

**Current status:** v0.2.0 is deployed and verified, using only the existing CNPG cluster. See [the current release report](RELEASE_0_2_0.md) for live RCA/revision evidence, image identity and rollback, and [the initial report](RELEASE_0_1_0.md) for setup/access. The following text is the original predeployment plan; its empty-endpoint/DNS-only-policy statements describe the initial templates, not the current files. Optional log RBAC is not applied; logs remain disabled.

Nothing has been built, pushed or deployed to the live lab. These files are reviewable templates. Do not run a blanket `kubectl apply -f deploy`: optional log RBAC contains a namespace placeholder, endpoints are empty, and network egress is deliberately incomplete.

## Before approval to deploy

1. Discover the existing Prometheus or Thanos query API, its auth/TLS requirements and metric availability. Inspect 1h/24h/7d/30d results and actual continuity. Run `python -m sentinel.discover` in an authorized environment; no such connectivity is verified here. Kubernetes discovery only suggests services; it does not configure or expose them.
2. Provision a dedicated Sentinel database/role through the existing CNPG administration process. Confirm the `postgresql-cluster` service name, port, TLS CA and credentials from the owner; the cluster name alone is not a verified endpoint. The role needs ownership/DDL and CRUD for its own Sentinel tables during initial bootstrap, not privileges on Fathom/Polaris or business databases. A separate migration owner plus runtime role can be introduced after bootstrap. Do not give Sentinel Kubernetes Secret access or CNPG custom-resource write permissions.
3. Run the opt-in PostgreSQL test against a disposable database and review backup/retention requirements. API pagination is SQL-bounded; lifecycle reconciliation currently processes at most 100,000 incident records and should be revisited before that scale. Audit observations grow until an approved retention policy is added.
4. Configure the existing LiteLLM `/v1` URL and Gemini alias through environment/ConfigMap. Confirm approved numerical telemetry sharing and gateway budgets. Detection works without it.
5. Provision `sentinel-secrets` separately: `SENTINEL_DATABASE_URL`, `SENTINEL_API_TOKEN`, optional `SENTINEL_PROMETHEUS_TOKEN` or basic auth pair, and `SENTINEL_LITELLM_KEY`. No Secret manifest or credential is committed. For private CAs, mount the approved CA bundle read-only and set the corresponding CA path; the provided Deployment needs that reviewed volume addition. Kubernetes uses its projected service account CA.
6. Review RBAC. The core role permits only get/list pods, events and services. It grants no secrets, exec, create, update, patch, delete, restart or scaling permissions. Scope to approved namespaces with RoleBindings if cross-cluster visibility is unnecessary. Optional log access is namespace-scoped and disabled by default.
7. Complete destination-specific NetworkPolicy egress for DNS, the verified metrics endpoint, LiteLLM in `ai-platform`, PostgreSQL in `postgresql`, and Kubernetes API if enabled. Service DNAT and API server addresses are CNI-dependent; validate the policy with your CNI. The supplied DNS-only egress intentionally blocks dependencies until this review. Node-local DNS may require a separate reviewed rule. Ingress permits labeled clients in Sentinel's namespace only. Use internal TLS/mTLS termination before remote bearer-token API use; no Ingress, LoadBalancer or public endpoint is supplied.
8. Build and test a pinned/scanned image in your approved pipeline, establish exact dependency locks/base-image digest, and configure Harbor pull credentials via the normal approved process. The template Harbor path/tag is a proposed destination; no image or repository is claimed to exist. No image build/push was performed here.

## After explicit deployment approval

Apply namespace, approved RBAC, configured ConfigMap, preprovisioned Secret and completed NetworkPolicy first; then the reviewed Deployment/ClusterIP Service. Keep one replica and one worker. Recreate prevents two embedded schedulers from overlapping. Readiness initially returns 503 while the baseline loads. Review memory/cardinality caps against measured collector memory before sizing limits.

Verify projected identity permissions using `kubectl auth can-i` for read verbs and confirm patch/delete/create/exec/scale are denied. Check `/health`, `/ready`, API authentication rejection and one authenticated scan. Inspect observed retention/baseline coverage, expected incidents, metrics failures and model fallback behavior. Do not infer application health just from Pod Running. Record exact image digest, manifests and credential-free evidence in a release report.

## Rollback

After an approved release, restore the previously reviewed image digest/configuration using the normal change process and verify health/readiness. For a first deployment with no prior version, stop the Sentinel deployment through an authorized operator action; Sentinel itself cannot do so. Preserve its dedicated database and audit trail. No rollback script or automatic remediation executor is included. Existing lab infrastructure configurations must not be altered without approval.

## Local validation

Local tests require no infrastructure. An optional container build can be performed later after dependency access and image-build authorization are established. Kubernetes manifests have not been validated by a live API server or CNI; template review is not deployment evidence.
