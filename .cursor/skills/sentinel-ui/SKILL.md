---
name: sentinel-ui
description: UI and UX design standards for Aurowise Sentinel.
---

# Sentinel UI Standards

Sentinel architecture, operational density and existing tokens override generic design-system recommendations, including UI/UX Pro Max output.

## Authority

- Keep IBM Plex Sans and IBM Plex Mono. Do not switch to Fira, Inter or other suggested pairings.
- Keep the existing colour tokens in `src/styles/globals.css` for dark and light themes. Do not replace them with a generated palette.
- Do not introduce another component library. Extend `src/components/ui`.
- Do not add glassmorphism, marketing heroes, decorative gradients or a landing-page layout.
- Preserve compact SRE information density, routing, backend contracts and current labels used by tests.
- Simulated results stay marked. Do not add polling, production backends, credentials or external model calls.

## Foundations

Use CSS custom properties for both themes. Content surfaces follow `--bg`, `--surface`, `--ink`, `--muted`, `--border` and status colours. Sidebar chrome follows `--sidebar*` tokens in both themes.

Type scale:

- `--text-xs` 11px: eyebrows, table headers, badges
- `--text-sm` 12px: metadata, captions
- `--text-md` 13px: tables, buttons, dense body
- `--text-base` 14px: default UI
- `--text-lg` 16px: brand
- `--text-xl` 24px: page titles

Interactive targets are at least 24×24px. Prefer 32px for primary buttons and inputs.

## Shared components

Import from `src/components/ui`:

- `PageHeader` for page title, description and actions
- `Toolbar` for compact action rows
- `FilterBar` for search and filter controls
- `DataTable` for operational tables
- `Badge` for status; `SeverityBadge` for Critical/Warning/Info and P1/P2/P3
- `Empty`, `LoadingState`, `ErrorState` and `StaleBanner` for async and snapshot states
- `Panel`, `Button`, `Select`, `SearchInput`, `Modal`

Keep visible text, accessible names and roles stable when swapping markup for these components.

## Severity

- Critical and P1: red
- Warning and P2: amber
- Info and P3: blue

Do not rely on colour alone; keep the severity label visible.

## Themes, states and motion

- Support dark and light themes from the same tokens.
- Every data view needs loading, empty, error and stale presentation where those states can occur.
- Mark demo snapshots and last-successful live results as stale or simulated.
- Honour `prefers-reduced-motion`.

## Accessibility

- Keep a visible `:focus-visible` ring. Do not remove outlines without a replacement.
- Preserve skip-link, labelled controls and keyboard operation of dialogs, filters and tables.
- Keep focused controls unobscured by sticky chrome.

## Performance

- Avoid unnecessary re-renders and extra polling.
- Keep QueryClient defaults: `staleTime` 30000, `refetchOnWindowFocus` false.
- Memoise only measured expensive lists. Use stable keys.

## Command centre

The command centre must answer three questions within five seconds: what is broken, what is the impact, and what the operator should do next. Lead with active critical incidents, firing alerts, affected services and recommended next actions. Compress secondary health into a compact estate summary. Keep the heading `Operations command centre`. Mark verified evidence separately from simulated recommendations.

## Alerts and incidents

Use `DataTable`, `FilterBar`, `SeverityBadge` and compact summary rows on alert and incident lists. Sort Critical/P1 first, then firing state. Keep filter labels used by tests, including `Filter alert severity` and `Search alerts…`. Incident detail follows this order: impact, timeline, verified evidence, notes and resolution, then related alerts, affected infrastructure, simulated hypotheses and recommended actions. Mark verified evidence `VERIFIED` and AI findings `SIMULATED`. Preserve acknowledge, silence, notes, owner and status actions.

## Investigation surfaces

Explorer puts the query editor above results. Keep `Run query`, the metric browser, builder/PromQL modes, query tabs, range/instant controls and CSV export. Use the shared time-range control from the shell. Distinguish empty results, query failures and unavailable data sources with `Empty`, `ErrorState` and `LoadingState`. Keep compact series tables and chart legends.

Copilot is a focused investigation workspace. Show the active incident or selected investigation context when available. Keep the heading `AI Copilot`. Mark simulated output `SIMULATED` and verified telemetry `VERIFIED`. Present verified evidence before hypotheses and recommendations. Do not imply that simulated AI is live.

Dashboards and Studio share the same chrome, panel controls, legends and settings layout in view and edit modes. Keep `Edit dashboard`, `Dashboard title`, `Add panel` and `Save dashboard`. Preserve definitions, queries, refresh intervals and saving.

## Catalogue and administration

The catalogue uses compact, searchable lists. Keep workspace navigation, group browsing, import, favourites, rename, duplicate and export. Keep `Dashboard catalogue`, `Search dashboards, tags…`, `Import dashboard` and `New dashboard`. Group rows stay `.dashboard-group-card` links. Searching dashboards still opens the table. Use `FilterBar` for search, team, source and sort. Show health with `Badge`. Keep table and optional compact grid views, with the same row actions in both.

Administration uses a persistent settings navigation, compact section lists, labelled forms and `DataTable` panels. Keep `Administration`, `Default timezone` and `Save preferences`. Show each data source connection state with a `Badge`. Confirm existing destructive removals for data sources and service accounts before changing local configuration. Preserve authentication, permissions, saving and current routes. Do not add new administrative features or backend capabilities.

## Later phases

Phase 1 established tokens, shared primitives, focus, targets and states. Phase 2 restyles the command centre. Phase 3 restyles alerts and incident response. Phase 4 restyles explorer, Copilot, dashboards and Studio. Phase 5 restyles the catalogue and administration.

## Validation

Validate UI changes with Playwright screenshots in both themes, keyboard focus checks, `npm run build`, `npm run test` and `npm run test:e2e`.
