# Kubernetes resource inventory

**Date:** 24 December 2026  
**Status:** Implemented locally. `SENTINEL_INVENTORY_QUERY_ENABLED` remains false. No live cluster reads were issued from this workstation.

## Design

The inventory reuses `KubernetesEvidence.get`. It does not add a second Kubernetes client. Browsers call `GET /api/v1/inventory` with an optional allowlisted `kind`, `namespace` and `name`. They cannot supply API paths, URLs or credentials.

Supported kinds: nodes, namespaces, pods, deployments, statefulsets, daemonsets, jobs, cronjobs, services, persistentvolumes, persistentvolumeclaims and events.

| Control | Value |
| --- | --- |
| List limit | 200 per kind |
| Sensitive labels and annotations | redacted |
| Secret and ConfigMap contents | not collected |
| Relationships | pod to namespace, node, owner workload and matching Service selector |
| Flag | backend and gateway `inventory_query_enabled` default false |

When the flag is enabled, existing investigation correlation attaches the same relationship summary. The live incident page shows node, workload and service relationships, or a labelled unavailable state. Demonstration inventory is not mixed in.

The prepared investigator ClusterRole now includes `namespaces` get and list. That manifest is not applied.

## Validation

- Backend: 243 tests, 4 skipped
- Gateway: 15 tests
- Frontend unit tests: 92
- `npm run build`: succeeded
- Command Centre e2e: 2 passed

Activation requires `SENTINEL_INVENTORY_QUERY_ENABLED=true` on backend and gateway, plus the prepared RBAC change, after deployment approval.
