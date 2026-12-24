---
name: sentinel-ui
description: UI and UX design standards for Aurowise Sentinel.
---

# Sentinel UI Standards

Sentinel architecture, operational density and existing tokens override generic design-system recommendations, including UI/UX Pro Max output.

The approved reference is [docs/SENTINEL_UI_DESIGN_SYSTEM.md](../../../docs/SENTINEL_UI_DESIGN_SYSTEM.md). Programme history, checkpoint commits and validation live in [docs/SENTINEL_UI_PROGRAMME.md](../../../docs/SENTINEL_UI_PROGRAMME.md).

## Authority

- Keep IBM Plex Sans and IBM Plex Mono. Do not switch to Fira, Inter or other suggested pairings.
- Keep the Sentinel brand tokens in `src/styles/globals.css` for dark and light themes. Navy surfaces, emerald and teal interactive accents, and purple AI investigation accents are the approved palette. Do not replace them with a generated palette.
- Use the official Aurowise lockup and Sentinel mark from `public/brand/`. Preserve logo proportions and brand colours.
- Do not introduce another component library. Extend `src/components/ui`.
- Do not add glassmorphism, marketing heroes, decorative gradients or a landing-page layout to operational dashboards.
- Preserve compact SRE information density, routing, backend contracts and current labels used by tests.
- Simulated results stay marked. Do not add polling, production backends, credentials or external model calls.
- The five-phase UI programme is complete. The approved login and brand consolidation are the current visual baseline. Do not start another visual restyle without approval.

## Foundations

Use CSS custom properties for both themes. Content surfaces follow `--bg`, `--surface`, `--ink`, `--muted`, `--border` and status colours. Brand interaction follows `--accent`, `--accent-strong`, `--accent-hover`, `--soft`, `--emerald` and `--teal`. AI investigation surfaces remap those accents to `--ai`, `--ai-strong` and `--ai-soft`. Sidebar chrome follows `--sidebar*` tokens in both themes and stays navy.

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

## Brand and severity

- Primary buttons, active navigation, selected tabs, links and interactive accents use the emerald and teal brand tokens.
- AI Mode, Copilot, contextual investigation and simulated intelligence keep the purple `--ai` accent.
- Healthy states stay `--green`. Do not reuse healthy green as the only brand signal.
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

## Page conventions

Command centre: answer what is broken, the impact, and the next action within five seconds. Keep the heading `Operations command centre`. Mark verified evidence separately from simulated recommendations.

Alerts and incidents: use `DataTable`, `FilterBar` and `SeverityBadge`. Sort Critical/P1 first, then firing state. Keep `Filter alert severity` and `Search alerts…`. Incident detail order is impact, timeline, verified evidence, notes and resolution, then related alerts, affected infrastructure, simulated hypotheses and recommended actions. Mark `VERIFIED` and `SIMULATED`. Preserve acknowledge, silence, notes, owner and status actions.

Explorer: query editor above results. Keep `Run query`, metric browser, builder/PromQL, query tabs, range/instant controls and CSV export. Use the shared time-range control. Distinguish empty results, query failures and unavailable sources with `Empty`, `ErrorState` and `LoadingState`.

Copilot: keep the heading `AI Copilot`. Show investigation context when available. Mark simulated output `SIMULATED` and verified telemetry `VERIFIED`. Present verified evidence before hypotheses. Do not imply that simulated AI is live.

Dashboards and Studio: share chrome, panel controls, legends and settings layout in view and edit modes. Keep `Edit dashboard`, `Dashboard title`, `Add panel` and `Save dashboard`. Preserve definitions, queries, refresh intervals and saving.

Catalogue: compact searchable lists. Keep workspace navigation, group browsing, import, favourites, rename, duplicate and export. Keep `Dashboard catalogue`, `Search dashboards, tags…`, `Import dashboard` and `New dashboard`. Group rows stay `.dashboard-group-card` links. Searching dashboards still opens the table. Use `FilterBar` for search, team, source and sort.

Administration: persistent settings navigation, labelled forms and `DataTable` panels. Keep `Administration`, `Default timezone` and `Save preferences`. Show data-source connection states with `Badge`. Confirm existing destructive removals for data sources and service accounts. Do not add new administrative features or backend capabilities.

## Login and SSO

- Keep `/login` outside the workspace shell. Use the approved Split Observatory layout, IBM Plex, official brand assets and both themes.
- Provide `Continue with email` and `Sign in with SSO`. Email starts the same provider-independent OIDC flow with a login hint. Do not add password fields or hardcode Keycloak or Entra ID.
- Show `Welcome back` on a normal visit. Show `Session expired` only when the session is missing or expired.
- Show `Sign out` in the user profile menu for demonstration and authenticated sessions.
- Show the configured identity provider name when the gateway reports it.
- Keep the demonstration console labelled and reachable while live authentication is not enforced.
- After SSO, restore only validated internal paths.

## Shell chrome

- The sidebar uses the official Aurowise lockup and Sentinel name. The collapsed sidebar uses the official Sentinel mark.
- Catalogue and administration omit time range, AI Mode and Auto refresh.
- Overview, alerts and incidents show AI Mode and Auto refresh.
- Explorer shows time range, AI Mode and Auto refresh.
- Dashboard viewer and Studio use dashboard chrome, including time range, AI Mode and Auto refresh.

## Validation

Validate UI changes with Playwright screenshots in both themes, keyboard focus checks, `npm run build`, `npm run test` and `npm run test:e2e`. Live Prometheus browser validation remains outstanding until `SENTINEL_LIVE_E2E=1` is run against an authorised cluster endpoint.
