---
name: sentinel-anomaly-detection
description: Maintain Sentinel deterministic anomaly detectors and baselines. Use when changing detectors, thresholds, incident fingerprints, telemetry-gap findings, or tests for CPU, memory, disk, network, workload or PostgreSQL signals.
---

# Sentinel anomaly detection

Detectors are deterministic and live in `backend/sentinel/detectors.py`. Documented behaviour is in `backend/docs/ARCHITECTURE.md`. The model does not create incidents and cannot overwrite deterministic severity.

## Current signals

- CPU spike vs median, MAD, p99 and seasonal envelope
- CPU saturation and throttling
- Memory growth and OOM risk
- Disk utilisation and linear fill forecast
- Network traffic and errors
- Restarts, OOMKilled, CrashLoop-class waiting reasons
- Node, PVC, target and PostgreSQL availability/performance
- Telemetry gaps and collection failures as first-class findings

## Rules

- Keep the five-minute scan interval and seven-day baseline unless a task explicitly changes them.
- Memory growth is never a confirmed leak.
- Absence of a series does not resolve an incident.
- First-time absent optional metric families are unavailable, not infrastructure failures.
- Frontend fixture anomalies are not detector output.
- New metric families or demo-only names (`sqlserver_*`, Kafka lag, HTTP histograms) need an explicit catalogue change and tests.
- Cover detector changes in `backend/tests/test_detectors.py` and related unittest modules.

## Do not

- Replace detectors with an LLM classifier
- Persist baselines in a new database without approval
- Tune production thresholds against a live cluster unless authorised
