# v0.1.1 private deployment

The user separately authorized deployment. The inventory egress policy and pinned v0.1.1 Deployment were applied and verified on 18 November 2026.

`network-inventory-egress.yaml` adds only Sentinel egress to existing private node-exporter listeners. It grants no inbound exposure or Kubernetes privileges and changes no other workload/monitoring configuration. Revalidate exact node addresses and TCP 9100 listeners at deployment time. Host-network peers need IP-based egress rules; a Pod selector alone may not match their traffic.

The deployed manifest now pins the verified v0.1.1 digest. All 18 historical Calico incidents (14 current gaps at rollout) retired with prior audit entries preserved; health/readiness and a follow-up scan passed. The rollback manifest and credential-free verification results are in `artifacts/release-0.1.1/`.

See [the v0.1.1 report](../../docs/RELEASE_0_1_1.md).
