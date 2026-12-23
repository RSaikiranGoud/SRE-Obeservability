---
name: sentinel-ai-investigation
description: Maintain Sentinel read-only AI and deterministic investigation. Use when changing RCA, LiteLLM prompts, Diagnosis schema, evidence collection, Copilot investigation context, or investigation APIs.
---

# Sentinel AI investigation

Investigation explains an existing incident. It does not execute changes.

## Current flow

1. Deterministic detectors open or update an incident.
2. Kubernetes GET context is collected within budget (`kubernetes.py`, `resource_discovery.py`, `scenario_collectors.py`).
3. Optional LiteLLM call with Pydantic `Diagnosis` (`extra="forbid"`).
4. Fallback playbooks if the model is absent, over budget, invalid or unsafe.
5. `rca.py` assembles `confirmed` / `probable` / `insufficient_evidence`.
6. Model output is `unverified_advisory`. `executed_actions` is always empty.

## Evidence rules

- Model input is numeric evidence plus a redacted workload contract. Do not pass raw Pod objects, env values, labels, secrets or arbitrary log text.
- Evidence refs must match supplied paths.
- At most one approved second evidence pass.
- Previous logs and Loki stay opt-in.
- LLM severity cannot overwrite detector severity.

## HolmesGPT / K8sGPT ideas that fit

- Read-only tools, bounded output, analyzers before explanation, redact before the model.

## Ideas that do not fit

- LangGraph agent swarms, shell tools, kubeconfig upload, free-form cluster mutation
- Frontend Copilot calling a model directly
- Treating advisory recommendations as completed actions

Frontend Copilot remains simulated until an approved integration maps backend investigations into the UI. Mark `SIMULATED` vs `VERIFIED`.

Reference notes: `docs/references/holmesgpt.md`, `docs/references/k8sgpt.md`.
