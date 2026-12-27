# Sentinel handoff for Cursor

Open the repository root in Cursor. Read [AGENTS.md](AGENTS.md) and [README.md](README.md), then follow the source pointers below for the task you are working on.

## Local setup

Run `npm ci` with Node 22.12 or later, then `npm run dev` and open `http://127.0.0.1:5173`. Follow the risk-based validation strategy in [docs/SENTINEL_ENGINEERING_STANDARDS.md](docs/SENTINEL_ENGINEERING_STANDARDS.md). Frontend-only changes use `npm run build`, `npm test`, relevant gateway tests and `npm run test:e2e`. Playwright uses installed Edge on Windows by default. Install Chromium with `npx playwright install chromium` when using that browser and select it with `PLAYWRIGHT_CHANNEL=chromium` in your shell.

## Source map

| Area | Start here |
| --- | --- |
| Routes, providers and sidebar | [App](src/app/App.tsx), [Shell](src/components/layout/Shell.tsx) |
| Dashboard catalogue, workspace groups and ownership | [Catalogue](src/features/dashboards/Catalogue.tsx), [group definitions](src/features/dashboards/dashboardGroups.ts) |
| Dashboard viewer, Studio, settings and panel rendering | [Workspace](src/features/dashboards/DashboardWorkspace.tsx), [Settings](src/features/dashboards/DashboardSettings.tsx), [Panel editor](src/features/dashboards/DashboardPanelPage.tsx), [PanelVisual](src/components/dashboards/PanelVisual.tsx), [TelemetryChart](src/components/charts/TelemetryChart.tsx) |
| Grafana import, source mapping and query interpolation | [Import dialog](src/features/dashboards/GrafanaImport.tsx), [converter](src/features/dashboards/grafana.ts), [PromQL interpolation](src/features/dashboards/promql.ts) |
| Live Prometheus | [Live Explorer](src/features/explorer/LivePrometheus.tsx), [query adapter](src/services/prometheus.ts), [Kubernetes route](k8s/deployment.yaml) |
| Backend contracts and live boundary | [API contracts](docs/SENTINEL_API_CONTRACTS.md), [adapters](src/services/backend/adapters.ts), [live client](src/services/live/client.ts), [demo/live boundary](src/services/boundary.ts) |
| OIDC authentication gateway | [Gateway](gateway/sentinel_gateway/main.py), [Phase 2B implementation](docs/SENTINEL_INTEGRATION_PHASE2B_IMPLEMENTATION.md) |
| Login and SSO | [Login](src/features/auth/Login.tsx), [session client](src/services/auth/session.ts), [Phase 2C readiness](docs/SENTINEL_INTEGRATION_PHASE2C.md), [brand deployment](docs/SENTINEL_INTEGRATION_PHASE2D_BRAND.md) |
| Programme history | [Sentinel progress since start](docs/SENTINEL_PROGRESS.md) |
| Phase 3 assessment | [Real AI investigation and RCA](docs/SENTINEL_INTEGRATION_PHASE3.md), [Phase 3A deployment](docs/SENTINEL_INTEGRATION_PHASE3A.md), [Phase 3B evaluation](docs/SENTINEL_INTEGRATION_PHASE3B.md), [Phase 3C lab workflow](docs/SENTINEL_INTEGRATION_PHASE3C.md). Cursor SDK evaluation is optional and local: `backend/sentinel/evaluation_cursor.py`. |
| Demo fixtures and browser persistence | [Demo data](src/services/mock/data.ts), [services](src/services/mock/index.ts), [Zustand store](src/stores/useStore.ts) |
| Types, shared UI and visual styles | [Types](src/types/index.ts), [UI primitives](src/components/ui/index.tsx), [global styles](src/styles/globals.css), [dashboard styles](src/styles/dashboard.css), [Sentinel UI skill](.cursor/skills/sentinel-ui/SKILL.md), [design system](docs/SENTINEL_UI_DESIGN_SYSTEM.md) |
| Verification and deployment | [Unit test sources](src/tests), [Playwright workflows](e2e), [Dockerfile](Dockerfile), [Kubernetes manifest](k8s/deployment.yaml) |

## Behaviour to preserve

- The catalogue supports Technology, Operations and Business workspaces, then groups within each workspace. New dashboards and imports inherit their group. Keep existing saved dashboards and legacy Sentinel exports readable when changing the schema.
- User-created dashboards, edits to group membership, favourites and settings persist in browser storage. Group filters organise browsing. Server-enforced team permissions and shared dashboard storage are future work.
- Local routes and Grafana imports use deterministic demo telemetry. On Kubernetes the Live Prometheus explorer calls a same-origin route limited to six aggregate queries. Use the demo routes for local work. With an authorised cluster endpoint, set `SENTINEL_BASE_URL` and `SENTINEL_LIVE_E2E=1` to verify the deployed live path.
- Default configuration keeps `SERVICE_MODE` as `demo` and `LIVE_API_ENABLED` as `false`. Those frontend flags are Vite build-time values. The lab image is built with live incident mode enabled. The OIDC gateway is deployed for the lab console. `/login` starts email sign-in or SSO. While the gateway is unconfigured, the demonstration console stays available and labelled. Incident list, incident detail, Command Centre, Copilot anomaly views and stored RCA read live backend data only in explicit live mode. The lab live image also serves Kubernetes, platform and Explorer telemetry from the server-owned catalogue. Unconfigured platform dashboards stay labelled and do not load demonstration values. Failed live requests must not fall back to simulated payloads. Lab Stage F enables manual investigation POST for Operators and Administrators. Analysis POST remains disabled. Grok 4.7 is enabled for operator-selected lab use. LiteLLM remains the default. The `sentinel-fault-lab` manifests remain unapplied.
- Keep credentials and workstation-specific artefacts outside Git. The Kubernetes manifest references cluster-managed secrets by name and pins the frontend image by digest.
- Phase 1 UI foundations live in the shared primitives: `PageHeader`, `Toolbar`, `FilterBar`, `DataTable`, `SeverityBadge`, `LoadingState`, `Empty`, `ErrorState` and `StaleBanner`. Keep IBM Plex, the Sentinel navy, emerald and teal brand tokens, purple AI investigation accents and compact operational density. Follow `.cursor/skills/sentinel-ui/SKILL.md`; Sentinel architecture overrides generic UI/UX Pro Max recommendations.
- Phase 2 command centre (`src/features/overview/Overview.tsx`, live `src/features/overview/LiveOverview.tsx`) leads with what is broken, impact and next action. Keep drill-down routes, global environment filtering, AI Mode, Auto refresh and simulated labels. Live mode uses backend incidents, anomalies and stored RCA, and shows unavailable states for alerts and estate telemetry.
- Phase 3 alerts (`src/features/alerts/Alerts.tsx`) and incidents (`src/features/incidents/Incidents.tsx`) use shared tables, filters, severity badges and a clear verified-versus-simulated incident hierarchy. Preserve acknowledge, notes, status actions, routes and polling.
- Phase 4 investigation surfaces (`src/features/explorer/Explorer.tsx`, `src/features/copilot/Copilot.tsx`, dashboard viewer, Studio and panel editor) standardise query editors, result states, simulated investigation context and dashboard chrome. Preserve query execution, dashboard saving, routes and API contracts.
- Phase 5 catalogue (`src/features/dashboards/Catalogue.tsx`, `src/features/dashboards/DashboardGroupBrowser.tsx`) uses compact searchable group and dashboard lists, shared filters, sorting and row actions. Preserve workspace groups, import, favourites and dashboard details.
- Phase 5 administration (`src/features/administration/Administration.tsx`) uses consistent settings navigation, forms and tables, visible data-source connection states, and confirmation for existing destructive removals. Preserve configuration, authentication, permissions and saving.
- The five-phase UI programme is complete. Follow [docs/SENTINEL_UI_DESIGN_SYSTEM.md](docs/SENTINEL_UI_DESIGN_SYSTEM.md). Live Prometheus browser validation remains outstanding and is not marked as passed. See [docs/SENTINEL_UI_PROGRAMME.md](docs/SENTINEL_UI_PROGRAMME.md).
