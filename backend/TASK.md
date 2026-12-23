# Aurowise Sentinel — Phase 1

Started 18 November 2026. Build a standalone read-only AI SRE service for the private Aurowise lab. Keep Fathom AI and Polaris SQL separate.

Order: collector and detector tests; discovery and evidence; incident lifecycle; bounded LiteLLM investigation; authenticated API and scheduler; deployment artifacts and verification.

Acceptance: configurable 300-second scans, cached seven-day baselines where available, CPU and memory anomaly detection with false-positive tests, evidence-backed incidents, structured diagnosis, deterministic operation during model outages, and no infrastructure mutation permissions.

No image push, live deployment, secret changes, public exposure or infrastructure configuration changes. Recommendations are text only. Live endpoints, retention and connectivity must be verified.

Full supplied scope: `docs/PHASE1_SPEC.md`. Execution evidence: `docs/VALIDATION.md`.
