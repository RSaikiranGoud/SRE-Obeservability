# Command Centre restoration and Phase 3C deployment preparation

**Date:** 24 December 2026  
**Status:** Live Command Centre layout is restored locally and checkpointed for visual approval. Phase 3C remains checkpointed at `52de0de`. Deployment is not started. Live investigation flags remain disabled.  
**Approved design checkpoint:** `85e54e6`  
**Lab console:** `https://sentinel.k8s.ad.aurowise.com`

## Divergence

Phase 2 checkpoint `85e54e6` established `/overview` as an operational Command Centre: what is broken, impact, next action, compact estate health, active incidents, firing alerts, affected services, verified evidence and recommended actions.

The live-mode UI diverged in Stage 4 checkpoint `dbbee3d`. Live `/overview` stopped rendering that layout and embedded the incident-management list plus the anomaly table. Later Phase 3A checkpoint `ec93ab4` kept that shortcut. The lab console therefore showed an oversized incident table instead of the approved overview.

## Restoration

Live `/overview` now uses `src/features/overview/LiveOverview.tsx` and the approved Command Centre structure:

- What is broken
- What is the impact
- What to do next
- Compact estate health summary
- Priority incidents with drill-down
- Firing alerts
- Current anomalies
- Latest investigation findings, RCA evidence and recommended actions

Live panels use backend incidents, anomalies, scan status and stored RCA. Alerts and estate telemetry show explicit unavailable states because those live integrations are not connected. Demonstration incidents, alerts and fabricated metrics are not mixed into live data. The Command Centre shows at most six priority incidents and links to `/incidents` for management.

Resource labels are compacted to `namespace/name`. Backend UUIDs stay in the record and are shown as single-line IBM Plex Mono identifiers. Row height and horizontal overflow were tightened on live incident, anomaly and Copilot surfaces.

The demo Command Centre remains the `85e54e6` layout.

## Live-mode page audit

| Page | Finding | Action |
| --- | --- | --- |
| `/overview` | Replaced by the incident table in `dbbee3d` | Restored operational overview |
| `/incidents` | Full UUID wrapping and long `key=value` resource labels | Compact resource labels and single-line identifiers |
| `/incidents/:uuid` | Resource and UUID wrapping in the summary | Compact labels; Phase 3C Investigate controls retained |
| `/copilot` | UUID wrapping in the incident list | Single-line identifiers; Investigate controls retained |
| `/copilot?view=anomalies` | Long resource labels | Compact resource labels |
| `/alerts`, `/explore`, `/dashboards` | Remain simulated and labelled | Unchanged; not connected to live backend data |
| Sidebar Investigation | Live mode remapped Investigation to `/incidents`, duplicating Active incidents | Investigation now opens `/copilot` |

## Phase 3C retained

Investigate and Reinvestigate, model selection, Operator and Administrator writes, Viewer read-only access, progress and results, evidence grounding, advisory recommendations, revision history and server-side audit remain on incident detail and Copilot. Grok 4.7 stays the preferred experimental lab model. Gemini Flash-Lite and deterministic investigation remain alternatives. Grok activation still requires supported SDK usage and subscription billing confirmation.

## Validation

Local results:

- `npm run build` succeeded
- `npm run test`: 84 tests
- Gateway tests: 15
- Backend tests: 229, 4 skipped
- `npm run test:e2e`: 19 passed, 6 skipped

Playwright captured demo and restored live Command Centre screenshots at 1920px, 1440px, 1280px and 390px in dark and light themes. Representative copies are in `docs/screenshots/command-centre-restore/`. Visual regression baselines are `e2e/command-centre.spec.ts-snapshots/`. The live screenshots used mocked backend payloads on a local live-mode Vite server so the restored layout could be reviewed before deployment.

Mobile layouts keep compact `namespace/name` resource labels. Horizontal page overflow is prevented. Tables may scroll inside their panels when a narrow viewport cannot show every column.

## Deployment preparation, not executed

Do not deploy until visual review and deployment approval.

Proposed images, to be built only after approval:

| Image | Proposed tag | Rollback |
| --- | --- | --- |
| Frontend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-frontend:1.8.0` | `1.7.0@sha256:34ee645d6883b506866a2d19aac65b9a355597a5ac8999ab630a44d916212dcf` |
| Gateway | `harbor.k8s.ad.aurowise.com/sentinel/sentinel-auth-gateway:0.1.3` | `0.1.2@sha256:75e2821c80b7b5b4d29a30e51fd699d436281e737677285448cbfcbfe317bb19` |
| Backend | `harbor.k8s.ad.aurowise.com/sentinel/sentinel:0.2.3` | `0.2.2@sha256:2c7b3a47343925f6a1a10dece9d0978c4c02c545d1a81ab243d406a93497fe0d` |

Build on `linux-jumpbox01` for `linux/amd64`. Pin every runtime image by digest after push. Keep:

- `SENTINEL_LIVE_INVESTIGATE_ENABLED=false`
- `SENTINEL_LAB_GROK_ENABLED=false`
- `SENTINEL_TELEMETRY_PROXY_ENABLED=false`
- `POST /api/v1/analysis/run` blocked

Frontend build args remain `VITE_SERVICE_MODE=live` and `VITE_LIVE_API_ENABLED=true`.

Sequence after approval:

1. Build, scan and push the three images. Record digests.
2. Update digest-pinned manifests. Do not enable investigation flags.
3. Roll backend `0.2.3`, then gateway `0.1.3`, then frontend `1.8.0`.
4. Confirm `/overview` shows the restored Command Centre with real lab incidents and no `INC-2041`.
5. Confirm Viewer, Operator and Administrator can read stored RCA. Confirm `POST` investigate still returns 503 `live_api_disabled`.

Rollback:

1. Point frontend back to `1.7.0` digest above.
2. Point gateway back to `0.1.2` if `0.1.3` was deployed.
3. Point backend back to `0.2.2` if `0.2.3` was deployed.
4. Leave Keycloak, PostgreSQL, live proxy and telemetry flags unchanged.

## Real-world validation plan

Use the five existing lab incidents. Do not inject faults, start synthetic model evaluation, schedule Grok investigations or enable remediation.

| Case | Incident |
| --- | --- |
| Confirmed deterministic CrashLoop | `064d858d-7292-42e6-afe4-75d9e31d0e96` |
| Probable stored LLM RCA | `07b81568-6064-40bf-9f32-86481beeb164` |
| Insufficient evidence | `f5252b73-fb56-4685-b5cb-fd0eb22f537d` |
| LLM advisory record | `3d4bdf56-f5c6-4f32-92c6-d2ccbbefdaf3` |
| Not investigated | `acdfbdf2-8ea5-4a6e-affb-4965a454514e` |

After a later activation approval, record outcome, evidence, operator review, latency and usage. Keep Grok disabled until SDK usage and billing are confirmed.

## Stop

The restored Command Centre is checkpointed for visual review. Do not deploy, enable live investigation, activate Grok, inject faults or run another synthetic evaluation until that review is approved. Overnight local work continues on later integration tasks without deploying.
