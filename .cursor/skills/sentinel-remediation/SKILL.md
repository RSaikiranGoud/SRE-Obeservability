---
name: sentinel-remediation
description: Keep Sentinel remediation advisory and unexecuted. Use when changing recommendations, RCA actions, incident resolution, Copilot next steps, or any request that could mutate infrastructure.
---

# Sentinel remediation

Sentinel currently has no command executor. Recommendations are advisory text.

## Current contract

- `executed_actions` is always empty
- Model and playbook output may include `remediation_recommendations` and `investigation_steps`
- RCA `recommendation` fields tell an operator what to inspect or change; they are not jobs
- Frontend incident actions (acknowledge, notes, status) are console workflow, not cluster mutation
- `backend/AGENTS.md`: never execute model recommendations

## Rules

- Do not add auto-remediation, self-healing playbooks, fix PRs, rollout restarts or ticket auto-close without architectural approval.
- Do not copy Robusta self-healing or Aurora Actions.
- Grade suggested fixes separately from diagnosis if evaluation is extended. Acceptable fixes in a fixture are not permission to run them.
- If a later phase adds an executor, it needs explicit approval, authz, audit, dry-run and a deny-by-default command allowlist. That work is out of scope until then.

## Operator language

State recommended actions as proposals. Do not claim Sentinel already restarted, scaled, patched or rolled back a workload.
