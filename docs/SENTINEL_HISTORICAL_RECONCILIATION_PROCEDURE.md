# Historical incident reconciliation procedure

**Date:** 26 December 2026  
**Status:** prepared, not applied  
**Flag:** `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED=false`  
**Preview:** [SENTINEL_975_RECONCILIATION_PREVIEW.md](SENTINEL_975_RECONCILIATION_PREVIEW.md)

This procedure is the auditable path for a later approved cleanup of leftover open incidents. It does not run that cleanup.

## Invariants

- Keep every historical UUID.
- Keep audit history, evidence references and RCA revisions.
- Do not delete incident rows.
- Do not rewrite `executed_actions`. Remediation stays unexecuted.
- Do not mix demonstration incident IDs with backend UUIDs.
- Keep Grok and autonomous remediation disabled.
- Keep `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED` false until a separate approval names the exact UUID set and action.

## Current preview

The 26 December 2026 read-only capture found 975 open incidents, 0 current anomalies and 0 genuine active detections. History was present on all 975 records. `executed_actions` was empty. No record was mutated.

| Classification | Count | Proposed later action |
| --- | --- | --- |
| Genuine active | 0 | Keep open |
| Obsolete resource | 451 | Retire only if the named resource is still absent |
| Failed-deployment leftover, recovered | 306 | Resolve only if the condition series is healthy |
| Failed-deployment leftover, obsolete | 15 | Retire only if the named pod is still absent |
| Recovered condition | 152 | Resolve only if the recovered condition is still absent from current anomalies |
| Uncertain | 51 | Review only. Do not bulk-close |

## Required review before any apply

1. Recapture the open-incident preview against the live store.
2. Confirm `/ready`, persistence enabled, shadow disabled, historical reconciliation disabled and Grok disabled.
3. Confirm current anomaly count and telemetry-gap count.
4. Review every `uncertain` UUID individually.
5. Approve an exact UUID list and action for each remaining class.
6. Back up the Sentinel PostgreSQL database.
7. Record the current image digests and ConfigMap flags.

## Apply path, only after approval

1. Enable `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED` for the approved window only.
2. Apply resolve or retire through the existing incident lifecycle. Do not delete rows.
3. Write an audit event for every UUID that changes status.
4. Confirm history, evidence and RCA revisions remain readable on each UUID.
5. Disable historical reconciliation again.
6. Recapture open, resolved and retired counts.

If open-incident growth, missing history or UUID changes appear, stop, disable reconciliation and restore from the database backup. Rollback of application images does not rewrite incident history.

## Out of scope

This procedure does not authorise bulk historical reconciliation, detector rollback, Grok activation or remediation.
