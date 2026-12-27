"""Read-only Elasticsearch cluster APIs. Settings and indices are never modified."""
from __future__ import annotations

import ssl
import httpx

from .intelligence import evaluate_elasticsearch
from .models import Anomaly

MAX_BYTES = 1_000_000
PATHS = {
    "health": "/_cluster/health",
    "nodes": "/_nodes/stats/jvm,fs,thread_pool,indices",
    "shards": "/_cat/shards?format=json&h=index,shard,prirep,state",
}


class ElasticsearchError(Exception):
    pass


def snapshot_from_payloads(health, nodes, shards):
    status = (health or {}).get("status")
    unassigned = int((health or {}).get("unassigned_shards") or 0)
    node_map = ((nodes or {}).get("nodes") or {})
    heap = 0
    disk = 0
    rejected = 0
    queue = 0
    gc = 0
    search_latency = 0
    index_latency = 0
    for node in node_map.values():
        jvm = ((node.get("jvm") or {}).get("mem") or {})
        heap = max(heap, float(jvm.get("heap_used_percent") or 0))
        collectors = ((node.get("jvm") or {}).get("gc") or {}).get("collectors") or {}
        gc += sum(int((item or {}).get("collection_count") or 0) for item in collectors.values())
        fs = ((node.get("fs") or {}).get("total") or {})
        total = float(fs.get("total_in_bytes") or 0)
        available = float(fs.get("available_in_bytes") or 0)
        if total:
            disk = max(disk, 100 * (1 - available / total))
        pools = node.get("thread_pool") or {}
        for pool in pools.values():
            rejected += int(pool.get("rejected") or 0)
            queue = max(queue, int(pool.get("queue") or 0))
        indices = node.get("indices") or {}
        search = indices.get("search") or {}
        indexing = indices.get("indexing") or {}
        query_total = float(search.get("query_total") or 0) or 1
        index_total = float(indexing.get("index_total") or 0) or 1
        search_latency = max(search_latency, float(search.get("query_time_in_millis") or 0) / query_total)
        index_latency = max(index_latency, float(indexing.get("index_time_in_millis") or 0) / index_total)
    shard_rows = shards or []
    unassigned = max(unassigned, sum(1 for row in shard_rows if str(row.get("state", "")).upper() == "UNASSIGNED"))
    relocating = int((health or {}).get("relocating_shards") or 0) + sum(1 for row in shard_rows if str(row.get("state", "")).upper() == "RELOCATING")
    initializing = int((health or {}).get("initializing_shards") or 0) + sum(1 for row in shard_rows if str(row.get("state", "")).upper() == "INITIALIZING")
    expected = int((health or {}).get("number_of_nodes") or len(node_map))
    return {
        "cluster_status": status,
        "unassigned_shards": unassigned,
        "relocating_shards": relocating,
        "initializing_shards": initializing,
        "allocation_issues": unassigned + relocating + initializing,
        "jvm_heap_percent": heap,
        "gc_collections": gc,
        "disk_used_percent": round(disk, 1),
        "search_latency_ms": round(search_latency, 1),
        "index_latency_ms": round(index_latency, 1),
        "thread_pool_queue": queue,
        "thread_pool_rejected": rejected,
        "nodes_available": len(node_map),
        "nodes_unavailable": max(0, expected - len(node_map)),
    }


async def collect_elasticsearch(settings, transport=None, payloads=None, now=0):
    if not settings.elasticsearch_url and payloads is None:
        return {"configured": False, "health": "unconfigured", "findings": [], "error": "endpoint_not_configured"}
    try:
        if payloads is None:
            payloads = await fetch_payloads(settings, transport)
        snapshot = snapshot_from_payloads(payloads.get("health"), payloads.get("nodes"), payloads.get("shards"))
        findings = evaluate_elasticsearch(snapshot)
        if snapshot.get("nodes_unavailable", 0) > 0 or snapshot.get("nodes_available", 0) <= 0:
            findings.append({
                "source": "elasticsearch",
                "category": "elasticsearch_node_availability",
                "severity": "critical",
                "summary": "One or more Elasticsearch nodes did not report stats.",
                "evidence": {"nodes_available": snapshot.get("nodes_available"), "nodes_unavailable": snapshot.get("nodes_unavailable")},
                "read_only": True,
                "executed_actions": [],
            })
        if snapshot.get("gc_collections", 0) >= 1000:
            findings.append({
                "source": "elasticsearch",
                "category": "elasticsearch_gc",
                "severity": "warning",
                "summary": "Garbage collection activity is elevated.",
                "evidence": {"gc_collections": snapshot["gc_collections"]},
                "read_only": True,
                "executed_actions": [],
            })
        return {
            "configured": True,
            "health": snapshot.get("cluster_status") or "unknown",
            "snapshot": snapshot,
            "findings": findings,
            "error": None,
            "observed_at": now,
            "read_only": True,
        }
    except Exception:
        return {"configured": True, "health": "unavailable", "findings": [{
            "source": "elasticsearch",
            "category": "elasticsearch_unavailable",
            "severity": "critical",
            "summary": "Elasticsearch collection failed.",
            "evidence": {"error": "collection_failed"},
            "read_only": True,
            "executed_actions": [],
        }], "error": "collection_failed"}


async def fetch_payloads(settings, transport=None):
    headers = {}
    auth = None
    if settings.elasticsearch_token:
        headers["Authorization"] = f"Bearer {settings.elasticsearch_token}"
    elif settings.elasticsearch_username:
        auth = (settings.elasticsearch_username, settings.elasticsearch_password)
    verify = ssl.create_default_context(cafile=settings.elasticsearch_ca or None)
    async with httpx.AsyncClient(headers=headers, auth=auth, verify=verify, timeout=settings.query_timeout, transport=transport, follow_redirects=False) as client:
        payloads = {}
        for name, path in PATHS.items():
            response = await client.get(settings.elasticsearch_url + path)
            response.raise_for_status()
            if len(response.content) > MAX_BYTES:
                raise ElasticsearchError("response_byte_budget_exceeded")
            payloads[name] = response.json()
        return payloads


def findings_to_anomalies(payload, settings):
    anomalies = []
    for finding in payload.get("findings") or []:
        anomalies.append(Anomaly(
            finding["category"],
            finding["severity"],
            {"cluster": settings.cluster, "environment": settings.environment, "instance": "elasticsearch", "metric_category": finding["category"]},
            finding["summary"],
            finding.get("evidence") or {},
            0.85,
        ))
    return anomalies
