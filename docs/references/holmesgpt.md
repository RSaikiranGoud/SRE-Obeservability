# HolmesGPT architectural reference

- URL: https://github.com/HolmesGPT/holmesgpt
- Reviewed commit: `8b4a82dc1d4572c591f48543806b1a92c4632294`
- Default branch at review: `master`
- Licence: Apache-2.0
- Review date: 23 December 2026
- Mode: documentation and public repository metadata only. No clone of the application into Sentinel. No live investigation.

## What it is

HolmesGPT is an AI SRE investigator. It answers operational questions by calling read-only tools against Kubernetes, Prometheus, logs and related sources, then returning an evidence-backed explanation.

## Patterns relevant to Sentinel

- Read-only tool loop: gather cluster and telemetry evidence before concluding.
- Output budgeting: keep tool results bounded so the model sees selected facts.
- Evaluation fixtures: each eval is a folder with `test_case.yaml` (`user_prompt`, `expected_output`, optional tags). Upstream live evals may run `kubectl apply` / `delete` when `RUN_LIVE=true`. Sentinel must not copy that live setup.
- Regression vs harder evals: `easy` / `regression` cases must keep passing; harder cases measure capability.
- LLM-as-judge scoring is used upstream. Sentinel already has deterministic unittest scenarios in `backend/tests/test_rca_scenarios.py` and `backend/tests/test_workload_investigation.py`. Prefer those. A judge model is not required for the current suite.

## Patterns Sentinel must not import

- The HolmesGPT application, CLI, Helm chart, or operator
- Live cluster eval setup and teardown
- Additional model providers or tool servers
- Write access to Kubernetes

## Adaptation

Map Holmes eval shape onto existing Sentinel tests:

1. Fixture evidence (already used by `FixtureKubernetes`)
2. Required findings in the RCA or diagnosis
3. Forbidden claims (unsafe commands, confirmed leak without evidence)
4. `executed_actions` remains empty

See `.cursor/skills/sentinel-ai-evaluation/SKILL.md`.
