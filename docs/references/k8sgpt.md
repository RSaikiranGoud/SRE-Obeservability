# K8sGPT architectural reference

- URL: https://github.com/k8sgpt-ai/k8sgpt
- Reviewed commit: `6137b363e54a8ffbd6b23f0fe0622e41e7489370`
- Licence: Apache-2.0
- Review date: 23 December 2026
- Mode: README only. No binary install, operator install, or cluster analyze.

## What it is

K8sGPT is a Go CLI/operator that runs Kubernetes analyzers (Pod, Service, Deployment, Ingress, PVC, Node, events, and optional Gateway/HTTPRoute/NetworkPolicy analyzers). `--explain` sends findings to an LLM. `--anonymize` masks identifying data before the model call.

## Patterns relevant to Sentinel

- Deterministic analyzers first; LLM explanation second
- Resource-kind coverage as a checklist for investigation context: pods, workloads, services, ingress/HTTPRoute, storage, nodes
- Anonymize or redact before model calls
- JSON output for machine-readable findings

Sentinel already implements related read-only investigation in `backend/sentinel/kubernetes.py`, `workload_investigation.py` and `resource_discovery.py`. Extend those analyzers. Do not embed K8sGPT.

## Patterns Sentinel must not import

- The K8sGPT binary, operator, or in-cluster continuous scanner
- Direct model calls from a new analyzer service
- Mutation or auto-fix
- Unmasked event/log text in model prompts (Sentinel currently sends numeric evidence and a redacted workload contract)
