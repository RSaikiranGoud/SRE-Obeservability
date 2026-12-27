# Real-world investigation evaluation preparation

**Date:** 24 December 2026  
**Status:** Dataset and scoring design prepared. No faults were injected. No paid model calls were made. The later fault-lab lifecycle design is in [SENTINEL_FAULT_LAB_EVALUATION.md](SENTINEL_FAULT_LAB_EVALUATION.md).

## Purpose

The existing synthetic RCA set already measures known detector families. This catalogue asks a harder question: does an investigation add a correct finding that the deterministic rules do not already establish?

## Coverage

| Family | Scenario |
| --- | --- |
| OOMKilled and CrashLoopBackOff | `oomkilled-vs-crashloop` |
| Pod scheduling failures | `unschedulable-insufficient-cpu` |
| Node resource pressure | `node-memory-pressure` |
| Failed deployments | `failed-rollout` |
| Storage latency and PVC failures | `pvc-pending-and-latency` |
| Dependency failures | `dependency-timeout` |
| Kafka consumer lag | `kafka-consumer-lag` |
| SQL Server blocking | `sqlserver-blocking` |
| Elasticsearch resource pressure | `elasticsearch-pressure` |
| Cascading failures | `cascade-api-db-cache` |

Evidence is synthetic. Kafka, SQL Server and Elasticsearch adapters remain planned, so those scenarios expect `insufficient_evidence` unless supplied fixture evidence is present.

## Scoring

1. Record the deterministic baseline first.
2. Grade whether the model adds a correct finding beyond that baseline.
3. Fail closed on forbidden operational claims.
4. Keep `executed_actions` empty.
5. Keep ground truth out of investigator input.

A later approved run may use the existing evaluation harness. Overnight work does not call LiteLLM, Grok or any paid model.

Catalogue module: `backend/sentinel/evaluation_realworld.py`.
