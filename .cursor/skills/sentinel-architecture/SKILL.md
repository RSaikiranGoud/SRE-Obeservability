---
name: sentinel-architecture
description: Authoritative Aurowise Sentinel architecture for frontend, backend, data flow and integration boundaries. Use when changing system design, connecting the React console to the FastAPI service, adding services, or deciding whether a third-party pattern may be adopted.
---

# Sentinel architecture

Existing Sentinel architecture is authoritative. Third-party SRE products are references only. Notes and commits: `docs/references/`.

## System

| Process | Role | Source of truth |
| --- | --- | --- |
| React SPA | Dashboards, explorer, alerts, incidents, Copilot UI | `src/`, `src/services/contracts` |
| nginx frontend | Static UI, live Prometheus allowlist | `k8s/deployment.yaml`, `nginx.conf` |
| FastAPI backend | Read-only scan, detect, persist, investigate | `backend/sentinel/` |
| CNPG Postgres | Sentinel incidents, audit, investigations | existing cluster, database `sentinel` |
| Prometheus/Thanos | Metrics | server-owned `QUERIES` in `backend/sentinel/prometheus.py` |
| LiteLLM | Optional advisory diagnosis | `backend/sentinel/investigation.py` |

Frontend mock telemetry stays in `src/services/mock`. Page components consume service contracts. Simulated results stay marked.

## Integration rules

- Keep frontend and backend processes separate.
- Same-origin proxy for `/api/v1/*`. Never put `SENTINEL_API_TOKEN` in the browser.
- A shared bearer token must not grant unauthenticated browser access.
- Adapt UI contracts to existing backend APIs. Do not build a second detector, incident store or AI engine.
- Preserve `/api/telemetry/live` and the current dashboard, explorer and Copilot demo paths until a later approved phase switches them.
- No silent demo fallback when a live backend call fails.

## Forbidden without architectural approval

- LangGraph, Pydantic AI, Flask, Celery, Memgraph, Redis, Vault, Supabase, Logfire
- Additional databases or a replacement CNPG cluster
- New frameworks, Helm packaging, or imported HolmesGPT / Aurora / K8sGPT / Robusta applications
- Autonomous remediation or cluster mutation
- External model calls from the frontend
- Production investigation through any provider other than the configured LiteLLM gateway

## Evaluation-only exception

Phase 3B.4 approved a local Cursor SDK adapter for synthetic RCA evaluation. It is not a production investigation provider. Keep `cursor-sdk` optional, require explicit execution approval, disable tools and repository context, and leave Investigator and LiteLLM unchanged.

## Read next

- Backend: `.cursor/skills/sentinel-backend-development/SKILL.md`
- Security: `.cursor/skills/sentinel-security/SKILL.md`
- UI: `.cursor/skills/sentinel-ui/SKILL.md`
- Assessment: `docs/SENTINEL_BACKEND_INTEGRATION_ASSESSMENT.md`
