# Aurowise Sentinel

Aurowise Sentinel is an observability frontend with dashboard workspaces, Grafana JSON import and a read-only live Prometheus explorer. Local development uses demo telemetry. The Kubernetes lab console reads live backend incidents, anomalies and stored RCA after authentication. Alerts, dashboards and Explorer investigation remain simulated.

## Open in Cursor

Clone this repository and open its root folder in Cursor. Start with [README.cursor.md](README.cursor.md) for a source map, commands and the boundaries between demo and live telemetry. [AGENTS.md](AGENTS.md) contains shared engineering guidance, and the [Cursor project rule](.cursor/rules/sentinel.mdc) points the agent to both files.

## Python SRE agent

The complete Phase 1 Python agent is in [backend/](backend/README.md), alongside the frontend. It includes detection and investigation code, automated tests, Kubernetes manifests, operator scripts, migrations, specifications and historical release evidence through v0.2.1. The frontend remains independent; adding the source here does not connect its demo incident data to the backend or deploy anything.

For the agent, run commands from `backend/`. See [database recovery and v0.2.1 deployment evidence](backend/docs/DATABASE_RECOVERY.md), [deployment guidance](backend/docs/DEPLOYMENT.md) and [historical release artifacts](backend/artifacts/). Release records describe observations at their recorded dates, not current cluster health. Credentials, private keys, the local CA certificate, Python caches and generated coverage dumps are excluded.

## Run locally

Node 22.12 or newer is required. The Docker build uses Node 22 automatically.

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173. Production checks and preview:

```sh
npm run build
npm run test
npm run preview
```

Docker:

```sh
docker compose up -d --build
```

Open http://localhost:8080. Nginx supports direct SPA routes.

## Workspaces

- Command centre: what is broken, service impact and the next operator action, with active incidents, firing alerts, verified evidence, simulated recommendations and a compact estate summary.
- Dashboards: browse Technology, Operations and Business workspaces, open a use-case group and filter the dashboards inside it. Each group includes at least one predefined dashboard. Technology groups also offer team-area filters. New dashboards and imports inherit the open group and appear under User dashboards. Move existing dashboards using Dashboard details. Group assignments can be exported with Sentinel JSON and are saved in the current browser.
- The catalogue also includes 23 templates, team folders, searchable group and dashboard lists, sorting, favourites, recent views, compact grid/table layouts, import/export, duplication and rename.
- Viewer and Studio: React Grid Layout drag/resize, panel duplication/removal, rows, undo/redo, preview/cancel/save, data inspector, CSV export and reviewable simulated AI suggestions. Dashboard settings, including variables, and panel query/design editing open on separate pages.
- Explorer: query editor first, metric discovery, builder/PromQL modes, query tabs, range/instant results, comparison, empty/failure/unavailable source states, missing-data warning and CSV export.
- Alerts: severity/state filtering and sorting, grouping, details, acknowledgement, owner assignment, incident links, local silences, validated rule form and notification policy simulation.
- Incidents: severity-first lists, lifecycle and owner controls, impact, timeline-linked chart, verified evidence, simulated hypotheses, related alerts, affected infrastructure, notes, resolution summary and report export.
- Copilot: simulated investigations with active incident context, verified evidence, hypotheses, recommendations, conversation history, saved investigations, anomalies, evidence links, inline charts and export. Global contextual AI drawer can collapse and resize.
- Administration: settings navigation, data sources with connection states, mock users/team membership, role/folder preferences, authentication preferences, notification channels, AI settings, service-account metadata, local audit log, platform settings and demo system health. Destructive removals ask for confirmation.

Dashboard edits, group assignments and other demo records are stored in the current browser. Use Sentinel JSON export and import to transfer a dashboard to another browser.

## Architecture

`src/app` owns providers/routing. `components` contains reusable shell, UI, charts and intelligence. `features` contains route workspaces. `types` defines domain contracts. `services/contracts` separates data access from rendering; `services/mock` implements deterministic telemetry and intelligence. `stores` persists browser-local state using Zustand. TanStack Query manages telemetry execution. Dialog and button primitives follow shadcn/ui composition with Radix, CVA, clsx and Tailwind Merge. Shared Phase 1 primitives cover page headers, toolbars, filters, tables, severity badges and loading, empty, error and stale states. Phase 2 uses those primitives on the command centre. Phase 3 uses them on alerts and incident response. Phase 4 uses them on explorer, Copilot, dashboards and Studio. Phase 5 uses them on the catalogue and administration. Both themes use the existing IBM Plex type and colour tokens in `src/styles/globals.css`. The approved UI reference is [docs/SENTINEL_UI_DESIGN_SYSTEM.md](docs/SENTINEL_UI_DESIGN_SYSTEM.md). Programme history and validation are in [docs/SENTINEL_UI_PROGRAMME.md](docs/SENTINEL_UI_PROGRAMME.md). The release summary is [docs/SENTINEL_UI_RELEASE.md](docs/SENTINEL_UI_RELEASE.md).

The demonstration snapshot is 1 December 2026 at 10:00 UTC. Different time windows and environments deterministically change the chart window and values; refreshing does not invent new incidents. Memory growth on worker-03, Elasticsearch RSS growth and subsequent restarts form the central coherent scenario. Correlation is explicitly not treated as proof of causation.

Persisted preferences/configuration live under `aurowise-sentinel-v1` in localStorage. Clear this key to reset the demo. Passwords, API tokens and real credentials are never collected. Mock users/roles do not implement security enforcement. Future adapters can implement the service contracts against FastAPI, Prometheus/Thanos and PostgreSQL; OIDC/RBAC must be enforced server-side.

## Testing

```sh
npm run test
npx playwright install chromium
npm run test:e2e
```

On this Windows workstation Playwright uses installed Microsoft Edge. For bundled Chromium, set `PLAYWRIGHT_CHANNEL=chromium` in your shell after installing it. Playwright covers primary navigation, sidebar/theme, catalogue and favourites, dashboard edit/save/resize, query execution, alert acknowledgement, incident status, AI investigation, administration preferences and desktop widths 1920/1440/1280/1024. `test-results` and `playwright-report` are ignored.

## Kubernetes

`k8s/deployment.yaml` runs the frontend independently from the existing Sentinel backend in `sentinel-ai-sre`. It defines two replicas, resource requests/limits, readiness/liveness probes, a ClusterIP service, Traefik ingress and an HTTPS certificate from the existing `aurowise-adcs` issuer. Containers run as non-root with dropped capabilities, a read-only root filesystem and writable temporary volumes, meeting the namespace's restricted Pod Security policy. It uses the existing `sentinel-registry` pull secret and does not read or modify backend credentials. The released image is pinned by digest; update the digest as well as the tag for future releases.

```sh
docker build --platform linux/amd64 --build-arg VITE_SERVICE_MODE=live --build-arg VITE_LIVE_API_ENABLED=true -t harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.7.0 .
docker push harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.7.0
kubectl --context kubernetes-admin@kubernetes apply -f k8s/deployment.yaml
kubectl --context kubernetes-admin@kubernetes -n sentinel-ai-sre rollout status deployment/sentinel-frontend
```

Cluster addresses: http://sentinel.k8s.ad.aurowise.com and https://sentinel.k8s.ad.aurowise.com. This name resolves to the internal ingress at `192.168.0.64`; clients need network reachability and, for HTTPS, trust in the organisation's AD CS certificate chain. The certificate was issued successfully, but this workstation's HTTPS client does not trust that chain. System trust settings were not changed.

Open **Explore → Live Prometheus** to view Kubernetes node memory, CPU, ready nodes, running pods, container restarts and scrape health. Use the global time range and refresh controls. Each metric includes a trend, timestamped samples and CSV export. A failed or empty query is shown as such.

The Kubernetes manifest forwards six fixed, read-only aggregate queries from the internal Sentinel host to the existing Prometheus service. CPU and memory use the Kubernetes node exporter job. The route is intended for the existing internal ingress. Dashboard imports and the regular Metrics Explorer continue to use demo data. Authenticated lab users can retrieve live incidents, anomalies and stored RCA through the gateway. Investigation execution, remediation and the separate live telemetry proxy remain disabled.

For a loopback-only connection:

```sh
kubectl --context kubernetes-admin@kubernetes -n sentinel-ai-sre port-forward service/sentinel-frontend 8080:80
```

Open http://127.0.0.1:8080. Configurations remain browser-local even when the frontend is served from Kubernetes.

## Current limits

Grafana migration is available under **Dashboard catalogue → Import dashboard → Grafana JSON**. It accepts classic dashboard exports and API wrappers with schema versions 16–42. Map every required source during review. Imported queries retain their original text and are resolved against the selected dashboard variables and time range before running against supported demo fixtures. Query variables use exported options and cannot refresh from a source in this frontend. The demo uses a 15-second scrape interval unless a source or target overrides it.

The compatibility report flags unsupported plugins, transformations, field overrides and link differences. Layout is projected from Grafana's 24-column grid onto Sentinel's 12-column grid. Imported dashboard settings are included in Sentinel JSON exports. No Grafana credentials are migrated.

The demo query adapter recognises metric families and validates basic syntax. Builder, chart baseline and intelligence responses are simulated. Dashboard Studio includes standard units, axis and graph defaults, colour palettes, and a transformation list for labels, hide, group by, merge, sort and limit. Field overrides, multi-query composition and Markdown rendering remain simplified. Live Prometheus browser validation remains outstanding until `SENTINEL_LIVE_E2E=1` is run against an authorised cluster endpoint. This repository contains the frontend and its Docker and Kubernetes deployment files.
