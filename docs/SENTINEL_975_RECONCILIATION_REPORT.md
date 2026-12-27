# Sentinel 975-incident reconciliation report

**Date:** 26 December 2026  
**Backend:** live `0.2.13`  
**Mode:** approved apply of the reviewed preview. Global historical reconciliation stayed disabled.  
**Preview:** [SENTINEL_975_RECONCILIATION_PREVIEW.md](SENTINEL_975_RECONCILIATION_PREVIEW.md)  
**Procedure:** [SENTINEL_HISTORICAL_RECONCILIATION_PROCEDURE.md](SENTINEL_HISTORICAL_RECONCILIATION_PROCEDURE.md)

## Authority

The Kubernetes MVP checkpoint authorised evidence-backed reconciliation of the 924 eligible incidents from the 975-incident preview. Each UUID, status and evidence set was revalidated before mutation. Changed records were skipped. Recovered incidents were resolved. Obsolete incidents were retired. The 51 uncertain records were left open. No incident was deleted. `SENTINEL_HISTORICAL_RECONCILIATION_ENABLED` remained `false`.

## Apply result

| Measure | Before | After apply | Current store |
| --- | --- | --- | --- |
| Open | 975 | 51 uncertain | 55 |
| Resolved | 1831 | 2289 | 2319 |
| Retired | 36 | 502 | 506 |
| Deleted | 0 | 0 | 0 |

Eligible actions applied:

| Action | Count |
| --- | --- |
| Resolve recovered or leftover recovered | 458 |
| Retire obsolete resource or leftover obsolete | 466 |
| Leave uncertain | 51 |

The first in-pod apply OOMKilled the backend at the previous 1536Mi limit. After memory recovery and payload repair, the remaining 15 eligible `obsolete_resource` retires were applied. Later detector scans resolved or retired a small number of post-preview records. Current open count is 55: 48 `telemetry_gap`, 4 `collection_failure`, 1 `memory_growth` and 2 current Kafka consumer incidents. The live detector currently reports 2 Kafka anomalies.

## Current open population

| Category | Count |
| --- | --- |
| `telemetry_gap` | 48 |
| `collection_failure` | 4 |
| `memory_growth` | 1 |
| `kafka_missing_consumers` | 1 |
| `kafka_consumer_availability` | 1 |

The two Kafka records match current detector findings. The other 53 open records require operator review and are not current detector anomalies. Command Centre distinguishes this review queue from verified active infrastructure faults.

## Preserved invariants

- Backend UUIDs were kept.
- Lifecycle states remained `open|resolved|retired`.
- Audit history stayed in `sentinel_audit`. Current audit row count is 233865.
- `executed_actions` stayed empty.
- Incident payloads no longer embed `history`. `store.get()` still attaches the last 100 audit events for API reads.
- Global historical reconciliation remains disabled.

## Backup

A pre-apply PostgreSQL dump was taken before mutation. Do not restore that dump unless a later approved recovery requires it. Restoring would reopen the reconciled leftovers.
