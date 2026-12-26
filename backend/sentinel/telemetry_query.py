"""Server-owned telemetry catalogue. Clients cannot supply PromQL, URLs or credentials."""

from .prometheus import QueryError

ALLOWED_STEPS = frozenset({30, 60, 300, 900})
ALLOWED_SOURCES = frozenset({"prometheus", "thanos"})
ALLOWED_MODES = frozenset({"instant", "range"})
MAX_RANGE_SECONDS = 30 * 24 * 3600
MAX_POINTS = 2000
FORBIDDEN_QUERY_KEYS = frozenset({"query", "url", "endpoint", "token", "password", "authorization"})

CATALOGUE = {
    "memory": {
        "name": "Node memory usage",
        "unit": "%",
        "query": '100 * (1 - sum(node_memory_MemAvailable_bytes{job="node-exporter"}) / sum(node_memory_MemTotal_bytes{job="node-exporter"}))',
    },
    "cpu": {
        "name": "Node CPU usage",
        "unit": "%",
        "query": '100 * (1 - avg(rate(node_cpu_seconds_total{job="node-exporter",mode="idle"}[5m])))',
    },
    "ready-nodes": {
        "name": "Ready nodes",
        "unit": "nodes",
        "query": 'sum(kube_node_status_condition{job="kube-state-metrics",condition="Ready",status="true"})',
    },
    "running-pods": {
        "name": "Running pods",
        "unit": "pods",
        "query": 'sum(kube_pod_status_phase{job="kube-state-metrics",phase="Running"})',
    },
    "restarts": {
        "name": "Container restarts",
        "unit": "restarts/h",
        "query": 'sum(increase(kube_pod_container_status_restarts_total{job="kube-state-metrics"}[1h]))',
    },
    "scrape-health": {
        "name": "Healthy scrape targets",
        "unit": "%",
        "query": "100 * sum(up) / count(up)",
    },
    "node-cpu": {
        "name": "Node CPU utilization",
        "unit": "%",
        "query": '100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])))',
    },
    "node-memory": {
        "name": "Node memory utilization",
        "unit": "%",
        "query": "100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)",
    },
    "pending-pods": {
        "name": "Pending pods",
        "unit": "pods",
        "query": 'sum(kube_pod_status_phase{phase="Pending"})',
    },
    "node-not-ready": {
        "name": "Nodes not ready",
        "unit": "nodes",
        "query": 'sum(kube_node_status_condition{condition="Ready",status="false"})',
    },
    "node-disk": {
        "name": "Node filesystem utilization",
        "unit": "%",
        "query": '100 * (1 - node_filesystem_avail_bytes{fstype!~"tmpfs|overlay|squashfs"} / node_filesystem_size_bytes{fstype!~"tmpfs|overlay|squashfs"})',
    },
    "node-network": {
        "name": "Node network throughput",
        "unit": "B/s",
        "query": 'sum by (instance) (rate(node_network_receive_bytes_total{device!~"lo|veth.*|cali.*|vxlan.*"}[5m]) + rate(node_network_transmit_bytes_total{device!~"lo|veth.*|cali.*|vxlan.*"}[5m]))',
    },
    "workload-unavailable": {
        "name": "Unavailable workload replicas",
        "unit": "replicas",
        "query": "sum(kube_deployment_status_replicas_unavailable)",
    },
    "pod-restarts": {
        "name": "Container restarts by pod",
        "unit": "restarts",
        "query": "sum by (namespace, pod) (increase(kube_pod_container_status_restarts_total[1h]))",
    },
}

PANEL_CATALOGUE = {
    "ready-nodes": "ready-nodes",
    "running-pods": "running-pods",
    "window-restarts": "restarts",
    "unavailable-workloads": "workload-unavailable",
    "memory-capacity": "node-memory",
    "memory-ranking": "node-memory",
    "memory-trend": "node-memory",
    "cpu-ranking": "node-cpu",
    "cpu-trend": "node-cpu",
    "disk-ranking": "node-disk",
    "disk-trend": "node-disk",
    "network-trend": "node-network",
    "restarts-table": "pod-restarts",
    "pending-pods": "pending-pods",
    "nodes-not-ready": "node-not-ready",
    "scrape-health": "scrape-health",
    "p-0": "node-cpu",
    "p-1": "node-memory",
    "p-2": "restarts",
    "Node CPU utilization": "node-cpu",
    "Node memory utilization": "node-memory",
    "Pod restart rate": "restarts",
    "Ready nodes": "ready-nodes",
    "Running pods": "running-pods",
    "Restarts in selected window": "restarts",
    "Unavailable workloads": "workload-unavailable",
    "Peak node memory utilization": "node-memory",
    "Memory utilization by node": "node-memory",
    "Memory pressure over time": "node-memory",
    "CPU utilization by node": "node-cpu",
    "CPU utilization over time": "node-cpu",
    "Filesystem utilization by node": "node-disk",
    "Filesystem utilization over time": "node-disk",
    "Network throughput over time": "node-network",
    "Container restarts by pod": "pod-restarts",
    "Pending pods": "pending-pods",
    "Nodes not ready": "node-not-ready",
    "Healthy scrape targets": "scrape-health",
}


def catalogue_payload(settings):
    sources = []
    if settings.prometheus_url:
        sources.append({"id": "prometheus", "configured": True})
    else:
        sources.append({"id": "prometheus", "configured": False})
    sources.append({"id": "thanos", "configured": bool(settings.thanos_url)})
    return {
        "enabled": bool(settings.telemetry_query_enabled),
        "environment": settings.cluster,
        "sources": sources,
        "queries": [
            {"id": key, "name": item["name"], "unit": item["unit"]}
            for key, item in CATALOGUE.items()
        ],
        "panel_map": PANEL_CATALOGUE,
        "steps": sorted(ALLOWED_STEPS),
        "max_range_seconds": MAX_RANGE_SECONDS,
    }


def source_url(settings, source):
    if source == "prometheus":
        return settings.prometheus_url
    if source == "thanos":
        return settings.thanos_url
    raise ValueError("unsupported_telemetry_source")


def validate_request(settings, params):
    unexpected = FORBIDDEN_QUERY_KEYS.intersection(params)
    if unexpected:
        raise ValueError("client_query_rejected")
    query_id = (params.get("id") or "").strip()
    source = (params.get("source") or "prometheus").strip().lower()
    mode = (params.get("mode") or "range").strip().lower()
    environment = (params.get("environment") or settings.cluster).strip()
    if query_id not in CATALOGUE:
        raise ValueError("unknown_telemetry_query")
    if source not in ALLOWED_SOURCES:
        raise ValueError("unsupported_telemetry_source")
    if mode not in ALLOWED_MODES:
        raise ValueError("unsupported_telemetry_mode")
    if environment != settings.cluster:
        raise ValueError("environment_isolation")
    if not source_url(settings, source):
        raise ValueError("telemetry_source_unconfigured")
    if mode == "instant":
        at = params.get("time")
        if at is not None and (not str(at).isdigit() or len(str(at)) != 10):
            raise ValueError("invalid_telemetry_query")
        return {"id": query_id, "source": source, "mode": mode, "time": int(at) if at else None}
    start = str(params.get("start") or "")
    end = str(params.get("end") or "")
    step = str(params.get("step") or "")
    if not start.isdigit() or not end.isdigit() or len(start) != 10 or len(end) != 10:
        raise ValueError("invalid_telemetry_query")
    if step not in {str(value) for value in ALLOWED_STEPS}:
        raise ValueError("invalid_telemetry_step")
    start_i, end_i, step_i = int(start), int(end), int(step)
    if end_i < start_i or end_i - start_i > MAX_RANGE_SECONDS:
        raise ValueError("telemetry_range_exceeded")
    points = ((end_i - start_i) // step_i) + 1
    if points > MAX_POINTS:
        raise ValueError("telemetry_resolution_exceeded")
    return {"id": query_id, "source": source, "mode": mode, "start": start_i, "end": end_i, "step": step_i}


def series_payload(rows):
    result = []
    for row in rows:
        result.append({
            "metric": row.labels,
            "values": [[ts, str(value)] for ts, value in row.points],
        })
    return result


async def execute_query(settings, client, params):
    if not settings.telemetry_query_enabled:
        raise PermissionError("live_api_disabled")
    request = validate_request(settings, params)
    item = CATALOGUE[request["id"]]
    base = source_url(settings, request["source"])
    try:
        if request["mode"] == "instant":
            rows = await client.instant(item["query"], request["time"], base=base)
            result_type = "vector"
            payload = [{"metric": row.labels, "value": [row.points[-1][0], str(row.points[-1][1])] if row.points else None} for row in rows]
        else:
            rows = await client.range(item["query"], request["start"], request["end"], request["step"], base=base)
            result_type = "matrix"
            payload = series_payload(rows)
    except QueryError as exc:
        raise RuntimeError(str(exc)) from None
    status = "empty" if not payload else "ok"
    return {
        "status": status,
        "source": request["source"],
        "environment": settings.cluster,
        "id": request["id"],
        "name": item["name"],
        "unit": item["unit"],
        "mode": request["mode"],
        "data": {"resultType": result_type, "result": payload},
    }
