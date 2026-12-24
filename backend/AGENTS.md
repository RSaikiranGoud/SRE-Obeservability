# Python SRE agent guidance

This directory contains the existing Phase 1 read-only Sentinel service, imported with explicit user authorization. Preserve the frontend at the repository root.

Frontend integration may read existing `/api/v1` endpoints through a same-origin proxy. Do not add browser-facing credentials, CORS wildcards, arbitrary PromQL from clients, or write APIs for infrastructure. Preserve audit and investigation history. Keep simulated frontend incident data separate until a later approved phase connects pages to live APIs.

Infrastructure observation remains read-only. Never execute model recommendations or commit credentials, kubeconfigs or private keys. Previous container logs require explicit opt-in. Preserve incident audit and investigation history. Keep the five-minute scan interval and seven-day baseline unless a task explicitly changes them. Use the existing CNPG cluster; do not create a replacement or change LiteLLM or monitoring infrastructure as part of routine backend work.

Production investigation model calls stay on the configured LiteLLM gateway. The Cursor SDK adapter in `sentinel/evaluation_cursor.py` is evaluation-only and optional. Install it from `requirements-eval.txt` only when running approved local multi-model evaluation.

Run relevant backend regression tests from this directory with `python -m unittest discover -s tests -q`. Collector or cache-retention changes also require the extended cache-compaction simulation: `SENTINEL_EXTENDED_REGRESSION=1 python -m unittest tests.test_cache_compaction -q`. Major releases run the full backend suite, including that extended regression. PostgreSQL integration tests require a dedicated disposable database through SENTINEL_TEST_POSTGRES_URL; never use the live Sentinel database. Deployment requires explicit user authorization. Historical evidence under artifacts is not a current health check.
