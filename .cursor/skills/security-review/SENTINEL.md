# Sentinel overlay for security review

Read this file before applying `SKILL.md`.

- Sentinel backend investigation is read-only. Do not add mutation verbs, command execution, or live-cluster writes during a review.
- `SENTINEL_API_TOKEN` stays server-side. A shared bearer token must not grant unauthenticated browser access.
- Do not store secrets in browser storage.
- Review FastAPI auth, nginx allowlists, NetworkPolicy and RBAC against the current manifests. Do not apply policies or deploy.
- Direct secret interpolation belongs here. Generated serialization leaks belong to `.cursor/skills/secret-serialization/SKILL.md`.
- Sentinel-specific invariants live in `.cursor/skills/sentinel-security/SKILL.md`.
- Do not run third-party setup scripts or access production credentials.
