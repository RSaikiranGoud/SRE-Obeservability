"""Bounded incident correlation. Original incident IDs and evidence stay intact."""
from __future__ import annotations

WINDOW_SECONDS = 1800
PRIMARY_RANK = {
    "pod_unschedulable": 100,
    "oom_killed": 95,
    "sqlserver_blocking": 94,
    "postgresql_blocking": 94,
    "postgresql_connections": 93,
    "sqlserver_unavailable": 92,
    "postgresql_unavailable": 92,
    "kafka_offline_partitions": 91,
    "elasticsearch_disk": 90,
    "pod_error": 90,
    "kafka_broker_health": 88,
    "node_pressure": 86,
    "elasticsearch_jvm": 84,
    "kafka_consumer_lag": 72,
    "pod_restarts": 70,
    "tracing_error_spans": 68,
    "pod_not_ready": 60,
    "container_creating": 55,
    "workload_unavailable": 50,
    "pod_pending": 45,
    "tracing_slow_spans": 42,
    "throttling": 40,
    "telemetry_gap": 10,
}

PLATFORM_PREFIXES = ("sqlserver_", "postgresql_", "kafka_", "elasticsearch_", "tracing_")
APPLICATION_CATEGORIES = {
    "pod_error", "pod_restarts", "pod_not_ready", "workload_unavailable", "cpu_spike",
    "cpu_saturation", "throttling", "service_failure", "dependency_failure",
    "tracing_error_spans", "tracing_slow_spans", "kafka_consumer_lag", "kafka_missing_consumers",
}
DEPENDENCY_PAIRS = (
    ({"sqlserver_blocking", "sqlserver_deadlocks", "sqlserver_long_queries", "postgresql_blocking", "postgresql_long_transactions"}, {"pod_not_ready", "workload_unavailable", "cpu_saturation", "tracing_slow_spans", "service_failure", "dependency_failure"}),
    ({"sqlserver_unavailable", "postgresql_unavailable", "postgresql_connections", "sqlserver_capacity"}, {"pod_restarts", "pod_error", "workload_unavailable", "dependency_failure"}),
    ({"kafka_broker_health", "kafka_offline_partitions", "kafka_under_replicated", "kafka_missing_consumers"}, {"kafka_consumer_lag", "pod_error", "workload_unavailable", "service_failure"}),
    ({"elasticsearch_cluster_health", "elasticsearch_disk", "elasticsearch_jvm", "elasticsearch_thread_pool", "elasticsearch_allocation"}, {"pod_error", "tracing_error_spans", "service_failure", "workload_unavailable"}),
    ({"node_pressure", "node_not_ready", "pod_unschedulable", "throttling"}, {"cpu_saturation", "cpu_spike", "pod_not_ready", "workload_unavailable", "tracing_slow_spans"}),
)


def _resource(incident):
    return ((incident.get("anomaly") or {}).get("resource") or {})


def _category(incident):
    return (incident.get("anomaly") or {}).get("category")


def _scope(incident):
    resource = _resource(incident)
    return resource.get("cluster") or "", resource.get("environment") or ""


def same_scope(left, right):
    left_cluster, left_env = _scope(left)
    right_cluster, right_env = _scope(right)
    if left_cluster and right_cluster and left_cluster != right_cluster:
        return False
    if left_env and right_env and left_env != right_env:
        return False
    return True


def _evidence(incident):
    return ((incident.get("anomaly") or {}).get("evidence") or incident.get("evidence") or {})


def dependency_evidence(left, right):
    if not same_scope(left, right):
        return False
    categories = {_category(left), _category(right)}
    if not any(categories & sources and categories & symptoms for sources, symptoms in DEPENDENCY_PAIRS):
        return False
    evidence = {**_evidence(left), **_evidence(right)}
    return bool(evidence)


def related(left, right):
    if not same_scope(left, right):
        return False
    if dependency_evidence(left, right):
        return True
    a, b = _resource(left), _resource(right)
    if not a.get("namespace") or a.get("namespace") != b.get("namespace"):
        return False
    if a.get("pod") and b.get("pod") and a.get("pod") == b.get("pod"):
        return True
    if a.get("deployment") and b.get("deployment") and a.get("deployment") == b.get("deployment"):
        return True
    for deployment, pod in ((a.get("deployment"), b.get("pod")), (b.get("deployment"), a.get("pod"))):
        if deployment and pod and (pod == deployment or pod.startswith(deployment + "-")):
            return True
    return False


def overlapping(left, right, window=WINDOW_SECONDS):
    left_start = float(left.get("first_detected") or left.get("last_detected") or 0)
    right_start = float(right.get("first_detected") or right.get("last_detected") or 0)
    left_end = float(left.get("last_detected") or left_start)
    right_end = float(right.get("last_detected") or right_start)
    return left_start <= right_end + window and right_start <= left_end + window


def primary_score(incident):
    rca = ((incident.get("diagnosis") or {}).get("rca") or {})
    confirmed = 20 if rca.get("diagnosis_status") == "confirmed" else 0
    return confirmed + PRIMARY_RANK.get(_category(incident), 0)


def correlate(incidents, now=None, window=WINDOW_SECONDS):
    open_items = [item for item in incidents if item.get("status") == "open"]
    parent = {item["id"]: item["id"] for item in open_items}

    def find(key):
        while parent[key] != key:
            parent[key] = parent[parent[key]]
            key = parent[key]
        return key

    def union(left, right):
        a, b = find(left), find(right)
        if a != b:
            parent[b] = a

    for i, left in enumerate(open_items):
        for right in open_items[i + 1:]:
            if related(left, right) and overlapping(left, right, window):
                union(left["id"], right["id"])

    groups = {}
    for item in open_items:
        groups.setdefault(find(item["id"]), []).append(item)

    assignments = {}
    for members in groups.values():
        if len(members) < 2:
            continue
        primary = max(members, key=lambda item: (primary_score(item), -float(item.get("first_detected") or 0)))
        related_ids = [item["id"] for item in members]
        timeline = sorted(
            [{"id": item["id"], "category": _category(item), "first_detected": item.get("first_detected"), "last_detected": item.get("last_detected"), "summary": (item.get("anomaly") or {}).get("summary")} for item in members],
            key=lambda row: float(row.get("first_detected") or 0),
        )
        for item in members:
            assignments[item["id"]] = {
                "group_id": primary["id"],
                "primary_id": primary["id"],
                "role": "primary" if item["id"] == primary["id"] else "symptom",
                "related_ids": related_ids,
                "reason": "dependency_evidence" if any(dependency_evidence(item, other) for other in members if other["id"] != item["id"]) else "shared_workload_identity",
                "causation_claimed": False,
                "confidence": 0.62 if any(dependency_evidence(item, other) for other in members if other["id"] != item["id"]) else 0.8,
                "timeline": timeline,
                "operator_notification": "primary" if item["id"] == primary["id"] else "suppressed_duplicate",
                "correlated_at": now,
            }
    return assignments
