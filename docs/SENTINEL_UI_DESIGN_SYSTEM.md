# Sentinel UI design system

Aurowise Sentinel is a compact SRE and AIOps console. This document records the approved visual language, shared components and page conventions from the five-phase UI programme.

Sentinel architecture, operational density and the tokens in `src/styles/globals.css` override generic design-system recommendations. The approved Split Observatory login and the navy, emerald and teal brand consolidation are the current visual baseline.

## Typography

- UI text: IBM Plex Sans 400/500/600/700
- Code, queries and samples: IBM Plex Mono 400/500
- Do not substitute Inter, Fira or another pairing

| Token | Size | Use |
| --- | --- | --- |
| `--text-xs` | 11px | Eyebrows, table headers, badges |
| `--text-sm` | 12px | Metadata and captions |
| `--text-md` | 13px | Tables, buttons, dense body |
| `--text-base` | 14px | Default UI and panel titles |
| `--text-lg` | 16px | Brand |
| `--text-xl` | 24px | Page titles |

Page titles use weight 650. Dashboard canvas titles use 20px so the panel grid keeps priority.

## Tokens

Use CSS custom properties for both themes. Dark is the default.

### Surfaces and text

| Token | Role |
| --- | --- |
| `--bg` | Page background |
| `--surface` | Panels, tables, cards |
| `--subtle` | Table headers, hover, inset rows |
| `--raised` | Raised surfaces |
| `--ink` | Primary text |
| `--muted` | Secondary text |
| `--border` / `--border-strong` | Dividers and control borders |
| `--navy` / `--emerald` / `--teal` | Sentinel brand colours from the approved login |
| `--accent` / `--accent-strong` / `--accent-hover` / `--soft` | Interactive emphasis: primary buttons, active navigation, selected tabs, links |
| `--ai` / `--ai-strong` / `--ai-soft` | AI investigation accent. Copilot, AI Mode, contextual intelligence and simulated intelligence keep purple |
| `--shadow` | Hover elevation |
| `--overlay` | Modal scrim |
| `--focus` | Focus ring fill |
| `--radius` | 8px default corner |

### Status

| Token | Role |
| --- | --- |
| `--green` / `--greenbg` | Healthy, available, verified success |
| `--amber` / `--amberbg` | Warning, untested, degraded |
| `--red` / `--redbg` | Critical, failure |
| `--blue` / `--bluebg` | Informational |

### Charts and chrome

`--chart-1` to `--chart-4` colour series follow emerald, teal, blue and amber. Sidebar tokens (`--sidebar*`) stay navy in both themes. Layout tokens: `--sidebar-width` 216px, `--sidebar-collapsed` 64px, `--topbar-height` 52px, `--target-min` 24px.

Light theme remaps content tokens and keeps the navy sidebar. Healthy, warning, critical and informational colours stay semantic. Purple remains reserved for AI investigation.

The shell uses the official Aurowise lockup and Sentinel mark from `public/brand/`. Preserve those logo proportions and colours. Operational dashboards stay compact and do not take the login illustration, ambient lighting or decorative gradients.

## Components

Import shared primitives from `src/components/ui`.

| Component | Use |
| --- | --- |
| `PageHeader` | Page title, description and actions. Do not add marketing eyebrows. |
| `Toolbar` | Compact action rows |
| `FilterBar` | Labelled search and filter groups |
| `DataTable` | Operational tables inside `.table-wrap` |
| `Badge` | Neutral or toned status |
| `SeverityBadge` | Critical/Warning/Info and P1/P2/P3 |
| `Panel` | Titled content sections |
| `Button` | Primary, secondary, ghost, danger |
| `Select` / `SearchInput` | Labelled filters and search |
| `Modal` | Named dialogs with close control |
| `Empty` | No results or no local records |
| `LoadingState` | In-flight queries and lazy routes |
| `ErrorState` | Query or workspace failures |
| `StaleBanner` | Snapshot or last-successful live results. Do not give it `role="status"`. |

Keep visible labels, accessible names and roles stable when changing markup.

## Interaction patterns

- Primary actions sit in the page header. Secondary actions stay ghost or secondary buttons.
- Lists use search, filters and sort in a `FilterBar`. Row actions stay visible and labelled.
- Destructive removals that already exist, such as data-source and service-account Remove, open a confirmation dialog with Cancel and Confirm remove.
- Notices use `.notice` with a dismiss control.
- Simulated intelligence is labelled `SIMULATED`. Observed telemetry is labelled `VERIFIED` where the page presents evidence.
- Demo snapshots use the shell stale banner: `Snapshot: 01 Dec 2026, 10:00 UTC`.
- Dashboard JSON import is validated before persistence.

## Accessibility

- Skip link: `Skip to workspace`, targeting `#main`.
- Every control keeps a visible name. Icon-only actions use `aria-label`.
- `:focus-visible` uses a 2px accent outline. Search fields may use the wrapper focus ring.
- Dialogs are keyboard operable and restore a close control.
- Tables remain in source order. Filters and sorts are native labelled controls.
- Status is never colour-only; keep the text label.
- Honour `prefers-reduced-motion`.
- Interactive targets are at least 24×24px. Prefer 32px buttons and inputs.
- Sticky dashboard chrome must not hide focused controls.

## Shell chrome

| Surface | Time range | AI Mode | Auto refresh | Snapshot footer |
| --- | --- | --- | --- | --- |
| Command centre, alerts, incidents | Hidden | Shown | Shown | Shown |
| Explorer | Shown | Shown | Shown | Shown |
| Catalogue, administration | Hidden | Hidden | Hidden | Shown |
| Dashboard viewer, Studio, settings, panel editor | In dashboard chrome | In dashboard chrome | In dashboard chrome | Hidden |

Keyboard shortcuts: `Ctrl/⌘ K` or `/` opens workspace search. `[` collapses the sidebar.

## Page conventions

### Command centre

Heading: `Operations command centre`. Lead with what is broken, impact and next action. Keep active incidents, firing alerts, affected services, verified evidence and simulated recommendations. Compress estate health into a compact summary.

### Alerts and incidents

Headings: `Alert centre`, `Active incidents`. Use shared filters, severity badges and compact tables. Sort Critical/P1 first. Keep `Filter alert severity`, `Search alerts…`, `Incident status` and `Investigation note`. Incident detail order: impact, timeline, verified evidence, notes and resolution, then related context and simulated findings.

### Explorer

Heading: `Metrics explorer`. Query editor sits above results. Keep `Run query`, metric discovery, builder/PromQL, tabs, range/instant controls and CSV export. Empty results, query failure and unavailable sources use the shared states.

Live Prometheus is a separate explorer view. It is not covered by local demo validation.

### Copilot

Heading: `AI Copilot`. Show active incident context when available. Present verified evidence before hypotheses and recommendations. Keep simulated output labelled.

### Dashboards and Studio

Viewer and editor share chrome, legends and panel controls. Keep `Edit dashboard`, `Dashboard title`, `Add panel` and `Save dashboard`. Settings and panel editing open on their own routes.

### Catalogue

Heading: `Dashboard catalogue`. Default view is the workspace group browser. Keep `.dashboard-group-card` rows, workspace navigation and group breadcrumbs. `Search dashboards, tags…` leaves group view and opens the dashboard table. Keep import, new dashboard, favourites, rename, duplicate, export and Dashboard details.

### Administration

Heading: `Administration` on the overview, then the section name. Use the settings navigation, labelled forms and tables. Show data-source connection states. Keep `Default timezone` and `Save preferences`. Confirm existing destructive removals. Do not add new administrative features.

## Validation

Validate UI work with both themes, keyboard checks, `npm run build`, `npm run test` and `npm run test:e2e`. Capture desktop screenshots at 1440px and 1280px when a surface changes.
