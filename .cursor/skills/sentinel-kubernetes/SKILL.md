---
name: sentinel-kubernetes
description: Investigate Kubernetes for Sentinel using read-only APIs and existing manifests. Use when changing Kubernetes clients, RBAC, NetworkPolicy, deployment templates, workload RCA, or resource discovery.
---

# Sentinel Kubernetes

Infrastructure investigation stays read-only. Do not access a live cluster unless the user authorises a specific read. Do not apply manifests or run third-party installers.

## Current access

- Backend client: GET/list in `backend/sentinel/kubernetes.py` and `resource_discovery.py`
- RBAC: `backend/deploy/rbac.yaml` and `backend/deploy/v0.2.0/rca-read-rbac.yaml`
- ServiceAccount token automount is off on frontend and backend templates
- Workload RCA: `backend/sentinel/workload_investigation.py`
- Frontend has no Kubernetes client

## Investigation coverage

Use existing collectors for pods, events, owners, Services, EndpointSlices, Ingress, HTTPRoute, storage and rollout history. K8sGPT analyzer names are a coverage checklist only (`docs/references/k8sgpt.md`).

## Manifest rules

- Keep frontend and backend Deployments separate
- Backend remains one replica, Recreate, ClusterIP 8000
- NetworkPolicy changes are prepared in Git and applied only with authorisation
- Do not introduce Helm, an operator, Gatekeeper, Istio or a second scanner without architectural approval
- Pin images by digest where the current manifests already do

## Do not

- `kubectl apply`, `delete`, `exec`, `scale` or `rollout` as part of investigation
- Broaden RBAC to secrets, write verbs or impersonation
- Collect unbounded logs
- Treat demo Kubernetes text in `src/services/mock` as live cluster state
