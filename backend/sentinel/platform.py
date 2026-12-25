"""Collect read-only SQL Server, PostgreSQL, Kafka and Elasticsearch intelligence."""
from __future__ import annotations

from .sqlserver import collect_sqlserver, configured as sql_configured, findings_to_anomalies as sql_anomalies


def _public(payload):
    return {key: value for key, value in payload.items() if key not in {"detail"}}


async def collect_platform(settings, prometheus=None, now=0, sql_executor=None, postgres_executor=None, kafka_metrics=None, kafka_admin=None, elastic_payloads=None, elastic_transport=None, tracing_payloads=None, tracing_transport=None):
    from .kafka import collect_kafka, findings_to_anomalies as kafka_anomalies
    from .elasticsearch import collect_elasticsearch, findings_to_anomalies as elastic_anomalies
    from .postgresql import collect_postgresql, configured as postgres_configured, findings_to_anomalies as postgres_anomalies
    from .tracing import collect_tracing, configured as tracing_configured, findings_to_anomalies as tracing_anomalies
    sql = collect_sqlserver(settings, executor=sql_executor, now=now) if sql_configured(settings) or sql_executor else {"configured": False, "findings": []}
    postgres = collect_postgresql(settings, executor=postgres_executor, now=now) if postgres_configured(settings) or postgres_executor else {"configured": False, "findings": []}
    kafka = await collect_kafka(settings, prometheus=prometheus, metrics=kafka_metrics, admin=kafka_admin, now=now) if settings.kafka_bootstrap or kafka_metrics or kafka_admin else {"configured": False, "findings": []}
    elastic = await collect_elasticsearch(settings, transport=elastic_transport, payloads=elastic_payloads, now=now) if settings.elasticsearch_url or elastic_payloads else {"configured": False, "findings": []}
    tracing = await collect_tracing(settings, transport=tracing_transport, payloads=tracing_payloads, now=now) if tracing_configured(settings) or tracing_payloads else {"configured": False, "findings": []}
    anomalies = []
    if sql.get("configured"):
        anomalies.extend(sql_anomalies(sql, settings))
    if postgres.get("configured"):
        anomalies.extend(postgres_anomalies(postgres, settings))
    if kafka.get("configured"):
        anomalies.extend(kafka_anomalies(kafka, settings))
    if elastic.get("configured"):
        anomalies.extend(elastic_anomalies(elastic, settings))
    if tracing.get("configured"):
        anomalies.extend(tracing_anomalies(tracing, settings))
    return {
        "sqlserver": _public(sql),
        "postgresql": _public(postgres),
        "kafka": _public(kafka),
        "elasticsearch": _public(elastic),
        "tracing": _public(tracing),
        "anomalies": anomalies,
        "read_only": True,
        "cluster": settings.cluster,
        "environment": settings.environment,
    }
