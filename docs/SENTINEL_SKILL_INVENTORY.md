# Sentinel skill inventory

**Date:** 23 December 2026  
**Status:** approved  
**Scope:** skills and documentation only. No application code, deployment or live infrastructure access.

Existing Sentinel architecture is authoritative. `.cursor/skills/sentinel-ui/SKILL.md` is unchanged.

## Installed project skills

Canonical location: `.cursor/skills/`.

### Preserved

| Skill | Origin | Role |
| --- | --- | --- |
| `sentinel-ui` | Sentinel | UI and UX standards. Not modified. |

Pre-existing design skills under `.cursor/skills/` (`ui-ux-pro-max`, `frontend-design` and related) remain. Sentinel UI standards override them.

### Custom Sentinel backend skills

| Skill | Purpose |
| --- | --- |
| `sentinel-architecture` | System boundaries and forbidden frameworks |
| `sentinel-backend-development` | FastAPI service, routes, tests |
| `sentinel-database` | CNPG/SQLite incident store |
| `sentinel-observability` | Collector, live Prometheus path, budgets |
| `sentinel-anomaly-detection` | Deterministic detectors and baselines |
| `sentinel-ai-investigation` | Read-only RCA and LiteLLM advisory path |
| `sentinel-ai-evaluation` | HolmesGPT / Aurora Lab patterns on existing tests |
| `sentinel-security` | Token, proxy, RBAC, NetworkPolicy invariants |
| `sentinel-kubernetes` | Read-only cluster investigation and manifests |
| `sentinel-remediation` | Advisory recommendations, no executor |

### Selected third-party skills

Each installed skill keeps its upstream `SKILL.md`, licence file, `NOTICE.md` and a Sentinel overlay.

| Skill | Source | Commit | Licence | Why installed |
| --- | --- | --- | --- | --- |
| `pydantic` | https://github.com/pydantic/skills | `4de843281f5c2799548c39162b248141db03d39d` | MIT | Backend already validates API and model output with Pydantic |
| `supabase-postgres-best-practices` | https://github.com/supabase/agent-skills | `c9be0e931b7930f7d02126d04774d904c381e7d7` | MIT | Postgres schema, index and connection practice for the existing CNPG database. Overlay forbids Supabase product adoption |
| `security-review` | https://github.com/getsentry/skills | `6bc9c0e69772c3511c424a063e78f396566927dd` | Apache-2.0; OWASP refs CC BY-SA 4.0 | Confidence-based review for FastAPI, nginx and React integration |
| `secret-serialization` | https://github.com/getsentry/skills | `6bc9c0e69772c3511c424a063e78f396566927dd` | Apache-2.0 | Tokens and Pydantic dumps must not leak through repr, logs or responses |

## Reviewed and not installed

### pydantic/skills

Rejected: Pydantic AI, Logfire, migration-to-Pydantic-AI and related agent/eval skills. They introduce frameworks Sentinel has not approved.

### supabase/agent-skills

Rejected: `supabase` product skill. Sentinel uses CNPG, not Supabase Auth, Storage or hosted Postgres.

### getsentry/skills

Rejected as overlapping or out of scope: `code-review` (generic; Sentinel skills cover architecture), `security-model` (writes `SECURITY_MODEL.md` and runs helper scripts), `find-bugs`, Django skills, Sentry employee workflow skills (`commit`, `pr-writer`, `blog-writing-guide`, SRED, screenshots), `gha-security-review` until CI review is requested.

### wshobson/agents

The catalogue has 93 plugins. None were installed. Reviewed candidates from the local drop:

| Skill | Decision | Reason |
| --- | --- | --- |
| `python-testing-patterns` | Reject | Directs pytest, freezegun and coverage tooling. Backend suite is unittest |
| `async-python-patterns` | Reject | Generic asyncio rewrite guidance; backend already isolates blocking work |
| `api-design-principles` | Reject | GraphQL and new-API design. Existing `/api/v1` contracts are authoritative |
| `prometheus-configuration` | Reject | Instructs Prometheus/Thanos setup. Monitoring infrastructure is out of scope |
| `distributed-tracing` | Reject | Jaeger/Tempo/OpenTelemetry would be a new stack |
| `helm-chart-scaffolding` | Reject | Helm is not the current packaging. Includes a validation script |
| `k8s-security-policies` | Reject | Gatekeeper, Istio, secret-reader ClusterRole, live `kubectl` checks. Overlaps `sentinel-kubernetes` and `sentinel-security` |

### Other skills already present under `.agents/skills`

These were reviewed because they were already in the workspace. They are **not** part of the approved backend pack:

- Vercel deploy, CLI token, optimize, React, React Native and view-transition skills
- `shadcn`, `migrate-radix-to-base`, `web-design-guidelines`, `writing-guidelines`, `frontend-design`

They overlap `sentinel-ui`, introduce deploy paths, or add component libraries.

## `.agents/skills` cleanup

After approval, `.agents/skills/` was reviewed and removed. No unique approved content was lost:

| `.agents/skills` copy | Classification | Approved copy retained |
| --- | --- | --- |
| `pydantic` | Duplicate | `.cursor/skills/pydantic` (includes LICENSE, NOTICE, Sentinel overlay) |
| `security-review` | Duplicate | `.cursor/skills/security-review` (includes licences, NOTICE, overlay) |
| `supabase-postgres-best-practices` | Duplicate | `.cursor/skills/supabase-postgres-best-practices` |
| `python-testing-patterns`, `async-python-patterns`, `api-design-principles`, `prometheus-configuration`, `distributed-tracing`, `helm-chart-scaffolding`, `k8s-security-policies`, `code-review` | Rejected | Not installed |
| Vercel, shadcn, Radix migration, `frontend-design`, `web-design-guidelines`, `writing-guidelines` | Overlapping / out of pack | Existing `.cursor/skills` frontend skills preserved: `sentinel-ui`, `ui-ux-pro-max`, `ui-styling`, `design`, `design-system`, `brand`, `slides`, `banner-design` |

Canonical discovery path is `.cursor/skills/`. Lock file: `skills-lock.json`.

## Attribution

See `NOTICE.md` and `LICENSE` files in each installed third-party skill directory. Architectural references: `docs/references/`.
