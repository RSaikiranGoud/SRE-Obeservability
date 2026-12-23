# Sentinel engineering guidance

Use strict TypeScript. Keep deterministic telemetry and simulated intelligence in `src/services/mock`; page components consume service contracts. Do not add a production backend, autonomous remediation, credentials or external model calls. Do not store secrets in browser storage. Mark simulated results clearly.

Use CSS custom properties for both themes. Preserve compact enterprise layouts and accessible labels. Validate with `npm run build`, `npm run test` and `npm run test:e2e`. Keep incident, alert and evidence scenarios internally consistent. Dashboard JSON imports must be validated before persistence.
