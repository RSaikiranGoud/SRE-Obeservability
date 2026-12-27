# Sentinel architectural reference assessment

**Date:** 23 December 2026  
**Mode:** read-only review of public repositories and local Sentinel source. No application import, no setup scripts, no live cluster access.  
**Authority:** existing Sentinel frontend and `backend/` architecture.

Commit pins and per-repository notes: [docs/references/](references/README.md).

## Verdict

Use the five projects as **pattern references**. Do not vendor their applications, operators, Helm charts or agent runtimes.

Sentinel already has the core loop those projects illustrate: collect metrics, detect deterministically, persist incidents, investigate with read-only Kubernetes evidence, optionally ask a model for advisory RCA, and refuse execution.

## Comparison

| Concern | Sentinel today | Useful reference | Do not adopt |
| --- | --- | --- | --- |
| Investigation loop | FastAPI investigator, bounded evidence, LiteLLM optional | HolmesGPT read-only tools and output budgets | HolmesGPT app, live eval cluster setup |
| Orchestration | In-process engine, one worker | Aurora structured RCA and published grading | LangGraph, Celery, Flask, Memgraph, Vault, auto-fix PRs |
| Kubernetes diagnosis | GET/list clients, workload and resource discovery | K8sGPT analyzer coverage and anonymize-before-LLM | K8sGPT operator or binary in-cluster |
| Alert enrichment | Backend incidents from detectors; frontend alerts still mock | Robusta enrichment and change correlation | Robusta runner, sinks, self-healing |
| Evaluation | unittest RCA scenarios, Vitest, Playwright | Holmes `expected_output`; Aurora Lab `must_identify` / `wrong_answers` / publish misses | kind labs, LLM judge as the default gate, pytest live evals |

## HolmesGPT

Adopt: evidence before conclusion; bounded tool output; fixture evals with required findings; regression cases that must keep passing.

Adapt to: `backend/tests/test_rca_scenarios.py`, `test_workload_investigation.py`, mocked investigator. No `RUN_LIVE=true`, no `kubectl apply`.

## Aurora

Adopt: structured RCA, read-only command policy as a safety idea, public scoring including failures.

Reject: LangGraph agents, sandboxed shell, multi-cloud connectors, additional databases, remediation Actions.

## K8sGPT

Adopt: deterministic analyzers first; LLM explanation second; redact identifying data; cover pods, workloads, services, routes, storage and nodes.

Sentinel already implements much of this. Extend `kubernetes.py`, `workload_investigation.py` and `resource_discovery.py` rather than embedding K8sGPT.

## Robusta

Adopt: attach Kubernetes context to an incident; correlate a failure with a rollout only when evidence supports it.

Reject: Alertmanager webhook processor as a new service, log-heavy enrichment by default, self-healing playbooks.

## Aurora Lab

Adopt: known-fault fixtures, required findings, known wrong answers, separate diagnosis from suggested fixes, keep misses visible.

Adapt to existing unittest / Vitest / Playwright. Do not run `lab.sh` or inject faults into a cluster as part of this pack.

## Integration implication

Phase 1 remains: secure same-origin connectivity to the existing FastAPI service, token server-side, adapters, no page switch to live backend mode, no new model calls. Reference architectures do not change that sequence.

## Licence summary

| Project | Licence | Use in Sentinel |
| --- | --- | --- |
| HolmesGPT, Aurora, K8sGPT, Aurora Lab | Apache-2.0 | Pattern notes only |
| Robusta | MIT | Pattern notes only |
| Installed skills | MIT or Apache-2.0; security-review OWASP material CC BY-SA 4.0 | Copied with licence and NOTICE files |
