# Fault-testing namespace design

**Date:** 25 December 2026  
**Status:** Design and manifests prepared. The namespace is not created. No faults are injected.

## Intent

A later approved stage needs an isolated namespace for controlled failure injection. Production and shared lab workloads stay untouched.

## Namespace controls

- Name: `sentinel-fault-lab`
- Labels: `sentinel.aurowise.com/purpose=fault-testing`, restricted Pod Security enforce/audit/warn
- ResourceQuota: 1 CPU request, 1Gi memory request, 2 CPU / 2Gi limits, 12 pods, 0 PVCs, 0 Secrets
- LimitRange: default 10m/16Mi, container max 500m/256Mi
- NetworkPolicy: default deny, DNS, intra-namespace, Prometheus scrape from `monitoring`
- Dedicated ServiceAccount with token automount off
- No production selectors, shared databases or monitoring write access
- No privileged pods or host mounts

Prepared files: `k8s/sentinel-fault-lab.prepared.yaml` and `k8s/sentinel-fault-lab-workloads.prepared.yaml`.

## Allowed later experiments

Only after deployment approval:

- Healthy control
- OOMKilled
- CrashLoopBackOff
- CPU throttling
- Pending unschedulable pods
- Invalid image references
- Failed readiness probes
- Missing application dependencies
- Application latency / readiness timeout
- Cascading service failure

## Resource requirements

One scenario plus the healthy control fits inside the quota. Apply scenarios sequentially. CPU throttling uses a 20m limit and does not stress nodes. Pending uses a node selector that matches no node.

## Cleanup

Delete the scenario objects, wait for incident lifecycle observation, then delete the namespace. Do not clean up by modifying other namespaces.

## Prohibited

- Creating the namespace without approval
- Injecting faults without approval
- Touching Active Directory, Keycloak, Harbor, CNPG or LiteLLM
- Node failure simulation
- Running destructive tests against the live estate
- Autonomous remediation
