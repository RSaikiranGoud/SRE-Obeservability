# Sentinel UI release summary

The five-phase Sentinel UI improvement programme is complete. The console now uses one compact operational language across command, response, investigation, catalogue and administration surfaces.

## What changed

- Shared foundations: IBM Plex, theme tokens, focus, target size and reusable primitives.
- Command centre: what is broken, impact and next action, with verified evidence separated from simulated recommendations.
- Alerts and incidents: severity-first lists, shared filters and a clear investigation hierarchy.
- Explorer, Copilot, dashboards and Studio: query-first results, labelled simulated investigation, and consistent dashboard chrome.
- Catalogue: compact searchable workspace groups and dashboard lists, with import and row actions preserved.
- Administration: settings navigation, visible data-source connection states, and confirmation for existing destructive removals.

## What stayed the same

- Routes, service contracts, demo persistence and saving behaviour
- Authentication and permission screens already in the product
- Simulated and demo labelling
- No production backend, credentials or external model calls

## Checkpoints

`3e8bac5` Phase 1 · `85e54e6` Phase 2 · `758c1c5` Phase 3 · `d122220` Phase 4 · `1027597` Phase 5

## Validation

Final consolidation: build passed, 38 unit tests passed, 10 Playwright tests passed, 1 skipped.

Live Prometheus validation remains outstanding and is not marked as passed.

## Documents

- Design system: [SENTINEL_UI_DESIGN_SYSTEM.md](SENTINEL_UI_DESIGN_SYSTEM.md)
- Programme record: [SENTINEL_UI_PROGRAMME.md](SENTINEL_UI_PROGRAMME.md)
- Agent standard: [`.cursor/skills/sentinel-ui/SKILL.md`](../.cursor/skills/sentinel-ui/SKILL.md)
