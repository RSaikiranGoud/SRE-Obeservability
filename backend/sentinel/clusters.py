"""Cluster and environment registry. Tenant isolation is not claimed."""
from __future__ import annotations

import json
import re

CLUSTER_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$")


def _valid(value):
    return bool(value) and bool(CLUSTER_ID.match(value))


def registry(settings):
    items = [{"id": settings.cluster, "environment": settings.environment, "local": True, "collector": "this_instance"}]
    raw = getattr(settings, "cluster_registry", "") or ""
    if raw:
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise ValueError("cluster_registry must be JSON") from exc
        if not isinstance(parsed, list):
            raise ValueError("cluster_registry must be a list")
        seen = {settings.cluster}
        for entry in parsed:
            if not isinstance(entry, dict):
                raise ValueError("cluster_registry entries must be objects")
            cluster_id = str(entry.get("id") or "")
            environment = str(entry.get("environment") or settings.environment)
            if not _valid(cluster_id) or not _valid(environment):
                raise ValueError("cluster_registry contains an invalid identity")
            if cluster_id in seen:
                continue
            seen.add(cluster_id)
            items.append({
                "id": cluster_id,
                "environment": environment,
                "local": False,
                "collector": "unconfigured",
            })
    return {
        "items": items,
        "current": settings.cluster,
        "environment": settings.environment,
        "tenant_isolation": False,
        "cross_cluster_collection": False,
    }


def allowed_cluster(settings, cluster):
    if not cluster:
        return True
    return cluster in {item["id"] for item in registry(settings)["items"]}


def incident_in_scope(incident, settings, cluster=None, environment=None):
    resource = ((incident.get("anomaly") or {}).get("resource") or {})
    incident_cluster = resource.get("cluster") or settings.cluster
    incident_environment = resource.get("environment") or settings.environment
    if cluster and incident_cluster != cluster:
        return False
    if environment and incident_environment != environment:
        return False
    if incident_cluster != settings.cluster:
        return False
    return True


def scope_request(settings, cluster=None, environment=None):
    if cluster and not allowed_cluster(settings, cluster):
        raise ValueError("unknown_cluster")
    if environment and not _valid(environment):
        raise ValueError("unknown_environment")
    if cluster and cluster != settings.cluster:
        return {"available": False, "reason": "cluster_not_collected_by_this_instance", "items": []}
    return {"available": True, "reason": None}
