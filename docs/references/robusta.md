# Robusta architectural reference

- URL: https://github.com/robusta-dev/robusta
- Reviewed commit: `9b291137ec2f0cd4d96a31008c699a9572bb50de`
- Licence: MIT
- Review date: 23 December 2026
- Mode: README only. No Helm install, no Robusta UI account, no playbook execution.

## What it is

Robusta Classic enriches Prometheus/Alertmanager alerts with Kubernetes context (logs, graphs, grouping, routing). Optional HolmesGPT analysis and self-healing playbooks can run after enrichment.

## Patterns relevant to Sentinel

- Alert enrichment: attach pod status, events and related metrics to an incident
- Change correlation: relate a failure to a recent rollout when evidence supports it
- Grouping and noise reduction as a later incident-management concern

Sentinel investigation already collects Kubernetes GET context for new or escalated incidents. Frontend alerts are still mock/Alertmanager-disconnected.

## Patterns Sentinel must not import

- Robusta runner, Helm chart, or sinks
- Self-healing / auto-remediation playbooks
- Unrestricted log collection (Sentinel log signals default off)
- A second Alertmanager processor without architectural approval
