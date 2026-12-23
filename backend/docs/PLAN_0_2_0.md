# Sentinel v0.2.0 implementation plan

The v0.2.0 brief expands the in-progress v0.1.2 investigation work. Reuse the existing collector, detectors, Kubernetes adapter, model transport, incident store and authentication; preserve v0.1.1 Calico retirement unchanged.

1. Collect selected container failure state, command/image, scoped events, opt-in previous logs and failure-window metrics. Derive deterministic exit/OOM/probe/configuration/image/dependency facts before model inference.
2. Add a bounded GET-only resource discovery graph for ownership, workload children, node/storage references and applicable service/routing dependencies. Distinguish unavailable discovery from confirmed authoritative object absence; standalone Pods need no Service/Ingress.
3. Add scenario-selected collectors, sanitized evidence packages, shared request caching, explicit unavailable data, timeouts/request limits, and an enum-only second evidence pass within the existing model-call budget.
4. Produce timestamp/resource-referenced RCA reports with confirmed/probable/insufficient status, evidence-gated recommendations and verification steps. Keep old diagnosis fields for compatibility.
5. Add an idempotent investigation-revision table in the dedicated Sentinel database, preserve all old incidents/audits, expose authenticated investigation detail/manual-investigation endpoints, and retain stable identities and retirement handling.
6. Add minimal read-only RBAC templates and namespace opt-in log access. No Secret contents, exec, workload mutations, public exposure or deployment.
7. Execute scenario tests and regression suite; replay the existing crashloop-demo using real read-only sources into an isolated local store. Capture evidence-backed output, limitations, migration/build/rollback documentation before asking for deployment approval.

The existing five-minute scan cadence, seven-day baseline and LiteLLM provider/key/model settings stay unchanged. Unknown history, missing logs/metrics and untested connectivity remain explicit uncertainties.
