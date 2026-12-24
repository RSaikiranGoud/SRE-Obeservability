---
name: sentinel-security
description: Apply Sentinel security invariants for authentication, secrets, NetworkPolicy, RBAC and read-only investigation. Use when changing auth, tokens, nginx proxying, Kubernetes permissions, logging, or reviewing security-sensitive backend and frontend integration.
---

# Sentinel security

Existing architecture is authoritative. Use `.cursor/skills/security-review/SKILL.md` for generic vulnerability review and `.cursor/skills/secret-serialization/SKILL.md` for credential serialization. Read those overlays first.

## Invariants

- Investigation is read-only. RBAC is get/list. No mutation verbs.
- `SENTINEL_API_TOKEN` is server-side only. nginx must not inject it for unauthenticated browsers.
- Do not store secrets in browser storage.
- Backend NetworkPolicy currently admits ingress only from pods labelled `sentinel-client: "true"`. Frontend pods are labelled `app.kubernetes.io/name: sentinel-frontend`. Any proxy design must reconcile that mismatch without widening access.
- Do not apply NetworkPolicy, RBAC or deployments unless the user authorises it.
- TLS verification stays enabled for Prometheus and Kubernetes.
- Model output cannot become executable input.
- Previous container logs require explicit opt-in.
- Historical files under `backend/artifacts/` are not a current health check. Do not open credential-bearing artifacts.

## Review focus for integration

- Allowlist `/api/v1` routes on the frontend proxy
- Authenticate the human or session before the proxy uses the backend token
- Fail closed on missing auth configuration (`api_auth_not_configured`)
- Redact tokens, connection strings and model keys from logs and API errors
- Keep CORS closed unless an approved design requires it
- Browser identity comes from the gateway session cookie. Ignore caller identity headers.
- Session cookies stay `HttpOnly`, `Secure` and `SameSite=Lax`, with idle and absolute expiry.
- POST routes require CSRF and a matching Origin. Logout clears the session cookie.
- Restore only validated internal redirect paths after SSO. Do not store access tokens in browser storage.
- Email sign-in may send a validated login hint to the identity provider. Do not collect or store passwords.

## Do not

- Access live infrastructure or production credentials during skill or code work unless the user authorises a specific read
- Execute third-party setup scripts
- Add a secrets manager, Vault or new identity provider without architectural approval
