# Bounded Loki investigation adapter

**Date:** 24 December 2026  
**Status:** Implemented locally. `SENTINEL_LOKI_QUERY_ENABLED` remains false. No live Loki queries were issued from this workstation.

## Design

The backend owns LogQL. Incident logs are scoped to namespace and pod, or namespace and workload when a pod is absent. The investigation window is 15 minutes, the line limit is 50 and the response budget is 64 KB.

Browsers call `GET /api/v1/incidents/{id}/logs` with no query string. Arbitrary LogQL is rejected.

Log text is treated as untrusted. Secrets, email addresses and phone-like values are redacted. Instruction-like phrases are replaced before storage. Model input still receives numeric evidence; raw log excerpts stay out of the prompt.

When the flag is enabled, investigation records attach the same Loki package. Detector architecture is unchanged.

## Validation

- Backend: 247 tests, 4 skipped
- Gateway: 15 tests
- Frontend unit tests: 94
- `npm run build`: succeeded

Activation requires an approved Loki endpoint, credentials and `SENTINEL_LOKI_QUERY_ENABLED=true`. Do not enable the flag overnight.
