# Sentinel fault-lab v2 report

**Date:** 25 December 2026  
**Status:** Controlled lab deploy rolled back after a live telemetry-gap storm. Second fault-lab evaluation was not started.  
**Hardening review checkpoint:** `d8325e2`  
**Pre-deploy lifecycle gate:** `96ddd46`  
**Immutable comparison baseline:** `67d8f31`  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`  
**Grok:** disabled  
**Autonomous remediation:** disabled  
**Historical reconciliation:** not applied

The original evaluation report and screenshots at `67d8f31` were not rewritten.

## Outcome

Backend `0.2.7` and frontend `1.8.3` were built, published and deployed to the lab. Gateway `0.1.4` stayed unchanged. The first live scans opened hundreds of false `telemetry_gap` incidents. That failed the critical validation checks, so the lab was rolled back to backend `0.2.6` and frontend `1.8.2`.

The second controlled fault-lab evaluation, before-and-after scenario comparison, and evaluation screenshots were not executed. Local regression results were not treated as live success.

Stop for approval before leftover-incident cleanup, historical reconciliation, Grok activation or another detector deploy.

## Stage 1 — Final release review

The eight hardening checkpoints remain locally compatible with the existing FastAPI store, LiteLLM path and React console. No second detector, incident store or LiteLLM client was added. No schema migration was required. Correlation and RCA fields stay additive JSON.

| Area | Review result |
| --- | --- |
| Incident lifecycle | New rules can resolve or retire after two positive observations. Historical incidents stay frozen unless `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED=true`. |
| Resource attribution | Unavailable queries aggregate by namespace and Deployment. |
| Detector scheduling | One process; condition 60s, telemetry 180s, trend 300s. |
| Kubernetes / Prometheus volume | Condition scans avoid historical CPU/memory queries. Live volume was not accepted because the deploy was rolled back. |
| Cache memory | First `0.2.7` scan used about 212–246Mi. Idle `0.2.6` after rollback was about 243Mi. |
| Correlation | Annotates shared workload identity and preserves original IDs. |
| Recovery and retirement | Separated from historical reconciliation by the `96ddd46` gate. |
| Incident and RCA history | Stored RCA revisions remained readable after deploy and rollback. `executed_actions` stayed empty. |

### Pre-deploy population

Storage and API capture immediately before deploy:

| Measure | Value |
| --- | --- |
| Open incidents | 829 |
| Telemetry gaps | 809 |
| Cluster pods | 164 |
| Jobs | 7 |

Read-only preview, not applied:

| Class | Count |
| --- | --- |
| `retire_missing_workload` | 448 |
| `retire_obsolete_pod_uid` | 70 |
| `retire_obsolete_container_id` | 137 |
| `resolve_condition_recovered_on_present_workload` | 137 |
| `resolve_if_replacement_series_healthy` | 25 |
| `keep_open_currently_detected` | 1 |
| `keep_open_condition_on_present_workload` | 2 |
| `review_node_or_exporter_stale_gap` | 5 |
| `not_telemetry_gap` | 4 |

The earlier hardening note of 830 open incidents had already fallen by one natural close. The 829-incident population was captured again immediately before deploy.

New-incident lifecycle was separated from historical reconciliation. Live ConfigMap set `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED=false` and `SENTINEL_LIFECYCLE_EPOCH=1798195380`. After the first `0.2.7` scan, all 829 pre-deploy incidents remained open.

## Stage 2 — Build and deploy

Authorised linux-jumpbox01 build and Harbor publication were used. Images were pinned by digest.

| Component | Rollback digest | Attempted release |
| --- | --- | --- |
| Backend | `sentinel:0.2.6@sha256:db30cc7e6b42ecfc2a712146d45861993e60a11c32e48b0e59df6c6d0f30b4fe` | `sentinel:0.2.7@sha256:7fe4a46969aadc5b9d9e6fbf1ca279bf96c4f90cbb49f3f6c889928ac5028148` |
| Frontend | `sentinel-frontend:1.8.2@sha256:8aab92e843b17886f2c10e8c508541322ab76a078ce4a9d55c926886587b958f` | `sentinel-frontend:1.8.3@sha256:87339576738678de07b9b55c33174402862aa3a74a33c022bb860f0f7b8231f4` |
| Gateway | `sentinel-auth-gateway:0.1.4@sha256:56b4795df4242444b4599e33a02f413d36e801818a7b46ab1dcc7db9bf13bfc5` | unchanged |

No database migration. ConfigMap additions were scan intervals, historical-reconciliation disable and the lifecycle epoch. `SENTINEL_LLM_MAX_CALLS` stayed `1`. `SENTINEL_LAB_GROK_ENABLED` stayed `false`. The stale git ConfigMap was not applied wholesale.

The Harbor push robot was revoked after publication. Jump-box Docker credentials and source archives were removed.

### Live checks before rollback

| Check | Result |
| --- | --- |
| Backend health / readiness | `0.2.7` alive and ready |
| First scan | completed, no collection failures |
| Scan cadence | `last_scan` advanced by 74s, consistent with 60s condition scans |
| CNPG | 3/3 healthy, primary `postgresql-cluster-2` |
| Live integrations | metrics, telemetry catalogue, alerts, inventory and investigation models responded |
| Grok | catalogue `available: false`, `lab_grok_enabled: false` |
| Stored RCA | five preserved incident IDs still returned investigations |
| Historical freeze | 829 pre-deploy incidents stayed open |
| CPU / memory | backend about 495m during first scan, then idle near 4m / 246Mi |

Three-role console login was not completed. Temporary Viewer, Operator and Administrator accounts were created for that check and deleted after rollback.

### Critical failure

After deploy, open incidents rose from 829 to 1628. Every new incident was a `telemetry_gap` with reason `missing_or_stale_samples`. Namespaces included `kube-system`, `longhorn-system`, `calico-system`, `monitoring` and other healthy lab namespaces. This was a detector false-positive storm, not an estate outage.

Cause: lightweight condition and telemetry scans set query step to `min(resolution, condition_scan_interval)` = 60s. Gap detection then treats any hole larger than `2 * step` (120s) as stale. The first full scan stored points on the 300s resolution grid. Those 300s holes were then classified as missing telemetry across current pods and targets.

```257:258:backend/sentinel/prometheus.py
        if lightweight:
            step = min(step, self.client.settings.condition_scan_interval)
```

```308:311:backend/sentinel/prometheus.py
                    missing = not recent or recent[-1][0] < now - 2 * step
                    holes = any(b[0] - a[0] > 2 * step for a, b in zip(recent, recent[1:]))
                    if missing or holes or tuple(sorted(row.labels.items())) not in current_keys:
                        output.gaps.append({"category": category, "labels": row.labels, "reason": "missing_or_stale_samples", "last_sample_at": row.points[-1][0] if row.points else None})
```

Local tests did not exercise a live 300s cache followed by 60s condition scans.

### Rollback

Backend, frontend and ConfigMap were restored to the recorded rollback state. Gateway stayed `0.1.4`. After rollback:

- Backend `0.2.6` alive and ready
- Frontend `1.8.2` ready
- CNPG healthy
- Grok still disabled
- `sentinel-fault-lab` absent
- All 829 pre-deploy open incidents still open

`0.2.6` later resolved many deploy-induced gaps whose fingerprints it still understands. It cannot clear gaps for categories that `0.2.6` does not collect.

## Stage 3 — Incident reconciliation preview

No historical reconciliation was applied.

Settled post-rollback storage snapshot:

| Population | Count |
| --- | --- |
| Open incidents | 1159 |
| Pre-deploy incidents still open | 829 |
| Deploy-induced leftovers still open | 330 |
| Telemetry gaps | 1139 |

Leftover metric categories:

| Metric category | Count | Why they remain |
| --- | --- | --- |
| `pod_not_ready` | 158 | New H2 category; `0.2.6` does not collect it |
| `pod_succeeded` | 158 | New H2 category; `0.2.6` does not collect it |
| `identity` | 11 | Deploy-induced identity gaps still unmatched |
| `pod_pending` | 3 | Deploy-induced pending gaps still unmatched |

These 330 incidents are deploy artefacts. They are not genuine active faults. Cleanup needs separate approval.

The pre-deploy preview remains the historical reconciliation proposal. It was not applied.

A later preview of the settled 1159-incident population was not used to mutate records. Classification of leftovers as `keep_open_currently_detected` is unsafe while `0.2.6` cannot observe those series.

## Stage 4 — Second controlled fault-lab evaluation

Not started. The improved fault lab was not deployed. No scenario workloads were created. Grok stayed disabled.

## Stage 5 — Before-and-after evaluation

Not produced. There are no live v2 scenario measurements to compare with `67d8f31`. The live result that does exist is the deploy failure above.

## Stage 6 — Reporting and cleanup

| Item | Result |
| --- | --- |
| Fault-lab namespace | absent |
| Temporary AD users `v2-viewer`, `v2-operator`, `v2-admin` | deleted |
| Temporary credential files | removed |
| Harbor push robot | revoked |
| Jump-box build credentials | removed |
| Sentinel frontend, gateway, backend | Ready on rollback images |
| CNPG | healthy |
| Evaluation screenshots | not captured; evaluation did not run |
| Original `67d8f31` screenshots | preserved |

## Required correction before another deploy

Keep gap hole detection on the stored sample grid, or seed lightweight scans without treating the previous 300s history as 60s holes. Add a live-equivalent regression that runs a 300s full scan and then a 60s condition scan against the same cache. Do not redeploy `0.2.7` until that defect is fixed and reviewed.

Do not bulk-resolve the 330 leftovers, apply historical reconciliation, activate Grok or add integrations without separate approval.

## Appendix — leftover deploy-induced incidents

| UUID | Metric category | Namespace | Pod | Reason |
| --- | --- | --- | --- | --- |
| `2377e48a-bbf0-483e-bca4-94cec2bc1d1b` | identity | harbor | harbor-registry-6c44f7658-fg96z | missing_or_stale_samples |
| `98d3b76d-56d2-44e5-b8c9-79ca232a65e2` | identity | harbor | harbor-registry-6c44f7658-fg96z | missing_or_stale_samples |
| `c48a0b5a-3e83-4459-825a-c38a62f7b5d8` | identity | minio | minio-bb5d88c98-jwvjz | missing_or_stale_samples |
| `6833e146-cace-48b4-9330-d1ca777076f9` | identity | monitoring | monitoring-grafana-74c9f546cd-jxpqz | missing_or_stale_samples |
| `99a65c0b-cbde-48f0-b4f3-71b4dc73c891` | identity | monitoring | monitoring-grafana-74c9f546cd-jxpqz | missing_or_stale_samples |
| `c6e460fc-d84d-4c85-acf5-ec20a5165afe` | identity | monitoring | monitoring-grafana-74c9f546cd-jxpqz | missing_or_stale_samples |
| `af5ae4da-d651-4644-a78c-9bfa4095de39` | identity | sentinel-ai-sre | sentinel-5dc45b74c9-n6995 | missing_or_stale_samples |
| `926dbe80-2abc-46d5-94d6-e36f3ef55b71` | identity | sentinel-ai-sre | sentinel-auth-gateway-96f5dc85d-fbdkr | missing_or_stale_samples |
| `10c4472b-5608-4db3-a8b7-3b5a2496d416` | identity | sentinel-ai-sre | sentinel-auth-gateway-96f5dc85d-mjctg | missing_or_stale_samples |
| `9b9f7574-c72a-431b-b40e-0090ab2d5b10` | identity | sentinel-ai-sre | sentinel-frontend-67b67cbc66-tgjsq | missing_or_stale_samples |
| `d15ca853-8879-4322-9612-3e7d77a190fe` | identity | uptime-kuma | uptime-kuma-559777bcc7-wj5d4 | missing_or_stale_samples |
| `055f64a7-e828-4eac-b222-adecfde9758f` | pod_not_ready | adcs-issuer | adcs-issuer-controller-manager-59c7fd8bc9-52xw7 | missing_or_stale_samples |
| `7c39e6ff-0bb0-41ef-abb2-4291d890855b` | pod_not_ready | ai-platform | litellm-7cb8f57c86-7c4lr | missing_or_stale_samples |
| `9c5841ca-e8d2-4d41-9efd-daf1341f8240` | pod_not_ready | argocd | argocd-application-controller-0 | missing_or_stale_samples |
| `6525a0d9-e647-499c-85b8-f1b7db245479` | pod_not_ready | argocd | argocd-applicationset-controller-88bc84cf9-b9v8f | missing_or_stale_samples |
| `6e38c65f-4bf0-445a-9732-aedca48462eb` | pod_not_ready | argocd | argocd-notifications-controller-679c94bc67-5hpwq | missing_or_stale_samples |
| `4ce6873a-76d1-489c-a89c-1b0b18182afb` | pod_not_ready | argocd | argocd-redis-7cb5868b6f-lc62h | missing_or_stale_samples |
| `6e6aabbc-23c4-4f7c-8a3f-6d9135ffefb1` | pod_not_ready | argocd | argocd-repo-server-569b7c448-dtfmh | missing_or_stale_samples |
| `e53cfa50-1370-453f-8c6e-8d9dc4f5253f` | pod_not_ready | argocd | argocd-server-7d8c5c4ff7-n4vmn | missing_or_stale_samples |
| `a1c9c7d9-ba1c-4be8-a526-1eb82c1d3aaf` | pod_not_ready | calico-system | calico-apiserver-6f69bdf878-vhxn8 | missing_or_stale_samples |
| `e9eb40d5-c604-4a9b-bd50-21f260afbb13` | pod_not_ready | calico-system | calico-apiserver-6f69bdf878-x2cbk | missing_or_stale_samples |
| `ae8458ec-7fc2-4832-ac40-6b65b7cd5ccf` | pod_not_ready | calico-system | calico-kube-controllers-7774858b4d-ckns4 | missing_or_stale_samples |
| `68284211-ce61-44ba-8bc6-0d088ac90d9e` | pod_not_ready | calico-system | calico-node-48xh2 | missing_or_stale_samples |
| `8fc0b656-a5bf-4876-8bcb-9e47ca8f66f2` | pod_not_ready | calico-system | calico-node-9qphd | missing_or_stale_samples |
| `987ad760-6f90-428d-81ff-56d55fbbfb2e` | pod_not_ready | calico-system | calico-node-gzmfx | missing_or_stale_samples |
| `1fe489dc-69d5-44d0-a358-0455380e2452` | pod_not_ready | calico-system | calico-node-mrvcz | missing_or_stale_samples |
| `2f12ed19-30f8-4270-af52-4e22c591d7a8` | pod_not_ready | calico-system | calico-node-nqgkq | missing_or_stale_samples |
| `d9686657-14f3-4f1a-8d8f-c03fc525d482` | pod_not_ready | calico-system | calico-node-tpvcq | missing_or_stale_samples |
| `30fb2c3c-02bc-4cc8-bdbd-9b04a6bf8352` | pod_not_ready | calico-system | calico-typha-6f578b48c8-5drch | missing_or_stale_samples |
| `667a93d5-a31a-4ceb-8a26-097a0f96c088` | pod_not_ready | calico-system | calico-typha-6f578b48c8-8fgl8 | missing_or_stale_samples |
| `54631d0a-0511-4084-a27c-f5452c815325` | pod_not_ready | calico-system | calico-typha-6f578b48c8-9csx9 | missing_or_stale_samples |
| `6d355856-1f8f-47dc-bda0-c51697375062` | pod_not_ready | calico-system | csi-node-driver-46vdq | missing_or_stale_samples |
| `7e2241ec-022f-42e0-b7bb-d2fb144c1f9b` | pod_not_ready | calico-system | csi-node-driver-757nm | missing_or_stale_samples |
| `039547b5-8ccc-4094-9866-98541c882041` | pod_not_ready | calico-system | csi-node-driver-fz2td | missing_or_stale_samples |
| `54daeba0-e36a-4f56-a314-a45bbb847b04` | pod_not_ready | calico-system | csi-node-driver-t2ljq | missing_or_stale_samples |
| `82a29a3d-f1f9-4c3f-8bd3-6018be71ef99` | pod_not_ready | calico-system | csi-node-driver-wv6l2 | missing_or_stale_samples |
| `bebec3f5-7a78-4117-883d-6b97e513b987` | pod_not_ready | calico-system | csi-node-driver-zckfm | missing_or_stale_samples |
| `9ee74c60-bb0b-48ad-8924-4ef4382a74a5` | pod_not_ready | calico-system | goldmane-646fd87bdd-b4wb8 | missing_or_stale_samples |
| `36c2b747-8366-46d9-9446-249b6d313516` | pod_not_ready | calico-system | whisker-fbbcc8d8b-bvsnn | missing_or_stale_samples |
| `4592fe77-8320-4c95-8744-3800eb2cabe4` | pod_not_ready | cert-manager | cert-manager-cainjector-7996d59c89-c2cmg | missing_or_stale_samples |
| `0861b39c-37f2-40e9-b4b3-f2a84c69eba3` | pod_not_ready | cert-manager | cert-manager-d55696cd6-5brqs | missing_or_stale_samples |
| `42d9fdbc-9a1e-4d73-a161-5be0fc5de4de` | pod_not_ready | cert-manager | cert-manager-webhook-6565cc777d-ndgvb | missing_or_stale_samples |
| `6fdbb810-9d13-4ffc-9a50-9b44e0ef5d9b` | pod_not_ready | clickhouse | clickhouse-0 | missing_or_stale_samples |
| `4561ee5c-97ee-4627-ab36-b5ea994719b2` | pod_not_ready | clickhouse | clickhouse-1 | missing_or_stale_samples |
| `6d8f1ea5-8b95-409f-a719-95b4ba14c5c8` | pod_not_ready | clickhouse | clickhouse-2 | missing_or_stale_samples |
| `21f8acea-db2a-4fc5-ac85-83423adec588` | pod_not_ready | clickhouse | clickhouse-keeper-0 | missing_or_stale_samples |
| `7d3a08a6-6ee5-43d7-b3fc-6d64b3c4604d` | pod_not_ready | clickhouse | clickhouse-keeper-1 | missing_or_stale_samples |
| `c6a6db7b-6e70-48b0-842c-7b9ce91ebf1b` | pod_not_ready | clickhouse | clickhouse-keeper-2 | missing_or_stale_samples |
| `e2074721-7206-4594-89be-3d6985170bdd` | pod_not_ready | cnpg-system | cnpg-cloudnative-pg-85cd47665c-p2lsv | missing_or_stale_samples |
| `4647fce3-661d-4b1a-b501-2ed8a64d460b` | pod_not_ready | fathom-ai | fathom-ai-748bc975fc-2bwh9 | missing_or_stale_samples |
| `047f2edd-a4f6-4bab-8944-5ccaf3b31e21` | pod_not_ready | harbor | harbor-core-569858b5bf-j5njv | missing_or_stale_samples |
| `aa09fac5-f348-4232-a626-1b5f17abc645` | pod_not_ready | harbor | harbor-jobservice-7d88fb79b-gm98w | missing_or_stale_samples |
| `9c70ca73-6748-48ec-ad09-773583939b85` | pod_not_ready | harbor | harbor-portal-677b5d5455-8r6qk | missing_or_stale_samples |
| `1d134851-a382-4cdd-b941-31a20de326ad` | pod_not_ready | harbor | harbor-redis-0 | missing_or_stale_samples |
| `fd8e6756-4ad8-4ea6-9ca4-cbdc69373fb4` | pod_not_ready | harbor | harbor-registry-6c44f7658-fg96z | missing_or_stale_samples |
| `f249920d-da70-4016-9141-6e625b43bcc5` | pod_not_ready | harbor | harbor-trivy-0 | missing_or_stale_samples |
| `9c5c42c6-cd82-40a8-8151-bb1880f95f94` | pod_not_ready | identity | keycloak-0 | missing_or_stale_samples |
| `78af457a-38c9-439d-b475-688bd5e99e24` | pod_not_ready | identity | keycloak-1 | missing_or_stale_samples |
| `daba122e-6bd9-458a-9c33-cb5ac7ff7801` | pod_not_ready | kafka | kafka-combined-0 | missing_or_stale_samples |
| `5b02a714-be18-488f-bfbe-86cc54d96e01` | pod_not_ready | kafka | kafka-combined-1 | missing_or_stale_samples |
| `84293527-1eaf-45f5-bb05-7528e7f16de2` | pod_not_ready | kafka | kafka-combined-2 | missing_or_stale_samples |
| `ff6fcf89-a430-4533-8099-6bbaf2115f1c` | pod_not_ready | kafka | kafka-kafka-exporter-78d499f579-szn94 | missing_or_stale_samples |
| `228afbf4-3a2e-4afb-b889-71e25717987a` | pod_not_ready | kafka | kafka-ui-55856df88d-fpljz | missing_or_stale_samples |
| `70931279-0336-40bf-81c4-623bdfec3e61` | pod_not_ready | kafka | strimzi-cluster-operator-7c5cb8bd94-mkq72 | missing_or_stale_samples |
| `e91efe31-fccd-44a3-ab9e-49e97a43d614` | pod_not_ready | kube-system | coredns-7d764666f9-9wtfj | missing_or_stale_samples |
| `012b3bb9-dea8-4aaa-89c2-c81e04573956` | pod_not_ready | kube-system | coredns-7d764666f9-svrqr | missing_or_stale_samples |
| `0c039666-df2c-472a-b4c7-ec0c48838d60` | pod_not_ready | kube-system | etcd-k8s-master01 | missing_or_stale_samples |
| `10b68fc2-ea9d-45ad-9371-1057b711b117` | pod_not_ready | kube-system | etcd-k8s-master02 | missing_or_stale_samples |
| `7e1fff64-0b9a-461b-b657-617f29824981` | pod_not_ready | kube-system | etcd-k8s-master03 | missing_or_stale_samples |
| `6cee4d7c-2ea2-48f6-adc2-ac6a855293dd` | pod_not_ready | kube-system | kube-apiserver-k8s-master01 | missing_or_stale_samples |
| `8bef9161-26b8-488c-aafd-9b209a846afb` | pod_not_ready | kube-system | kube-apiserver-k8s-master02 | missing_or_stale_samples |
| `423c15b0-247c-4923-9520-45254cfcec69` | pod_not_ready | kube-system | kube-apiserver-k8s-master03 | missing_or_stale_samples |
| `61de97ca-3088-4377-b596-09352562ec1f` | pod_not_ready | kube-system | kube-controller-manager-k8s-master01 | missing_or_stale_samples |
| `ddb8673b-1556-43ca-a6ed-403e6f628fa6` | pod_not_ready | kube-system | kube-controller-manager-k8s-master02 | missing_or_stale_samples |
| `8f3052d3-7744-4bef-a229-6b9d5815d27f` | pod_not_ready | kube-system | kube-controller-manager-k8s-master03 | missing_or_stale_samples |
| `ace96fe2-dae0-4686-99d8-8c667f69bfe5` | pod_not_ready | kube-system | kube-proxy-bp6q9 | missing_or_stale_samples |
| `091c7a09-d651-4142-b24d-a49d422a9519` | pod_not_ready | kube-system | kube-proxy-cg7zg | missing_or_stale_samples |
| `72d20252-f1f5-405f-a89c-208189f7d2c4` | pod_not_ready | kube-system | kube-proxy-hcd5b | missing_or_stale_samples |
| `cba1c772-d6c7-467f-b541-7dec377470c8` | pod_not_ready | kube-system | kube-proxy-qjwxs | missing_or_stale_samples |
| `06b681ba-930f-4680-8251-5c8d2b93c566` | pod_not_ready | kube-system | kube-proxy-sbx45 | missing_or_stale_samples |
| `fc07b4cc-8dd0-4c85-a753-1ab409c1ea7d` | pod_not_ready | kube-system | kube-proxy-wvpfg | missing_or_stale_samples |
| `ef526233-fd54-4421-b36b-7e9380e41d54` | pod_not_ready | kube-system | kube-scheduler-k8s-master01 | missing_or_stale_samples |
| `0f427c64-6c67-4501-b346-56bc676b0163` | pod_not_ready | kube-system | kube-scheduler-k8s-master02 | missing_or_stale_samples |
| `569a31b5-0a15-411c-910c-d1afc57a8d2c` | pod_not_ready | kube-system | kube-scheduler-k8s-master03 | missing_or_stale_samples |
| `2c12f789-52c8-4c02-965f-4451681446b7` | pod_not_ready | kube-system | kube-vip-k8s-master01 | missing_or_stale_samples |
| `6d913c78-d663-47f7-b7da-b88e043819bf` | pod_not_ready | kube-system | kube-vip-k8s-master02 | missing_or_stale_samples |
| `d45e7871-c885-4d58-8e4f-4c9d1cb90672` | pod_not_ready | kube-system | kube-vip-k8s-master03 | missing_or_stale_samples |
| `2148d66f-ebc4-462e-ba8e-8049996f7ace` | pod_not_ready | kube-system | metrics-server-67cbccccd9-bbzd6 | missing_or_stale_samples |
| `8f9eacde-417a-4f76-b12d-6b87fe96d23a` | pod_not_ready | logging | alloy-6f7994cc59-xmzlv | missing_or_stale_samples |
| `feb2bc2a-72f8-4195-a0d1-b98dd91dc88a` | pod_not_ready | logging | fluent-bit-h9pq4 | missing_or_stale_samples |
| `6198182c-7a6c-4a37-bc5e-7a46fbf32baa` | pod_not_ready | logging | fluent-bit-s9sk7 | missing_or_stale_samples |
| `78558936-2e40-4b52-9ffb-fd730e14c351` | pod_not_ready | logging | fluent-bit-tcqdd | missing_or_stale_samples |
| `b58e4a17-0130-49b9-b089-b1a813d193c9` | pod_not_ready | logging | loki-0 | missing_or_stale_samples |
| `f3175227-81be-4a19-91d4-4be1024ab846` | pod_not_ready | logging | loki-canary-b84c55dc7-btr6n | missing_or_stale_samples |
| `26e1b5f1-a225-4017-bb19-8218bf258a15` | pod_not_ready | longhorn-system | csi-attacher-5f84f466bb-28k9h | missing_or_stale_samples |
| `3dca6cad-0433-4fd8-aa06-2334f73c707b` | pod_not_ready | longhorn-system | csi-attacher-5f84f466bb-2td2q | missing_or_stale_samples |
| `1be2ddc7-98d2-495f-9c85-9bf94ef373e8` | pod_not_ready | longhorn-system | csi-attacher-5f84f466bb-vdsf4 | missing_or_stale_samples |
| `6667ab4c-0d2e-437b-abf3-3ffc4c08ac5a` | pod_not_ready | longhorn-system | csi-provisioner-6556fc986-4ggz5 | missing_or_stale_samples |
| `b97e016a-dbed-4799-9e47-c6dbcf722d3f` | pod_not_ready | longhorn-system | csi-provisioner-6556fc986-dnkb8 | missing_or_stale_samples |
| `1474a791-2a3a-4855-8f82-33a63f72f9be` | pod_not_ready | longhorn-system | csi-provisioner-6556fc986-gr246 | missing_or_stale_samples |
| `a2cceedd-723a-4575-b8ef-a54514cd3f5c` | pod_not_ready | longhorn-system | csi-resizer-5999cc86b4-dcjqv | missing_or_stale_samples |
| `69fc99d4-19c6-4207-8f0f-4289d4cb361f` | pod_not_ready | longhorn-system | csi-resizer-5999cc86b4-tjh4h | missing_or_stale_samples |
| `5848f571-6c4c-4c87-9936-0fbbb7db8155` | pod_not_ready | longhorn-system | csi-resizer-5999cc86b4-x8nkj | missing_or_stale_samples |
| `1ef6027c-5028-4601-ba87-cc84b7cc4291` | pod_not_ready | longhorn-system | csi-snapshotter-8f78c9c6-hr6vw | missing_or_stale_samples |
| `f1fd0923-cd87-4954-bc2f-01092333648c` | pod_not_ready | longhorn-system | csi-snapshotter-8f78c9c6-hw7j2 | missing_or_stale_samples |
| `b74aeaa2-99c9-4dad-87b0-32103885d806` | pod_not_ready | longhorn-system | csi-snapshotter-8f78c9c6-rw2mq | missing_or_stale_samples |
| `797b73b5-8215-4088-8c75-e931d55ea996` | pod_not_ready | longhorn-system | engine-image-ei-493e04e7-76z2r | missing_or_stale_samples |
| `02183af1-036b-4d4b-82d2-4daaffec47f3` | pod_not_ready | longhorn-system | engine-image-ei-493e04e7-b2zb7 | missing_or_stale_samples |
| `eec3d796-7ed7-4f70-892e-071e5f70d96b` | pod_not_ready | longhorn-system | engine-image-ei-493e04e7-bkbhp | missing_or_stale_samples |
| `3ece28de-17e5-47bf-91f0-5f2657296aea` | pod_not_ready | longhorn-system | instance-manager-1e303d6bae6c77acd62bf8299db6bb82 | missing_or_stale_samples |
| `2aa05787-87a0-4348-810e-916a7102ca3f` | pod_not_ready | longhorn-system | instance-manager-5f7710522e9b0413393cb882b256db0b | missing_or_stale_samples |
| `5459b9a3-d88e-4b1e-8d8b-81ad21d502fd` | pod_not_ready | longhorn-system | instance-manager-ae95653c8ce25a31c3338f38f86532c2 | missing_or_stale_samples |
| `3c1577dd-90e5-47e5-abae-6a4b2d1a3554` | pod_not_ready | longhorn-system | longhorn-csi-plugin-kfdlm | missing_or_stale_samples |
| `0ccb1359-1519-43c0-9cf3-e3108e2485e7` | pod_not_ready | longhorn-system | longhorn-csi-plugin-p5fh4 | missing_or_stale_samples |
| `11c9284b-fde8-4637-9d58-2eb00e72995a` | pod_not_ready | longhorn-system | longhorn-csi-plugin-q52cj | missing_or_stale_samples |
| `3f474b80-b4b5-415c-8e74-e400e32cdb99` | pod_not_ready | longhorn-system | longhorn-driver-deployer-8564c6f9-gmx2n | missing_or_stale_samples |
| `dbdf0f26-3d11-4bb5-b65d-c17eec750d49` | pod_not_ready | longhorn-system | longhorn-manager-9hxm8 | missing_or_stale_samples |
| `5c9e08b8-533b-47ec-bf3b-aa8811d4b228` | pod_not_ready | longhorn-system | longhorn-manager-h9r7c | missing_or_stale_samples |
| `fabb5c2c-9c8b-410f-a9f5-d799a7f3c74e` | pod_not_ready | longhorn-system | longhorn-manager-znhxz | missing_or_stale_samples |
| `62fefda5-f45c-4d20-87ad-f49bc38c3d1c` | pod_not_ready | longhorn-system | longhorn-ui-5894949d6c-gms8b | missing_or_stale_samples |
| `e0984e76-7993-456d-bcf1-2637afbeead3` | pod_not_ready | longhorn-system | longhorn-ui-5894949d6c-h9cjn | missing_or_stale_samples |
| `7b515194-1cc6-4d36-8dea-c781e8abc375` | pod_not_ready | metallb-system | controller-867646bb46-kn2p9 | missing_or_stale_samples |
| `4eef8774-cf9f-48a9-beb8-3db1c56e2638` | pod_not_ready | metallb-system | speaker-8nn9h | missing_or_stale_samples |
| `b0f2ec5c-280f-43a1-9585-7e6089eb372d` | pod_not_ready | metallb-system | speaker-mc6dp | missing_or_stale_samples |
| `f44b6a0d-eb49-4265-aaa9-fcdf570bc48c` | pod_not_ready | metallb-system | speaker-p8xq7 | missing_or_stale_samples |
| `6fe252b9-6cae-471c-b3bf-a661827b86cb` | pod_not_ready | metallb-system | speaker-q25sx | missing_or_stale_samples |
| `96f439ac-5932-43e7-bee1-8eb42774f182` | pod_not_ready | metallb-system | speaker-r2zmx | missing_or_stale_samples |
| `9bc989f6-bd9c-480a-9a9e-50e9258faf81` | pod_not_ready | metallb-system | speaker-r8xms | missing_or_stale_samples |
| `5ba29f95-73f5-4468-8fa7-1d42fb33d7df` | pod_not_ready | minio | minio-bb5d88c98-jwvjz | missing_or_stale_samples |
| `3686d577-9579-4ec4-9b61-7a6745495f07` | pod_not_ready | monitoring | alertmanager-monitoring-kube-prometheus-alertmanager-0 | missing_or_stale_samples |
| `7f761d83-f670-43a8-bf9a-7c39506a2bfe` | pod_not_ready | monitoring | monitoring-grafana-74c9f546cd-jxpqz | missing_or_stale_samples |
| `6926f31f-78e2-4f05-9402-a4fea0284ae0` | pod_not_ready | monitoring | monitoring-kube-prometheus-operator-76bd877889-tdlh8 | missing_or_stale_samples |
| `5ef479de-17ab-4552-a9e1-88f35e9eb235` | pod_not_ready | monitoring | monitoring-kube-state-metrics-6cbbf66fff-srb8c | missing_or_stale_samples |
| `23842d0e-e7f8-4260-b685-10dfe24af246` | pod_not_ready | monitoring | monitoring-prometheus-node-exporter-22v6l | missing_or_stale_samples |
| `cd7d716e-3e24-4a6e-b335-bb155df9c561` | pod_not_ready | monitoring | monitoring-prometheus-node-exporter-2fjfn | missing_or_stale_samples |
| `b26e5b72-8afc-4574-9ee3-f792fa8f56ee` | pod_not_ready | monitoring | monitoring-prometheus-node-exporter-bxlvk | missing_or_stale_samples |
| `213d8fee-2e80-4c5c-b213-a02f864ffbef` | pod_not_ready | monitoring | monitoring-prometheus-node-exporter-fks6x | missing_or_stale_samples |
| `a0b671c4-67b0-40b9-a966-e994610de738` | pod_not_ready | monitoring | monitoring-prometheus-node-exporter-gzl9k | missing_or_stale_samples |
| `e281f571-602f-47b2-82b7-19c7a0c7a69e` | pod_not_ready | monitoring | monitoring-prometheus-node-exporter-kx6rl | missing_or_stale_samples |
| `ef342536-ee10-4a0b-b273-0e889f564096` | pod_not_ready | monitoring | prometheus-monitoring-kube-prometheus-prometheus-0 | missing_or_stale_samples |
| `6766a253-d154-4662-aa6f-bc6e51876d23` | pod_not_ready | opensearch | opensearch-cluster-master-0 | missing_or_stale_samples |
| `74dfa83e-2ec2-4ea6-aaff-d235fcd88300` | pod_not_ready | opensearch | opensearch-cluster-master-1 | missing_or_stale_samples |
| `7f2a91c7-9d39-46d3-9ff8-d55b217d325b` | pod_not_ready | opensearch | opensearch-cluster-master-2 | missing_or_stale_samples |
| `ca9bacb7-dd3b-4c1e-8f49-7f04402732a9` | pod_not_ready | opensearch | opensearch-dashboards-867f7f9c9b-xcc95 | missing_or_stale_samples |
| `c2f07a57-dd05-4748-a553-2fcdf61cf457` | pod_not_ready | postgresql | postgresql-cluster-1 | missing_or_stale_samples |
| `075a7321-7bad-4413-99e5-041195f57ffc` | pod_not_ready | postgresql | postgresql-cluster-2 | missing_or_stale_samples |
| `1e655fba-aa61-48f8-afd3-43f76df20285` | pod_not_ready | postgresql | postgresql-cluster-3 | missing_or_stale_samples |
| `60f614ee-a68c-4ebc-8f45-48997b4dbe16` | pod_not_ready | redis | redis-0 | missing_or_stale_samples |
| `a67c8f4c-37ee-42bc-8b22-8f0ec2b92a7d` | pod_not_ready | redis | redis-1 | missing_or_stale_samples |
| `71597fe8-8de6-43ef-a85f-b1932d94ce4e` | pod_not_ready | redis | redis-2 | missing_or_stale_samples |
| `61e3fdc8-e921-43e3-94b7-a85e25db8879` | pod_not_ready | redis | redis-exporter-69944978b5-8vw57 | missing_or_stale_samples |
| `428e0036-cac6-453d-b201-34bcc59d9d9c` | pod_not_ready | redis | redisinsight-6b6748b656-gkpqz | missing_or_stale_samples |
| `26e9f6c9-bfda-46a6-82be-b3e2b4bcdf22` | pod_not_ready | sentinel-ai-sre | sentinel-5dc45b74c9-n6995 | missing_or_stale_samples |
| `a2272c74-00af-429d-ab76-583761174947` | pod_not_ready | sentinel-ai-sre | sentinel-auth-gateway-96f5dc85d-fbdkr | missing_or_stale_samples |
| `ddf137c2-a5e3-4bd6-94ac-94d54aa77e83` | pod_not_ready | sentinel-ai-sre | sentinel-auth-gateway-96f5dc85d-mjctg | missing_or_stale_samples |
| `7016cfe1-8c26-4eb6-9a44-13808a2d3dcc` | pod_not_ready | sentinel-ai-sre | sentinel-frontend-67b67cbc66-tgjsq | missing_or_stale_samples |
| `09f28c8d-9690-4358-be96-dfd9599183d4` | pod_not_ready | sentinel-ai-sre | sentinel-frontend-67b67cbc66-xqbv8 | missing_or_stale_samples |
| `cce947a9-8183-4466-a792-d843abee776e` | pod_not_ready | tigera-operator | tigera-operator-7fc95779c7-sz8rf | missing_or_stale_samples |
| `79747f23-4f9f-479a-8066-65a8eb5f8cfe` | pod_not_ready | traefik | traefik-jxppk | missing_or_stale_samples |
| `4359ce80-56e9-4933-86ed-5bc0d97e0eaa` | pod_not_ready | traefik | traefik-mvw78 | missing_or_stale_samples |
| `4c986ede-8527-47ce-879e-0d26147b21de` | pod_not_ready | traefik | traefik-tb54x | missing_or_stale_samples |
| `0f18036c-22bf-4435-8d9f-ef3323cd7c7e` | pod_not_ready | uptime-kuma | uptime-kuma-559777bcc7-wj5d4 | missing_or_stale_samples |
| `38221ea4-949f-4221-ad32-51d35f07b6ba` | pod_not_ready | vault | vault-0 | missing_or_stale_samples |
| `8a1a9cd4-5bd3-4393-ac7a-00ee275b8082` | pod_not_ready | vault | vault-1 | missing_or_stale_samples |
| `ba5ae823-f4ea-48a0-9eb3-a183aa446253` | pod_not_ready | vault | vault-2 | missing_or_stale_samples |
| `9896a3c2-97e2-48fd-b98c-8341a7bf6890` | pod_not_ready | velero | node-agent-5x5g6 | missing_or_stale_samples |
| `0bd0cc1b-0bd8-44b9-9ee6-c1a0ad0ccc74` | pod_not_ready | velero | node-agent-bwsj5 | missing_or_stale_samples |
| `50022875-27d3-43e0-9055-ee6a81c51f0c` | pod_not_ready | velero | node-agent-j9p4s | missing_or_stale_samples |
| `d607a07f-5604-4532-a387-0bf26b5590e5` | pod_not_ready | velero | velero-598d9895d6-x6xdc | missing_or_stale_samples |
| `67c98a4b-be85-411c-b9f8-aa61dec15aa9` | pod_pending | sentinel-ai-sre | sentinel-5dc45b74c9-n6995 | missing_or_stale_samples |
| `478e6142-caab-4c19-872b-267f7995422c` | pod_pending | sentinel-ai-sre | sentinel-frontend-67b67cbc66-tgjsq | missing_or_stale_samples |
| `7a10db63-c821-408e-afd8-8e36d25c84b4` | pod_pending | sentinel-ai-sre | sentinel-frontend-67b67cbc66-xqbv8 | missing_or_stale_samples |
| `85d62e15-d2bd-455d-9727-dca6c51dc836` | pod_succeeded | adcs-issuer | adcs-issuer-controller-manager-59c7fd8bc9-52xw7 | missing_or_stale_samples |
| `8ef506a9-3417-47ce-ad4b-be0e69866f91` | pod_succeeded | ai-platform | litellm-7cb8f57c86-7c4lr | missing_or_stale_samples |
| `bd2e4091-7d7e-4b81-a423-3d9ebfc2b52b` | pod_succeeded | argocd | argocd-application-controller-0 | missing_or_stale_samples |
| `4a7118d8-2b52-440a-b3cb-591d10915900` | pod_succeeded | argocd | argocd-applicationset-controller-88bc84cf9-b9v8f | missing_or_stale_samples |
| `1f12750d-9ae7-4fea-9309-feb83a72e1b7` | pod_succeeded | argocd | argocd-notifications-controller-679c94bc67-5hpwq | missing_or_stale_samples |
| `6c91bfb5-bad7-4c6f-922d-235e728cedee` | pod_succeeded | argocd | argocd-redis-7cb5868b6f-lc62h | missing_or_stale_samples |
| `fa4ee6e5-738e-4d1a-bdfc-85778bb40a31` | pod_succeeded | argocd | argocd-repo-server-569b7c448-dtfmh | missing_or_stale_samples |
| `dbc25019-7802-4809-8991-21a59b5a1d11` | pod_succeeded | argocd | argocd-server-7d8c5c4ff7-n4vmn | missing_or_stale_samples |
| `b7a7491c-47a3-4e8b-ae88-7f0a6ee70f98` | pod_succeeded | calico-system | calico-apiserver-6f69bdf878-vhxn8 | missing_or_stale_samples |
| `75805c37-be87-49a3-836d-c7a509aaab25` | pod_succeeded | calico-system | calico-apiserver-6f69bdf878-x2cbk | missing_or_stale_samples |
| `ed86cc8c-3680-4067-9686-53b989856119` | pod_succeeded | calico-system | calico-kube-controllers-7774858b4d-ckns4 | missing_or_stale_samples |
| `b87c1cc5-377b-40bf-baea-52c090aba219` | pod_succeeded | calico-system | calico-node-48xh2 | missing_or_stale_samples |
| `aba0f9f7-03ff-4caf-baad-20d872cc2044` | pod_succeeded | calico-system | calico-node-9qphd | missing_or_stale_samples |
| `ba0d2af1-2308-47f7-a576-125f9ea51117` | pod_succeeded | calico-system | calico-node-gzmfx | missing_or_stale_samples |
| `7df2c945-4b07-4095-bee6-ab6fdf961d31` | pod_succeeded | calico-system | calico-node-mrvcz | missing_or_stale_samples |
| `cf384257-7aed-4245-911f-c3d68367b99a` | pod_succeeded | calico-system | calico-node-nqgkq | missing_or_stale_samples |
| `1bebfb67-e3a1-477b-9b20-5347a56a529b` | pod_succeeded | calico-system | calico-node-tpvcq | missing_or_stale_samples |
| `a80133f0-0692-46bf-b772-8f2fc7a26c8f` | pod_succeeded | calico-system | calico-typha-6f578b48c8-5drch | missing_or_stale_samples |
| `f682db03-c179-44fb-a1e4-225f1ffbf9a8` | pod_succeeded | calico-system | calico-typha-6f578b48c8-8fgl8 | missing_or_stale_samples |
| `94d9757d-070c-43f1-9c63-a45ee0443585` | pod_succeeded | calico-system | calico-typha-6f578b48c8-9csx9 | missing_or_stale_samples |
| `4c555a8d-a583-43c9-94a0-bb2903b76c20` | pod_succeeded | calico-system | csi-node-driver-46vdq | missing_or_stale_samples |
| `bf52a34c-7746-498f-90c9-6dc679506954` | pod_succeeded | calico-system | csi-node-driver-757nm | missing_or_stale_samples |
| `98f686bd-fe5c-4226-9575-1ca78e2b710e` | pod_succeeded | calico-system | csi-node-driver-fz2td | missing_or_stale_samples |
| `ff93565a-bf34-460c-9550-e13af6a07f01` | pod_succeeded | calico-system | csi-node-driver-t2ljq | missing_or_stale_samples |
| `a671d751-db7d-4a30-a957-06359dd6449d` | pod_succeeded | calico-system | csi-node-driver-wv6l2 | missing_or_stale_samples |
| `3e6bc4ab-0105-46c6-ab21-4a35af58506c` | pod_succeeded | calico-system | csi-node-driver-zckfm | missing_or_stale_samples |
| `18df9ca6-26f4-4807-87ca-383bf468c6f5` | pod_succeeded | calico-system | goldmane-646fd87bdd-b4wb8 | missing_or_stale_samples |
| `90bbf3af-2ecb-4c85-b0fa-757238056163` | pod_succeeded | calico-system | whisker-fbbcc8d8b-bvsnn | missing_or_stale_samples |
| `693b193f-9aeb-4e5d-b869-16e9e89d6d6d` | pod_succeeded | cert-manager | cert-manager-cainjector-7996d59c89-c2cmg | missing_or_stale_samples |
| `44ca5cd1-53a1-4333-814b-de6129ac147f` | pod_succeeded | cert-manager | cert-manager-d55696cd6-5brqs | missing_or_stale_samples |
| `d823c247-f9fd-487c-b200-73012d3dfaec` | pod_succeeded | cert-manager | cert-manager-webhook-6565cc777d-ndgvb | missing_or_stale_samples |
| `953b7cd2-ad97-4d35-9998-63fad86f0a52` | pod_succeeded | clickhouse | clickhouse-0 | missing_or_stale_samples |
| `0b1227f8-9598-4155-b1e8-d4e48c5ffc6b` | pod_succeeded | clickhouse | clickhouse-1 | missing_or_stale_samples |
| `34278515-471a-4f21-b057-5fc223217bbf` | pod_succeeded | clickhouse | clickhouse-2 | missing_or_stale_samples |
| `42b5f75e-29af-4dba-9554-e40430d5d975` | pod_succeeded | clickhouse | clickhouse-keeper-0 | missing_or_stale_samples |
| `07446e27-e77e-4fc0-a124-c058075e6a7c` | pod_succeeded | clickhouse | clickhouse-keeper-1 | missing_or_stale_samples |
| `77b28df3-dd87-474c-8322-cbbc208492c0` | pod_succeeded | clickhouse | clickhouse-keeper-2 | missing_or_stale_samples |
| `377338f2-dd05-4ff0-92c0-d9df7767cf06` | pod_succeeded | cnpg-system | cnpg-cloudnative-pg-85cd47665c-p2lsv | missing_or_stale_samples |
| `4a580542-2b27-46bc-b5da-49a15d51df5a` | pod_succeeded | fathom-ai | fathom-ai-748bc975fc-2bwh9 | missing_or_stale_samples |
| `2978ba43-5d48-4e58-adf6-0d00128b22f4` | pod_succeeded | harbor | harbor-core-569858b5bf-j5njv | missing_or_stale_samples |
| `83fba9ea-1782-4fa1-b602-82d3a48d55b9` | pod_succeeded | harbor | harbor-jobservice-7d88fb79b-gm98w | missing_or_stale_samples |
| `2c107cf9-bf52-4f99-8c40-1fd0c5777f86` | pod_succeeded | harbor | harbor-portal-677b5d5455-8r6qk | missing_or_stale_samples |
| `6e27ae9f-0de1-4eb8-8cc5-db7f6f3f8e34` | pod_succeeded | harbor | harbor-redis-0 | missing_or_stale_samples |
| `37f19147-a050-4ca9-956a-7f2cf84cc934` | pod_succeeded | harbor | harbor-registry-6c44f7658-fg96z | missing_or_stale_samples |
| `386239f8-9a48-40a0-9b03-623949874ccf` | pod_succeeded | harbor | harbor-trivy-0 | missing_or_stale_samples |
| `ed238a27-b05a-4ff0-ac75-f78a26dbbdbe` | pod_succeeded | identity | keycloak-0 | missing_or_stale_samples |
| `f3dc7c3d-ad02-472e-8ed9-156b8b623d8a` | pod_succeeded | identity | keycloak-1 | missing_or_stale_samples |
| `a290cf2d-5916-48ac-b8e3-f2650cefe6ea` | pod_succeeded | kafka | kafka-combined-0 | missing_or_stale_samples |
| `33a5ab6a-8580-4e40-9311-2e640c8c11bf` | pod_succeeded | kafka | kafka-combined-1 | missing_or_stale_samples |
| `4071e09d-2831-4013-a78c-8c0954d6a192` | pod_succeeded | kafka | kafka-combined-2 | missing_or_stale_samples |
| `24a85ce4-dee8-40f2-ac05-dd1578cde7cb` | pod_succeeded | kafka | kafka-kafka-exporter-78d499f579-szn94 | missing_or_stale_samples |
| `c24d3ddc-eb40-458e-be7a-6b634e24c76d` | pod_succeeded | kafka | kafka-ui-55856df88d-fpljz | missing_or_stale_samples |
| `82755b3d-7ff2-4f56-8693-54429c561d16` | pod_succeeded | kafka | strimzi-cluster-operator-7c5cb8bd94-mkq72 | missing_or_stale_samples |
| `d6a91f3e-dbc8-4acc-9be7-03730a706d13` | pod_succeeded | kube-system | coredns-7d764666f9-9wtfj | missing_or_stale_samples |
| `8fab779c-3382-4327-9a37-7280c62eed6b` | pod_succeeded | kube-system | coredns-7d764666f9-svrqr | missing_or_stale_samples |
| `d9ed7f41-20fa-47a3-8f2b-6dbbfa6be352` | pod_succeeded | kube-system | etcd-k8s-master01 | missing_or_stale_samples |
| `5b2bcf2a-e794-4c5a-8fc6-15e228c4d5ca` | pod_succeeded | kube-system | etcd-k8s-master02 | missing_or_stale_samples |
| `d7e69be6-2955-480f-a7a5-001cbb1117a0` | pod_succeeded | kube-system | etcd-k8s-master03 | missing_or_stale_samples |
| `693cd5ca-33bd-4e24-8508-c2f03456a2db` | pod_succeeded | kube-system | kube-apiserver-k8s-master01 | missing_or_stale_samples |
| `eed1b07b-58df-4b22-8771-a1d8004bd940` | pod_succeeded | kube-system | kube-apiserver-k8s-master02 | missing_or_stale_samples |
| `e620e95d-efc7-4490-be74-e4b9881a0497` | pod_succeeded | kube-system | kube-apiserver-k8s-master03 | missing_or_stale_samples |
| `193cbe09-58bd-4ba9-bed1-8f870c14fdc1` | pod_succeeded | kube-system | kube-controller-manager-k8s-master01 | missing_or_stale_samples |
| `055481c5-620f-45da-b8b1-fe0c48ac31a8` | pod_succeeded | kube-system | kube-controller-manager-k8s-master02 | missing_or_stale_samples |
| `be302145-8de5-4488-b9c4-e2a39b2cbcef` | pod_succeeded | kube-system | kube-controller-manager-k8s-master03 | missing_or_stale_samples |
| `0600de86-1579-4fb9-b8d9-96a42aefd7c9` | pod_succeeded | kube-system | kube-proxy-bp6q9 | missing_or_stale_samples |
| `24e37fda-1f0d-4d69-8769-8d00fc4b4e0e` | pod_succeeded | kube-system | kube-proxy-cg7zg | missing_or_stale_samples |
| `e1e21533-e317-49ea-be1f-87666e2f87f3` | pod_succeeded | kube-system | kube-proxy-hcd5b | missing_or_stale_samples |
| `5290a024-c082-4cea-b696-db282a2cb3d6` | pod_succeeded | kube-system | kube-proxy-qjwxs | missing_or_stale_samples |
| `62f6bb96-8e18-4c74-8c4a-501d426653b6` | pod_succeeded | kube-system | kube-proxy-sbx45 | missing_or_stale_samples |
| `8ad3959c-79ca-42de-a059-312ad994d1d6` | pod_succeeded | kube-system | kube-proxy-wvpfg | missing_or_stale_samples |
| `e6bd9c6a-f7f0-4ae0-ab58-a299dccc5672` | pod_succeeded | kube-system | kube-scheduler-k8s-master01 | missing_or_stale_samples |
| `078dde1e-fd41-4309-9049-d0d2dd7f7121` | pod_succeeded | kube-system | kube-scheduler-k8s-master02 | missing_or_stale_samples |
| `d9487c28-69c4-40db-abfc-e81c5820a531` | pod_succeeded | kube-system | kube-scheduler-k8s-master03 | missing_or_stale_samples |
| `b563d7b1-75af-4852-a64d-631025e72b7b` | pod_succeeded | kube-system | kube-vip-k8s-master01 | missing_or_stale_samples |
| `c3de7d7c-015b-4000-933b-04a898676a5c` | pod_succeeded | kube-system | kube-vip-k8s-master02 | missing_or_stale_samples |
| `b340a7d1-780f-4477-a05a-963beba41b0c` | pod_succeeded | kube-system | kube-vip-k8s-master03 | missing_or_stale_samples |
| `3d48c152-ef2c-4b33-9f34-28800eae406d` | pod_succeeded | kube-system | metrics-server-67cbccccd9-bbzd6 | missing_or_stale_samples |
| `3bdbebc3-dd81-4b40-ab73-de9aa0aabe76` | pod_succeeded | logging | alloy-6f7994cc59-xmzlv | missing_or_stale_samples |
| `3aa8713f-f3fa-411b-85a1-63a3aafe5083` | pod_succeeded | logging | fluent-bit-h9pq4 | missing_or_stale_samples |
| `26d1d08d-3c9a-4a33-90eb-4d72e96b7856` | pod_succeeded | logging | fluent-bit-s9sk7 | missing_or_stale_samples |
| `16920eb2-edcc-4547-b823-d4a9b02d989d` | pod_succeeded | logging | fluent-bit-tcqdd | missing_or_stale_samples |
| `9a0dcf9b-5dad-4ab1-b0ae-1c7debc1bb86` | pod_succeeded | logging | loki-0 | missing_or_stale_samples |
| `2457cb5f-feca-4291-93a2-f4b10ad3c6dd` | pod_succeeded | logging | loki-canary-b84c55dc7-btr6n | missing_or_stale_samples |
| `8e6a700e-3447-4fab-970b-b6a9af806cb3` | pod_succeeded | longhorn-system | csi-attacher-5f84f466bb-28k9h | missing_or_stale_samples |
| `c64859bd-ec6a-4c40-bb34-7b86f96838ab` | pod_succeeded | longhorn-system | csi-attacher-5f84f466bb-2td2q | missing_or_stale_samples |
| `c708f3d1-a2a4-4eb9-8a8c-cb51bb840606` | pod_succeeded | longhorn-system | csi-attacher-5f84f466bb-vdsf4 | missing_or_stale_samples |
| `38d39d62-7a13-450f-b167-e7785bef16d4` | pod_succeeded | longhorn-system | csi-provisioner-6556fc986-4ggz5 | missing_or_stale_samples |
| `ef26b3f6-e9ff-41f8-bceb-e43377946647` | pod_succeeded | longhorn-system | csi-provisioner-6556fc986-dnkb8 | missing_or_stale_samples |
| `4582cccf-9b57-4192-b132-06c055244bef` | pod_succeeded | longhorn-system | csi-provisioner-6556fc986-gr246 | missing_or_stale_samples |
| `b4ed8b6e-869c-4445-90c1-826697c8367a` | pod_succeeded | longhorn-system | csi-resizer-5999cc86b4-dcjqv | missing_or_stale_samples |
| `042bdc73-8cc1-4285-b396-ba868b56c9ba` | pod_succeeded | longhorn-system | csi-resizer-5999cc86b4-tjh4h | missing_or_stale_samples |
| `20de9156-0d7b-432b-ba91-b7f8c8f5632c` | pod_succeeded | longhorn-system | csi-resizer-5999cc86b4-x8nkj | missing_or_stale_samples |
| `45474189-22c7-48a3-8f9d-1472595e9232` | pod_succeeded | longhorn-system | csi-snapshotter-8f78c9c6-hr6vw | missing_or_stale_samples |
| `f8cd8b8f-3f82-4ed9-8f2d-4a4749bcd93a` | pod_succeeded | longhorn-system | csi-snapshotter-8f78c9c6-hw7j2 | missing_or_stale_samples |
| `3df6502a-b830-4176-987e-744addab34c2` | pod_succeeded | longhorn-system | csi-snapshotter-8f78c9c6-rw2mq | missing_or_stale_samples |
| `b42bc4d5-909d-4195-bb43-a7212853b7fc` | pod_succeeded | longhorn-system | engine-image-ei-493e04e7-76z2r | missing_or_stale_samples |
| `97a96656-44d7-4a46-99de-57a0727186d1` | pod_succeeded | longhorn-system | engine-image-ei-493e04e7-b2zb7 | missing_or_stale_samples |
| `e26dd65b-16fe-41ab-bf2a-eb2334367f8a` | pod_succeeded | longhorn-system | engine-image-ei-493e04e7-bkbhp | missing_or_stale_samples |
| `71315424-e12d-4368-aca9-9c56e9512de6` | pod_succeeded | longhorn-system | instance-manager-1e303d6bae6c77acd62bf8299db6bb82 | missing_or_stale_samples |
| `42d5b8e1-2c15-4aa8-b6f2-d142a66ae792` | pod_succeeded | longhorn-system | instance-manager-5f7710522e9b0413393cb882b256db0b | missing_or_stale_samples |
| `2cdc649e-6f0b-4159-a589-10b2b14b6c51` | pod_succeeded | longhorn-system | instance-manager-ae95653c8ce25a31c3338f38f86532c2 | missing_or_stale_samples |
| `f9fb7d96-816d-4be4-a04b-bcb6849d918d` | pod_succeeded | longhorn-system | longhorn-csi-plugin-kfdlm | missing_or_stale_samples |
| `eb011455-a296-4c5a-bff0-d3c814f5e395` | pod_succeeded | longhorn-system | longhorn-csi-plugin-p5fh4 | missing_or_stale_samples |
| `ee21ef6d-c7d3-465c-9c5d-f696bab4e1c2` | pod_succeeded | longhorn-system | longhorn-csi-plugin-q52cj | missing_or_stale_samples |
| `60e7bf35-b79a-4e1e-aea4-c4f45f95a9e1` | pod_succeeded | longhorn-system | longhorn-driver-deployer-8564c6f9-gmx2n | missing_or_stale_samples |
| `d1394b4c-3c17-4484-b7dc-264b122c87af` | pod_succeeded | longhorn-system | longhorn-manager-9hxm8 | missing_or_stale_samples |
| `153565ec-a708-4219-b657-a90a062eb4a8` | pod_succeeded | longhorn-system | longhorn-manager-h9r7c | missing_or_stale_samples |
| `b05758de-0ca3-4bce-bebf-109afb7cd25f` | pod_succeeded | longhorn-system | longhorn-manager-znhxz | missing_or_stale_samples |
| `9bb060a9-75f4-4292-aa2b-2bb3c5af0e5c` | pod_succeeded | longhorn-system | longhorn-ui-5894949d6c-gms8b | missing_or_stale_samples |
| `ab0df032-b98f-4f8c-a71a-49421ed18ffc` | pod_succeeded | longhorn-system | longhorn-ui-5894949d6c-h9cjn | missing_or_stale_samples |
| `8974ca5c-7e21-4045-a57f-1ec823a166f1` | pod_succeeded | metallb-system | controller-867646bb46-kn2p9 | missing_or_stale_samples |
| `bccb9247-6cd8-46ac-ab3a-10f14adfdd9f` | pod_succeeded | metallb-system | speaker-8nn9h | missing_or_stale_samples |
| `eb930735-6435-41ff-ad6b-10df79c5ee11` | pod_succeeded | metallb-system | speaker-mc6dp | missing_or_stale_samples |
| `e09785a7-1aa1-493d-b766-ad046dec6cc9` | pod_succeeded | metallb-system | speaker-p8xq7 | missing_or_stale_samples |
| `d4ae2509-c42a-41d9-a0ba-070fd15d51a6` | pod_succeeded | metallb-system | speaker-q25sx | missing_or_stale_samples |
| `783aab61-f01a-4c29-b89b-ebb306310550` | pod_succeeded | metallb-system | speaker-r2zmx | missing_or_stale_samples |
| `02d31b01-feb3-4943-84b8-93519e0de5d7` | pod_succeeded | metallb-system | speaker-r8xms | missing_or_stale_samples |
| `6ad4d6d3-c1ac-46fc-8055-f0af4ed12b27` | pod_succeeded | minio | minio-bb5d88c98-jwvjz | missing_or_stale_samples |
| `ad6d8f88-c8ea-4b25-b448-6b897b4e662c` | pod_succeeded | monitoring | alertmanager-monitoring-kube-prometheus-alertmanager-0 | missing_or_stale_samples |
| `378f0757-7f87-465e-a824-97d1b9b8bc72` | pod_succeeded | monitoring | monitoring-grafana-74c9f546cd-jxpqz | missing_or_stale_samples |
| `d16ab120-c78f-4ffe-b48c-d8cb179f9608` | pod_succeeded | monitoring | monitoring-kube-prometheus-operator-76bd877889-tdlh8 | missing_or_stale_samples |
| `d250b3c4-1a87-4d4e-be99-5836fd69f059` | pod_succeeded | monitoring | monitoring-kube-state-metrics-6cbbf66fff-srb8c | missing_or_stale_samples |
| `5d392d53-20df-4e3a-b019-2ed5af317535` | pod_succeeded | monitoring | monitoring-prometheus-node-exporter-22v6l | missing_or_stale_samples |
| `3a010fef-3250-41e9-b016-73726c847143` | pod_succeeded | monitoring | monitoring-prometheus-node-exporter-2fjfn | missing_or_stale_samples |
| `d0873c0c-4e90-4328-a47d-cf2bc7b77061` | pod_succeeded | monitoring | monitoring-prometheus-node-exporter-bxlvk | missing_or_stale_samples |
| `e5cd0670-ada9-4135-b5fe-07ce461b2862` | pod_succeeded | monitoring | monitoring-prometheus-node-exporter-fks6x | missing_or_stale_samples |
| `f29470ac-3fb1-425f-8ac8-6879acb36f84` | pod_succeeded | monitoring | monitoring-prometheus-node-exporter-gzl9k | missing_or_stale_samples |
| `fafd00da-e0b8-46a9-ae1c-1565a6f4fd78` | pod_succeeded | monitoring | monitoring-prometheus-node-exporter-kx6rl | missing_or_stale_samples |
| `bd49242f-413d-4da7-a39e-4896bf95ddf3` | pod_succeeded | monitoring | prometheus-monitoring-kube-prometheus-prometheus-0 | missing_or_stale_samples |
| `f5d924e4-8c06-4732-bd0e-c7fb0088ab5d` | pod_succeeded | opensearch | opensearch-cluster-master-0 | missing_or_stale_samples |
| `828b1085-d4f5-426b-9e0a-cda83debdb68` | pod_succeeded | opensearch | opensearch-cluster-master-1 | missing_or_stale_samples |
| `526c03e6-1f52-459e-bbad-87dbba340c6f` | pod_succeeded | opensearch | opensearch-cluster-master-2 | missing_or_stale_samples |
| `d1e784e4-5d69-4116-b08e-754bd832b2f5` | pod_succeeded | opensearch | opensearch-dashboards-867f7f9c9b-xcc95 | missing_or_stale_samples |
| `73118da3-4207-45c1-84b5-91e42b6b7443` | pod_succeeded | postgresql | postgresql-cluster-1 | missing_or_stale_samples |
| `f08ad0cc-7f4c-484a-9f17-39f74f5ff997` | pod_succeeded | postgresql | postgresql-cluster-2 | missing_or_stale_samples |
| `34288751-aaa5-472a-b4e3-b8ac9377eee8` | pod_succeeded | postgresql | postgresql-cluster-3 | missing_or_stale_samples |
| `c8f3bc03-4011-40ba-91ff-0346afc0ccd3` | pod_succeeded | redis | redis-0 | missing_or_stale_samples |
| `7a16886b-2f53-4d5e-8d89-0c839de51878` | pod_succeeded | redis | redis-1 | missing_or_stale_samples |
| `e7b9a0f0-8714-494c-89df-0e8c42d4bcfd` | pod_succeeded | redis | redis-2 | missing_or_stale_samples |
| `f8c114d0-e5e8-47a2-81c2-bdc1d60e5560` | pod_succeeded | redis | redis-exporter-69944978b5-8vw57 | missing_or_stale_samples |
| `b9391f66-4f2c-4950-8014-bf1b43103ce8` | pod_succeeded | redis | redisinsight-6b6748b656-gkpqz | missing_or_stale_samples |
| `795db3d4-331e-45fc-b720-4ec4d4eaafa4` | pod_succeeded | sentinel-ai-sre | sentinel-5dc45b74c9-n6995 | missing_or_stale_samples |
| `588e7df9-f8ac-40c8-9b79-9ae210c5a6ff` | pod_succeeded | sentinel-ai-sre | sentinel-auth-gateway-96f5dc85d-fbdkr | missing_or_stale_samples |
| `37cafc81-fa90-408e-a16d-a2b807829a7d` | pod_succeeded | sentinel-ai-sre | sentinel-auth-gateway-96f5dc85d-mjctg | missing_or_stale_samples |
| `0850e823-dab8-4988-bd92-d0c693d84ced` | pod_succeeded | sentinel-ai-sre | sentinel-frontend-67b67cbc66-tgjsq | missing_or_stale_samples |
| `96b744b5-caf7-480b-9285-9382780b3205` | pod_succeeded | sentinel-ai-sre | sentinel-frontend-67b67cbc66-xqbv8 | missing_or_stale_samples |
| `55acfda0-28fa-4245-8f0a-081a836bd32e` | pod_succeeded | tigera-operator | tigera-operator-7fc95779c7-sz8rf | missing_or_stale_samples |
| `8bc0a24f-f63e-4792-92e4-994c004cd49c` | pod_succeeded | traefik | traefik-jxppk | missing_or_stale_samples |
| `bb6956ab-eb34-451c-af06-48ad893baaf5` | pod_succeeded | traefik | traefik-mvw78 | missing_or_stale_samples |
| `1015e4ac-2142-4cb4-bb7d-194df5f98976` | pod_succeeded | traefik | traefik-tb54x | missing_or_stale_samples |
| `3cbd017e-6137-470b-957d-d08ed03d5a79` | pod_succeeded | uptime-kuma | uptime-kuma-559777bcc7-wj5d4 | missing_or_stale_samples |
| `cb49419e-bd5d-4686-bd80-1e409d4b08c5` | pod_succeeded | vault | vault-0 | missing_or_stale_samples |
| `c3e4c760-4821-4a3c-957d-67c34c63f15f` | pod_succeeded | vault | vault-1 | missing_or_stale_samples |
| `9dbf63de-ff60-4322-8573-af4001372eb2` | pod_succeeded | vault | vault-2 | missing_or_stale_samples |
| `7fae603f-d677-4ce7-ac71-f3df268d9b5d` | pod_succeeded | velero | node-agent-5x5g6 | missing_or_stale_samples |
| `62d6156a-2272-48cf-8dd6-fbb04be1faa2` | pod_succeeded | velero | node-agent-bwsj5 | missing_or_stale_samples |
| `4f0f5f6a-da3c-4a25-9c32-a19ba979a151` | pod_succeeded | velero | node-agent-j9p4s | missing_or_stale_samples |
| `cb0047d7-2a49-438f-b443-042a7a321a71` | pod_succeeded | velero | velero-598d9895d6-x6xdc | missing_or_stale_samples |
