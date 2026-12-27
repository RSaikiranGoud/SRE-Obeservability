# Sentinel investigation workflow

Sentinel investigations stay read-only. Recommendations are advisory. No model output is executed.

## Operator path

1. Open the command centre and identify the priority incident.
2. Open the incident and review verified evidence, timeline and related alerts.
3. Inspect stored RCA when a revision exists.
4. Reinvestigate only as an Operator or Administrator.
5. Record notes and a resolution summary after recovery is verified.

## Evidence

Evidence comes from the collector, Kubernetes inventory, optional logs and optional platform adapters. Model input stays numeric and redacted. Evidence references must match supplied paths. If evidence is missing, RCA status stays `insufficient_evidence` or `probable`.

## Correlation

Cross-platform correlation requires the same cluster and environment plus dependency evidence. Temporal proximity alone does not claim causation. Original incident IDs and source evidence stay intact. A primary incident can list secondary symptoms.

## Demonstration versus live

Local demonstration incidents use `INC-*` identifiers and simulated intelligence labels. Live incidents use backend UUIDs and `open|resolved|retired` lifecycle states. Do not mix those identities.

## Recovery and retirement

An incident resolves after clean observations according to the detector lifecycle. Retirement is a separate recorded state. Historical bulk reconciliation stays disabled unless separately approved.
