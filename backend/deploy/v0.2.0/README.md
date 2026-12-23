# v0.2.0 private deployment

The user separately authorized deployment on 18 November 2026. The live
Deployment pins the tested v0.2.0 digest. The additive revision-table migration
and dedicated RCA read role/binding are applied and verified.

`rca-read-rbac.yaml` extends the dedicated Sentinel identity with GET/list access
only for the resource graph. It grants no Secret/ConfigMap contents, exec, writes,
cluster-admin or log access. Existing namespace-scoped `pods/log` Role/RoleBinding
templates may be used only after explicit log opt-in and namespace review.
Previous logs remain disabled, including for the requested live validation.

Loki is optional and needs an explicitly configured existing endpoint, log
namespace allowlist and separately reviewed Sentinel-only egress on the existing
Loki listener. No new logging service/gateway/database is created.

The image passed 148 tests (one optional test skipped). PostgreSQL migration and
revision operations passed isolated-schema validation before rollout. The live
API persisted the demo's confirmed RCA and revision supersession; all 21 prior
incidents and all 18 retired Calico states/audits were preserved.

The prior v0.1.1 rollback manifest and credential-free evidence are in
`artifacts/release-0.2.0/`. Rollback restores the old image/RBAC while preserving
the additive revision table and all incident/audit rows. See the
[release report](../../docs/RELEASE_0_2_0.md).
