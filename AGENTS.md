# Sentinel engineering guidance

Use strict TypeScript in the frontend. Keep the React console at the repository root and the existing FastAPI service in `backend/`. Do not create a second detector, incident store or LiteLLM client.

Page components consume service contracts. Demo telemetry and simulated intelligence remain in `src/services/mock` for local demonstration. Live backend mode uses the existing `/api/v1` APIs through same-origin adapters. Default configuration keeps `SERVICE_MODE` as `demo` and `LIVE_API_ENABLED` as `false`. The OIDC gateway in `gateway/` is implemented but not activated. The `/login` route starts provider-independent SSO and does not store tokens in browser storage. Incident, anomaly and stored RCA surfaces may read live backend data only in explicit live mode. Do not connect dashboards, Explorer or alerts to live backend data until a later approved phase.

Do not store API tokens, database URLs, kubeconfigs or model keys in browser storage or frontend bundles. The backend bearer token stays in server-side proxy or secret configuration. A shared bearer token must not grant unauthenticated browser access.

Infrastructure access remains read-only. Do not add autonomous remediation or execute model recommendations. Human approval is required before any future executor.

External model calls are allowed only from `backend/` through the configured LiteLLM gateway, with the existing evidence, budget and redaction controls. Do not add frontend model calls. An approved evaluation-only exception allows the local Cursor SDK adapter in `backend/sentinel/evaluation_cursor.py` to call hosted models for synthetic RCA evaluation. That adapter must keep tools, MCP, skills, repository context and infrastructure access disabled, must stay out of production Investigator and LiteLLM configuration, and must not run unless `SENTINEL_EVAL_CURSOR=1` and `SENTINEL_EVAL_CURSOR_APPROVE=1`. A lab-only Grok investigation path may reuse the same isolation rules when `SENTINEL_LAB_GROK_ENABLED=true`. LiteLLM and Gemini Flash-Lite remain configurable alternatives. Live investigation writes stay disabled until separately approved.

Keep incident, alert and evidence scenarios internally consistent in demo mode. Preserve backend UUIDs, `open|resolved|retired` lifecycle states and RCA evidence provenance. Do not mix demo incident IDs with backend incident IDs. Dashboard JSON imports must be validated before persistence.

Never silently fall back to simulated data when a live request fails.

Use CSS custom properties for both themes. Preserve compact enterprise layouts and accessible labels.

Validate changes with the risk-based strategy in `docs/SENTINEL_ENGINEERING_STANDARDS.md`. Frontend-only changes require `npm run build`, `npm run test`, relevant gateway tests and `npm run test:e2e`. Backend changes require the relevant backend regression tests from `backend/`. Collector changes also require the extended cache-compaction simulation. Full regression suites remain mandatory for major releases. Live cluster checks require explicit authorisation. Do not deploy unless the user explicitly requests it.
