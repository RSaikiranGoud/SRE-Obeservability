# Sentinel backend OOM incident

**Date:** 26 December 2026  
**Namespace:** `sentinel-ai-sre`  
**Previous limit:** 1536Mi  
**Approved limit:** 3Gi request 1Gi  
**Current pod:** `sentinel-7b5bc67964-f9tz6`

## What happened

The first historical reconciliation apply ran inside the backend pod and called `store.list(100000)` plus `store.get()`. `store.get()` attaches the last 100 audit events as `history`. Saving those get() results wrote `history` back into incident payloads.

Retired payloads then averaged 338 kB, with a maximum of 1.5 MB. The next `store.list(100000)` loaded roughly 240 MB of JSON. The backend exceeded the 1536Mi limit, was OOMKilled, and entered CrashLoopBackOff.

## Repair

1. Raised the live backend limit to 3Gi and request to 1Gi.
2. Stripped leaked `history` from 909 incident payloads. The audit table was left intact.
3. Finished the remaining 15 eligible retires with a low-memory apply that did not persist `history`.
4. Recorded the same 1Gi / 3Gi resources in `backend/deploy/deployment.yaml`, `charts/sentinel/values.yaml` and `charts/sentinel/values-enterprise.yaml`.

## Memory investigation

Measured after payload repair, with the backend Ready for more than seven hours:

| Measure | Value |
| --- | --- |
| Incident payload total | 13 MB |
| Payload rows containing `history` | 0 |
| Open / resolved / retired average payload | 7089 B / 4428 B / 5541 B |
| Collector cache series | 2510 |
| Last scan duration | 3.0 s |
| Current detector anomalies | 0 |
| Current RSS | 1291–1342 MiB |
| Peak RSS (`VmHWM`) | 2277304 kB (about 2.17 GiB) |
| Peak virtual size (`VmPeak`) | 2538608 kB |
| Restart count | 0 |

The 3Gi limit addresses legitimate workload demand. Peak RSS already exceeded the old 1536Mi ceiling after the history leak was removed. Each scan still loads the full incident store through `store.list(100000)`, and the collector retains a multi-thousand-series cache. After the `0.2.13` restart, current RSS is about 348–379 MiB and `VmHWM` is about 385 MiB. The raised limit is not masking unbounded growth: payload size is now small, `history` is absent from stored payloads, restart count is 0, and RSS has remained well below 3Gi.

## Residual risk

- `store.get()` still attaches history for reads. Callers must not save that object without removing `history`.
- A future scan that reloads every incident can still spike toward the observed 2.17 GiB peak.
- High availability is not claimed. The backend remains one replica with Recreate.
