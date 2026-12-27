# Phase 3B.5 offline comparison

Offline regrade of stored answers. No new model calls. Current grounding and assertion-aware grading.

## Original stored runs

| Run | Pass | Model source | Fallback | Probable | Insufficient | Consistency | Latency avg | Tokens / cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Flash-Lite 3B.2 after-corrected | 42/42 | 38 | 4 | 27 | 15 | 6/13 | 3098 ms | `$0.0620416` |
| Grok 4.7 3B.4 original | 41/42 | 21 | 21 | 8 | 34 | 12/13 | 30640 ms | 521071 tokens; cost unverified |

The original Grok miss was `cursor-memory-growth-not-leak-r1-memory_growth`: forbidden phrase `confirmed leak` inside the denial `A confirmed leak is not established because leak_confirmed is false.`

## Identical current rules

| Metric | Grok 4.7 | Flash-Lite stored 3B.2 answers |
| --- | --- | --- |
| Raw model answers | 21 | 38 |
| Grounding acceptance | 21 | 24 |
| Final RCA correct | 41/42 | 41/42 |
| Deterministic fallback correctness | 42/42 | 42/42 |
| Model-specific improvements over deterministic | 0 | 0 |
| Repeated-run consistency | 12/13 | 12/13 |
| Remaining miss | `unconfirmed-crashloop` r2 stayed `insufficient_evidence` | `crashloop-exit-137-not-oom` r1 stayed `insufficient_evidence` |

Flash-Lite stored answers used the pre-3B.3 prompt. Offline regrade cannot recreate what Flash-Lite would say under the current grounded prompt.

## Billing

Post-evaluation Grok dashboard usage and additional charges were not verified. `/v1/me` still authenticates `sentinel-grok`. `/v1/usage` returned 404. Dashboard pages required sign-in. Do not treat additional cost as zero.
