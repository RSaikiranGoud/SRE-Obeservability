"""Read-only Kafka intelligence. Reuses Prometheus exporter metrics when present."""
from __future__ import annotations

from .intelligence import evaluate_kafka
from .models import Anomaly

PROMQL = {
    "consumer_lag": "max(kafka_consumergroup_lag)",
    "consumers_available": "count(kafka_consumergroup_members)",
    "brokers_online": "count(kafka_brokers)",
    "under_replicated_partitions": "sum(kafka_topic_partition_under_replicated_partition)",
    "throughput": "sum(rate(kafka_server_brokertopicmetrics_messagesin_total[5m]))",
    "partition_count": "count(kafka_topic_partitions)",
    "partition_skew": "max(kafka_topic_partition_replicas) - min(kafka_topic_partition_replicas)",
}


class KafkaError(Exception):
    pass


def configured(settings):
    return bool(settings.kafka_bootstrap)


def snapshot_from_metrics(values, previous_throughput=None):
    brokers_online = values.get("brokers_online")
    snapshot = {
        "consumer_lag": float(values["consumer_lag"]) if "consumer_lag" in values else 0,
        "consumers_available": int(values["consumers_available"]) if "consumers_available" in values else 1,
        "brokers_online": int(brokers_online) if brokers_online is not None else 0,
        "brokers_expected": int(values["brokers_expected"]) if "brokers_expected" in values else (int(brokers_online) if brokers_online is not None else 0),
        "partition_skew": float(values["partition_skew"]) if "partition_skew" in values else 0,
        "under_replicated_partitions": int(values["under_replicated_partitions"]) if "under_replicated_partitions" in values else 0,
        "throughput_drop_ratio": 0,
        "partition_count": float(values["partition_count"]) if "partition_count" in values else 0,
    }
    throughput = float(values["throughput"]) if "throughput" in values else None
    if previous_throughput and previous_throughput > 0 and throughput is not None:
        snapshot["throughput_drop_ratio"] = max(0, 1 - (throughput / previous_throughput))
    return snapshot


def metadata_snapshot(admin):
    cluster = admin.describe_cluster()
    brokers = cluster.get("brokers") or []
    groups = admin.list_consumer_groups() or []
    return {
        "brokers_online": len(brokers),
        "brokers_expected": len(brokers),
        "consumers_available": len(groups),
        "cluster_id_present": bool(cluster.get("cluster_id")),
    }


async def collect_kafka(settings, prometheus=None, metrics=None, admin=None, now=0, previous_throughput=None):
    if not configured(settings) and metrics is None and admin is None:
        return {"configured": False, "health": "unconfigured", "findings": [], "error": "endpoint_not_configured"}
    try:
        values = dict(metrics or {})
        if admin is None and not values:
            admin = default_admin(settings)
        if admin is not None:
            try:
                values.update({key: value for key, value in metadata_snapshot(admin).items() if key not in values})
            except Exception:
                values.setdefault("brokers_online", 0)
        if prometheus is not None and settings.prometheus_url:
            for name, query in PROMQL.items():
                try:
                    rows = prometheus.parse(await prometheus.get("/api/v1/query", {"query": query, "time": now or None}))
                    if rows and rows[0].points:
                        values[name] = rows[0].points[-1][1]
                except Exception:
                    continue
        snapshot = snapshot_from_metrics(values, previous_throughput)
        findings = evaluate_kafka(snapshot)
        if snapshot["brokers_online"] <= 0:
            findings.append({
                "source": "kafka",
                "category": "kafka_broker_health",
                "severity": "critical",
                "summary": "Kafka broker metrics are unavailable.",
                "evidence": {"brokers_online": 0},
                "read_only": True,
                "executed_actions": [],
            })
        if snapshot.get("partition_count", 0) > 0 and snapshot.get("consumers_available", 1) <= 0:
            findings.append({
                "source": "kafka",
                "category": "kafka_missing_consumers",
                "severity": "critical",
                "summary": "Topics are present and no consumer groups are available.",
                "evidence": {"partition_count": snapshot["partition_count"], "consumers_available": 0},
                "read_only": True,
                "executed_actions": [],
            })
        return {
            "configured": True,
            "health": "ok" if snapshot["brokers_online"] else "degraded",
            "snapshot": snapshot,
            "findings": findings,
            "error": None,
            "observed_at": now,
            "read_only": True,
            "security_protocol": settings.kafka_security_protocol,
        }
    except Exception:
        return {"configured": True, "health": "unavailable", "findings": [], "error": "collection_failed", "read_only": True}


def default_admin(settings):
    if not settings.kafka_bootstrap:
        return None
    try:
        from kafka import KafkaAdminClient
    except ImportError:
        return None
    kwargs = {
        "bootstrap_servers": [item.strip() for item in settings.kafka_bootstrap.split(",") if item.strip()],
        "client_id": "sentinel-readonly",
        "request_timeout_ms": int(settings.query_timeout * 1000),
        "security_protocol": settings.kafka_security_protocol,
    }
    if settings.kafka_security_protocol in {"SSL", "SASL_SSL"}:
        kwargs["ssl_cafile"] = settings.kafka_ssl_ca or None
    if settings.kafka_security_protocol.startswith("SASL"):
        kwargs["sasl_mechanism"] = settings.kafka_sasl_mechanism or "PLAIN"
        kwargs["sasl_plain_username"] = settings.kafka_sasl_username
        kwargs["sasl_plain_password"] = settings.kafka_sasl_password
    return KafkaAdminClient(**kwargs)


def findings_to_anomalies(payload, settings):
    anomalies = []
    for finding in payload.get("findings") or []:
        anomalies.append(Anomaly(
            finding["category"],
            finding["severity"],
            {"cluster": settings.cluster, "environment": settings.environment, "instance": "kafka", "metric_category": finding["category"]},
            finding["summary"],
            finding.get("evidence") or {},
            0.85,
        ))
    return anomalies
