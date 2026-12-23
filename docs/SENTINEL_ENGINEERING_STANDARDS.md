# Sentinel engineering standards

**Date:** 23 December 2026  
**Status:** approved  
**Applies to:** Integration Phase 1 and later backend work after approval

These standards sit beside `AGENTS.md`, `backend/AGENTS.md` and `.cursor/skills/sentinel-ui/SKILL.md`. If a third-party skill disagrees, Sentinel architecture wins.

## Authority and scope

1. Existing Sentinel architecture is authoritative.
2. Do not import HolmesGPT, Aurora, K8sGPT, Robusta or Aurora Lab applications.
3. Do not introduce LangGraph, additional databases, or new frameworks without architectural approval.
4. Do not modify production infrastructure, apply manifests, or deploy without explicit authorisation.
5. Keep infrastructure investigation read-only.
6. Preserve the Sentinel UI skill and the completed UI programme.

## Frontend

- Strict TypeScript. Page components consume service contracts.
- Deterministic telemetry and simulated intelligence stay in `src/services/mock` until an approved live switch.
- CSS custom properties, compact enterprise layout, accessible labels.
- Dashboard JSON imports are validated before persistence.
- Simulated results stay marked. No silent demo fallback on live errors.
- Do not store secrets in browser storage.
- Validate with `npm run build`, `npm run test` and `npm run test:e2e`.

## Backend

- Extend `backend/sentinel/`. Do not add a second API.
- Keep PromQL server-owned. Reject client queries, commands and endpoint overrides.
- One process, one replica, Recreate. Scan interval five minutes and seven-day baseline unless a task changes them.
- Pydantic validates untrusted boundaries. `Diagnosis` forbids extra fields.
- Tests remain unittest: `python -m unittest discover -s tests -q` from `backend/`.
- PostgreSQL integration tests use a disposable database. Never the live Sentinel database.

## Data

- Use the existing CNPG cluster and Sentinel-owned tables.
- Parameterized SQL. Preserve incident audit and investigation history.
- SQLite remains the local adapter.
- Schema expansion, pooling, retention and RLS need approval.

## Observability and detection

- Backend collector budgets, TLS verification and redirect refusal stay in force.
- Frontend live Prometheus remains the six-query nginx allowlist until a later phase.
- Detectors stay deterministic. Telemetry gaps are findings.
- Do not reconfigure shared Prometheus, Thanos, Loki or Alertmanager during feature work.

## AI investigation and evaluation

- Investigation is advisory. `executed_actions` stays empty.
- Model input stays numeric and redacted. Evidence refs must match supplied paths.
- Deterministic fallback remains when the model is absent or invalid.
- Evaluate with fixture scenarios in the existing test suites.
- HolmesGPT / Aurora Lab contribute required findings, wrong answers and published misses, not their runners.
- No live model calls in unit tests. No frontend model calls.

## Security

- `SENTINEL_API_TOKEN` stays server-side.
- A shared bearer token must not grant unauthenticated browser access.
- nginx `/api/v1` access is allowlisted. Authn/authz happens before the proxy uses the backend token.
- RBAC stays get/list. NetworkPolicy stays least privilege. Frontend pod labels and backend ingress selectors must be reconciled without opening the API to every pod.
- Review credential serialization on settings, Pydantic models and logs.
- Do not execute third-party setup scripts. Do not open credential-bearing files under `backend/artifacts/`.

## Kubernetes and remediation

- Investigation uses GET/list only.
- Recommendations are operator proposals.
- No executor, self-healing or auto-remediation until a later approved design with authz, audit and deny-by-default commands.

## Skills

- Load Sentinel custom skills for architecture, backend, database, observability, detection, investigation, evaluation, security, Kubernetes and remediation.
- Load installed third-party skills only with their `SENTINEL.md` overlay.
- Do not load rejected catalogue skills for Sentinel work.

## Phase 1 gate

Do not start Integration Phase 1 implementation until this skill pack is approved. Phase 1 still must not switch pages to live backend mode, add model calls, or deploy.
