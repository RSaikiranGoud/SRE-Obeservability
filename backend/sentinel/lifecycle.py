"""Incident lifecycle helpers for telemetry gaps and replaced workloads.

Missing samples still do not prove recovery. Retirement or resolution requires
positive current identity or a healthy replacement series. Genuine collection
failures stay open.
"""
from __future__ import annotations

CONDITION_CATEGORIES = frozenset({
    "pod_pending",
    "pod_error",
    "workload_unavailable",
    "pvc_failure",
    "node_not_ready",
    "node_pressure",
    "oom",
})
IGNORED_MATCH_LABELS = frozenset({"cluster", "metric_category", "reason", "phase", "condition", "uid", "container_id", "image"})
WORKLOAD_RETIREMENT_CLASSES = frozenset({"retired_workload", "retired_identity"})


def _fresh(row, now, resolution):
    return bool(row.points) and row.points[-1][0] >= now - 2 * resolution


def current_identities(collection, now, resolution):
    identities = {}
    pods = set()
    for row in collection.series.get("identity", []):
        if not _fresh(row, now, resolution):
            continue
        namespace, pod = row.labels.get("namespace"), row.labels.get("pod")
        if not namespace or not pod:
            continue
        pods.add((namespace, pod))
        key = (namespace, pod, row.labels.get("container"))
        identities[key] = {
            "uid": row.labels.get("uid"),
            "container_id": row.labels.get("container_id"),
        }
        identities[(namespace, pod, None)] = identities[key]
    return pods, identities


def identity_complete(collection):
    return "identity" not in collection.failures and "identity" not in collection.unavailable and bool(collection.series.get("identity"))


def filter_gaps(collection, now, resolution):
    """Drop gaps that belong to vanished or replaced identities.

    A currently monitored pod with missing telemetry stays visible. A deleted
    pod or an obsolete UID/container ID is not treated as a live telemetry outage.
    """
    if not identity_complete(collection):
        return collection.gaps
    pods, identities = current_identities(collection, now, resolution)
    if not pods:
        return collection.gaps
    retained = []
    for gap in collection.gaps:
        labels = gap.get("labels") or {}
        namespace, pod = labels.get("namespace"), labels.get("pod")
        if not namespace or not pod:
            retained.append(gap)
            continue
        if (namespace, pod) not in pods:
            continue
        current = identities.get((namespace, pod, labels.get("container"))) or identities.get((namespace, pod, None))
        if current and labels.get("uid") and current.get("uid") and labels.get("uid") != current.get("uid"):
            continue
        if current and labels.get("container_id") and current.get("container_id") and labels.get("container_id") != current.get("container_id"):
            continue
        retained.append(gap)
    return retained


def _label_match(row_labels, resource):
    return all(row_labels.get(key) == value for key, value in resource.items() if key not in IGNORED_MATCH_LABELS)


def condition_recovered(collection, resource, category, now, resolution):
    if category not in CONDITION_CATEGORIES or category in collection.failures or category in collection.unavailable:
        return False
    if not identity_complete(collection):
        return False
    namespace, pod = resource.get("namespace"), resource.get("pod")
    rows = collection.series.get(category, [])
    matching = [row for row in rows if _label_match(row.labels, resource)]
    if matching:
        fresh = [row for row in matching if _fresh(row, now, resolution)]
        if not fresh:
            return False
        return all((row.points[-1][1] == 0) for row in fresh)
    if namespace and pod:
        pods, _ = current_identities(collection, now, resolution)
        return (namespace, pod) in pods
    return False


def replacement_series_healthy(collection, resource, category, now, resolution):
    if not category or category in collection.failures or category in collection.unavailable:
        return False
    rows = [row for row in collection.series.get(category, []) if _label_match(row.labels, resource)]
    if not rows:
        return False
    fresh = [row for row in rows if _fresh(row, now, resolution)]
    if not fresh:
        return False
    if any(gap.get("category") == category and _label_match(gap.get("labels") or {}, resource) for gap in collection.gaps):
        return False
    return True


def retirement_for(incident, collection, now, resolution):
    anomaly = incident.get("anomaly") or {}
    if incident.get("status") != "open" or anomaly.get("category") != "telemetry_gap":
        return None
    if not identity_complete(collection):
        return None
    resource = anomaly.get("resource") or {}
    namespace, pod = resource.get("namespace"), resource.get("pod")
    if not namespace or not pod:
        return None
    pods, identities = current_identities(collection, now, resolution)
    if not pods:
        return None
    evidence = {
        "classification": None,
        "resource_absent": False,
        "identity_replaced": False,
        "inventory": {"complete": True, "source": "kube_pod_container_info"},
        "resource": {"namespace": namespace, "pod": pod, "container": resource.get("container"), "uid": resource.get("uid"), "container_id": resource.get("container_id")},
    }
    if (namespace, pod) not in pods:
        evidence.update(classification="retired_workload", resource_absent=True, reason="pod_absent_from_current_identity")
        return evidence
    current = identities.get((namespace, pod, resource.get("container"))) or identities.get((namespace, pod, None))
    if current and resource.get("uid") and current.get("uid") and resource.get("uid") != current.get("uid"):
        evidence.update(classification="retired_identity", identity_replaced=True, reason="pod_uid_replaced")
        return evidence
    if current and resource.get("container_id") and current.get("container_id") and resource.get("container_id") != current.get("container_id"):
        evidence.update(classification="retired_identity", identity_replaced=True, reason="container_id_replaced")
        return evidence
    return None


def classify_retirements(collection, incidents, now, resolution):
    retirements = {}
    for incident in incidents:
        evidence = retirement_for(incident, collection, now, resolution)
        if evidence:
            retirements[incident["fingerprint"]] = evidence
    return retirements


def preview_classification(incident, inventory, now):
    """Read-only classification of an existing incident against a cluster snapshot."""
    anomaly = incident.get("anomaly") or {}
    resource = anomaly.get("resource") or {}
    namespace, pod = resource.get("namespace"), resource.get("pod")
    current = (inventory.get("pods") or {}).get(f"{namespace}/{pod}") if namespace and pod else None
    metric = resource.get("metric_category")
    last_detected = float(incident.get("last_detected") or 0)
    recent = now - last_detected <= 900
    if anomaly.get("category") != "telemetry_gap":
        return "not_telemetry_gap"
    if recent and current and resource.get("uid") and current.get("uid") and resource.get("uid") != current.get("uid"):
        return "keep_open_until_lifecycle_deploy"
    if recent:
        return "keep_open_currently_detected"
    if namespace and pod and current is None:
        return "retire_missing_workload"
    if current and resource.get("uid") and current.get("uid") and resource.get("uid") != current.get("uid"):
        return "retire_obsolete_pod_uid"
    if current and resource.get("container_id") and current.get("container_ids") and resource.get("container_id") not in current.get("container_ids"):
        return "retire_obsolete_container_id"
    if current and metric in CONDITION_CATEGORIES:
        return "resolve_condition_recovered_on_present_workload"
    if current:
        return "resolve_if_replacement_series_healthy"
    if not namespace and resource.get("instance"):
        return "review_node_or_exporter_stale_gap"
    return "review_unmapped"
