# Sentinel UI programme record

The five-phase Sentinel UI improvement programme is complete. This record lists the approved phases, checkpoint commits, validation and remaining limitations.

No production backend, credentials or external model calls were added. Demo telemetry and simulated intelligence remain in `src/services/mock`.

## Checkpoint commits

| Phase | Scope | Commit |
| --- | --- | --- |
| Baseline | Compact Grafana-class studio, explorer and operations console | `9fa54e0` |
| 1 | Foundations, tokens and shared primitives | `3e8bac5` |
| 2 | Command centre | `85e54e6` |
| 3 | Alerts and incident response | `758c1c5` |
| 4 | Explorer, Copilot, dashboards and Studio | `d122220` |
| 5 | Catalogue and administration | `1027597` |

## Phase summary

**Phase 1.** Established IBM Plex, theme tokens, focus, target size and shared primitives: `PageHeader`, `Toolbar`, `FilterBar`, `DataTable`, `SeverityBadge`, `LoadingState`, `Empty`, `ErrorState`, `StaleBanner`.

**Phase 2.** Command centre leads with what is broken, impact and next action. Drill-down routes, environment filter, AI Mode, Auto refresh and simulated labels remain.

**Phase 3.** Alerts and incidents use shared tables, filters and severity badges. Incident detail separates verified evidence from simulated findings. Acknowledge, notes and status actions remain.

**Phase 4.** Explorer is query-first. Copilot is a labelled simulated investigation workspace. Dashboards and Studio share chrome. Query execution, dashboard saving and API contracts remain.

**Phase 5.** Catalogue uses compact searchable group and dashboard lists. Administration uses settings navigation, connection-state badges and confirmation for existing destructive removals. Routes, saving, authentication and permissions remain.

## Validation

Each approved phase was checked with `npm run build`, `npm run test` and `npm run test:e2e`, plus Playwright screenshots in both themes.

Final consolidation run on 23 December 2026, after Phase 5 checkpoint `1027597`:

| Check | Result |
| --- | --- |
| `npm run build` | Passed |
| `npm run test` | 14 files, 38 tests passed |
| `npm run test:e2e` | 10 passed, 1 skipped |
| Skipped E2E | `e2e/live-prometheus.spec.ts` — requires `SENTINEL_LIVE_E2E=1` and the Kubernetes Prometheus proxy |

Phase 5 screenshots at 1440px and 1280px in dark and light themes were captured for catalogue groups, catalogue list, administration overview, data sources and platform settings.

Keyboard checks covered skip link, theme toggle, alert filters, catalogue search and sort, administration timezone field, and Escape on the remove confirmation dialog.

## Contract and routing confirmation

From Phase 1 checkpoint `3e8bac5` through Phase 5 checkpoint `1027597`:

- `src/app/App.tsx` routes are unchanged
- `src/services`, `src/stores` and `src/types` are unchanged
- Phase 5 changed only catalogue, administration, related CSS, README notes and the Sentinel UI skill

Existing routes remain:

- `/overview`
- `/dashboards`, `/dashboards/:id`, `/dashboards/:id/edit`, `/dashboards/:id/settings`, `/dashboards/:id/panels/:panelId/edit`
- `/explore`
- `/alerts`
- `/incidents`, `/incidents/:id`
- `/copilot`
- `/administration`, `/administration/:section`

Service contracts in `src/services/contracts` are unchanged: telemetry query, dashboard list and intelligence investigate.

Dashboard settings and panel-editor routes were already present at the Phase 1 checkpoint. The UI programme did not add backend endpoints.

## Live Prometheus validation

Live Prometheus browser validation is outstanding. It is not marked as passed.

`e2e/live-prometheus.spec.ts` is skipped unless `SENTINEL_LIVE_E2E=1`. Local demo runs do not exercise the Kubernetes Prometheus proxy. Unit tests cover sample alignment and bounded resolution only.

To verify the deployed live path later, use an authorised cluster endpoint with `SENTINEL_BASE_URL` and `SENTINEL_LIVE_E2E=1`. Until that run succeeds, treat live Prometheus UI validation as incomplete.

## Known limitations

- Local work uses deterministic demo telemetry. Refreshing does not invent new incidents.
- Simulated AI, connection tests and notification policies do not contact external systems.
- Mock users and roles do not enforce server-side access control.
- Passwords, API tokens and real credentials are never collected.
- Grafana import maps classic dashboards onto demo fixtures. Query variables cannot refresh from a live source in this frontend.
- Field overrides, multi-query composition and Markdown rendering remain simplified.
- Dashboard canvas hides the shell snapshot footer; the snapshot remains on other surfaces.
- Catalogue group browse uses compact rows. Dashboard discovery after search uses the table.
- Administration data-source actions wrap at 1280px so connection state and row actions stay visible.
- Live Prometheus end-to-end validation has not been run in this programme.
- The production chart bundle remains larger than 500 kB after minify. That warning is unchanged.
