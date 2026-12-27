# Aurora architectural reference

- URL: https://github.com/Arvo-AI/aurora
- Reviewed commit: `fcef1fe9fcf6fef71b5642468359fb421bb0b15b`
- Licence: Apache-2.0
- Review date: 23 December 2026
- Mode: README and public architecture description only. No install, Helm, Vault, or `make` targets.

## What it is

Aurora is an AI SRE platform: Flask API, Celery workers, LangGraph agents, Next.js UI, PostgreSQL, Redis, Memgraph, Vault, and optional auto-remediation (fix PRs, postmortems, notifications).

## Patterns relevant to Sentinel

- Alert-triggered investigation with a structured RCA
- Read-only cluster command policy (`observability_only`) as a safety idea
- Guardrails on agent commands and prompt injection
- Published evaluation against known faults (see aurora-lab)

## Patterns Sentinel must not import

- LangGraph, Flask, Celery, Memgraph, Redis, Vault, or a second UI
- Sandboxed shell execution of `kubectl`, `aws`, `az`, `gcloud`
- Auto-remediation, fix PRs, or postmortem generation as product behaviour
- Additional databases or secret stores
- Kubeconfig upload

Existing Sentinel architecture remains authoritative: FastAPI investigator, LiteLLM optional, `executed_actions` always empty, no executor.
