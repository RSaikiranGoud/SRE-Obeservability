# Aurora Lab architectural reference

- URL: https://github.com/Arvo-AI/aurora-lab
- Reviewed commit: `1c3379a595ab096d002b0e831dba2a43fac99925`
- Licence: Apache-2.0
- Review date: 23 December 2026
- Mode: README and one public `scenario.yaml`. No `lab.sh`, kind cluster, or grader run.

## What it is

Aurora Lab injects known Kubernetes faults, gives an investigator only the alert, and grades the RCA against ground truth. Every run is published, including misses.

## Scenario contract (from `scenarios/01-worker-oom/scenario.yaml`)

- `alert`: the only input the investigator receives
- `root_cause`: hidden ground truth
- `must_identify`: required findings
- `acceptable_fixes`: advisory only for Sentinel
- `wrong_answers`: claims that fail the case

## Patterns relevant to Sentinel

- Known-fault fixtures with required findings and known wrong answers
- Separate diagnosis grading from suggested-fix grading
- Publish misses; do not rewrite ground truth after seeing the answer
- Blind or human check of judge verdicts if a model grader is ever added

## Adaptation to Sentinel tests

Do not import `lab.sh`, kind, or `runner/grade.py`. Encode the same contract in the existing frameworks:

- Backend: `python -m unittest discover -s tests -q` from `backend/`, especially `test_rca_scenarios.py`
- Frontend: `npm run test` and `npm run test:e2e`

A Sentinel scenario fixture should record: input evidence, required findings, forbidden wrong answers, and `executed_actions == []`. Live fault injection against a cluster needs separate authorisation and is out of scope for this skill pack.

## Patterns Sentinel must not import

- Fault injection against live or shared clusters
- LLM judge as a replacement for deterministic assertions
- Auto-grading of executable remediations
