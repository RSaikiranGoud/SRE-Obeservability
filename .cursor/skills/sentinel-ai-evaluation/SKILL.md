---
name: sentinel-ai-evaluation
description: Evaluate Sentinel investigation and RCA quality with the existing unittest, Vitest and Playwright suites. Use when adding investigation scenarios, grading RCA output, or adapting HolmesGPT or Aurora Lab evaluation patterns.
---

# Sentinel AI evaluation

Adapt HolmesGPT and Aurora Lab evaluation patterns to Sentinel's existing test framework. Do not import their runners, live cluster scripts, or pytest LLM harness.

## Existing suites

- Backend: `python -m unittest discover -s tests -q` from `backend/`
- Scenario coverage already exists in `backend/tests/test_rca_scenarios.py` and `backend/tests/test_workload_investigation.py`
- Frontend: `npm run test` and `npm run test:e2e`
- Full UI validation also needs `npm run build`

## Scenario contract

Each investigation fixture should declare:

- Input evidence (fixture Kubernetes/Prometheus objects, not a live cluster)
- Required findings (`must_identify`)
- Forbidden wrong answers
- Advisory recommendations allowed
- `executed_actions` empty
- Diagnosis status expectations (`confirmed`, `probable`, `insufficient_evidence`, `unverified_advisory`)

Keep ground truth out of the investigator input. Do not change expected findings after seeing a model answer unless the fixture evidence proves the ground truth was wrong; record that correction.

## What to assert

- Required facts appear in RCA or diagnosis
- Unsafe or unsupported claims fail
- Model failure falls back to deterministic playbooks
- Evidence refs stay inside the supplied set
- Secrets and raw labels do not enter the prompt

## Do not

- Run `lab.sh`, Holmes `RUN_LIVE=true` evals, or `kubectl apply` for tests
- Require an LLM judge for the default suite
- Hide misses. A failing scenario stays failing until the investigator or the proven-wrong fixture is fixed
- Call live LiteLLM from unit tests; mock the investigator as current tests do

Reference notes: `docs/references/holmesgpt.md`, `docs/references/aurora-lab.md`.
