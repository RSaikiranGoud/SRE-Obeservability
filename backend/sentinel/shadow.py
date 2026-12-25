"""Default-off detector shadow validation.

Shadow evaluation records candidate detector output without persisting incidents,
changing lifecycle state, calling models, notifying, or remediating.
"""
from __future__ import annotations

SHADOW_RESOURCE_LIMIT = 50
SHADOW_DIAGNOSTIC_LIMIT = 50


def _resource_key(resource):
    labels = resource or {}
    parts = [
        labels.get("namespace") or "",
        labels.get("pod") or labels.get("deployment") or labels.get("instance") or labels.get("device") or "",
        labels.get("container") or "",
        labels.get("metric_category") or labels.get("category") or "",
    ]
    return "/".join(part for part in parts if part) or "unscoped"


def _bounded_resources(items, limit=SHADOW_RESOURCE_LIMIT):
    seen = []
    found = set()
    for item in items:
        key = _resource_key(item)
        if key in found:
            continue
        found.add(key)
        seen.append(key)
        if len(seen) >= limit:
            break
    return seen


def build_shadow_report(anomalies, incidents, recoverable, retirements, now):
    """Compare candidate detector output with stored incidents. Does not write."""
    existing = {item["fingerprint"]: item for item in incidents}
    active = {anomaly.fingerprint: anomaly for anomaly in anomalies}
    categories = {}
    for anomaly in anomalies:
        categories[anomaly.category] = categories.get(anomaly.category, 0) + 1
    proposed_new = [anomaly for fingerprint, anomaly in active.items() if fingerprint not in existing or existing[fingerprint].get("status") != "open"]
    unchanged = [anomaly for fingerprint, anomaly in active.items() if fingerprint in existing and existing[fingerprint].get("status") == "open"]
    would_resolve = []
    would_retire = []
    for fingerprint, incident in existing.items():
        if incident.get("status") != "open" or fingerprint in active:
            continue
        retirement = (retirements or {}).get(fingerprint)
        if retirement:
            would_retire.append(incident)
        elif fingerprint in (recoverable or set()):
            would_resolve.append(incident)
    diagnostics = []
    for anomaly in proposed_new[:SHADOW_DIAGNOSTIC_LIMIT]:
        diagnostics.append({
            "action": "propose_incident",
            "category": anomaly.category,
            "resource": _resource_key(anomaly.resource),
            "fingerprint": anomaly.fingerprint,
        })
    remaining = SHADOW_DIAGNOSTIC_LIMIT - len(diagnostics)
    for incident in would_resolve[:remaining]:
        anomaly = incident.get("anomaly") or {}
        diagnostics.append({
            "action": "propose_resolution",
            "category": anomaly.get("category"),
            "resource": _resource_key(anomaly.get("resource")),
            "id": incident.get("id"),
        })
    remaining = SHADOW_DIAGNOSTIC_LIMIT - len(diagnostics)
    for incident in would_retire[:remaining]:
        anomaly = incident.get("anomaly") or {}
        diagnostics.append({
            "action": "propose_retirement",
            "category": anomaly.get("category"),
            "resource": _resource_key(anomaly.get("resource")),
            "id": incident.get("id"),
        })
    return {
        "enabled": True,
        "evaluated_at": now,
        "persisted": False,
        "ai_calls": 0,
        "notifications": 0,
        "executed_actions": [],
        "proposed_incidents": len(anomalies),
        "proposed_categories": categories,
        "affected_resources": _bounded_resources([anomaly.resource | {"category": anomaly.category} for anomaly in anomalies]),
        "proposed_resolutions": len(would_resolve),
        "proposed_retirements": len(would_retire),
        "candidate_vs_existing": {
            "existing_open": sum(1 for item in incidents if item.get("status") == "open"),
            "candidate_active": len(anomalies),
            "new": len(proposed_new),
            "unchanged": len(unchanged),
            "would_resolve": len(would_resolve),
            "would_retire": len(would_retire),
        },
        "diagnostics": diagnostics,
        "truncated": {
            "resources": max(0, len({_resource_key(anomaly.resource | {"category": anomaly.category}) for anomaly in anomalies}) - SHADOW_RESOURCE_LIMIT),
            "diagnostics": max(0, len(proposed_new) + len(would_resolve) + len(would_retire) - len(diagnostics)),
        },
    }


def disabled_shadow_report():
    return {
        "enabled": False,
        "persisted": False,
        "ai_calls": 0,
        "notifications": 0,
        "executed_actions": [],
        "proposed_incidents": 0,
        "proposed_categories": {},
        "affected_resources": [],
        "proposed_resolutions": 0,
        "proposed_retirements": 0,
        "candidate_vs_existing": {},
        "diagnostics": [],
        "truncated": {"resources": 0, "diagnostics": 0},
    }
