"""Administrator data-source onboarding. Credentials stay server-side."""
from __future__ import annotations

from .datasources import catalogue
from .elasticsearch import collect_elasticsearch
from .kafka import collect_kafka
from .postgresql import collect_postgresql, configured as postgres_configured
from .sqlserver import collect_sqlserver, configured as sql_configured
from .tracing import collect_tracing, configured as tracing_configured

TEMPLATES = {
    "sqlserver": ["dash-5"],
    "kafka": ["dash-9"],
    "elasticsearch": ["dash-8"],
    "prometheus": ["dash-1"],
    "postgresql": ["dash-6"],
}


def registration(settings, platform=None):
    payload = catalogue(settings)
    payload["environment"] = settings.environment
    payload["cluster"] = settings.cluster
    payload["tenant_isolation"] = False
    platform = platform or {}
    for item in payload["items"]:
        item["dashboard_templates"] = TEMPLATES.get(item["id"], [])
        item["credential_reference"] = "server_secret" if item["configured"] else "unconfigured"
        observed = (platform.get(item["id"]) or {}).get("observed_at")
        health = (platform.get(item["id"]) or {}).get("health")
        item["last_successful_collection"] = observed if observed and health not in {None, "unavailable", "unconfigured"} else None
        if health:
            item["health"] = health
    return payload


async def test_connection(settings, source_id, sql_executor=None, postgres_executor=None, kafka_metrics=None, elastic_payloads=None, tracing_payloads=None, prometheus=None):
    if source_id == "sqlserver":
        result = collect_sqlserver(settings, executor=sql_executor) if sql_configured(settings) or sql_executor else {"configured": False, "health": "unconfigured", "error": "endpoint_not_configured"}
    elif source_id == "postgresql":
        result = collect_postgresql(settings, executor=postgres_executor) if postgres_configured(settings) or postgres_executor else {"configured": False, "health": "unconfigured", "error": "endpoint_not_configured"}
    elif source_id == "kafka":
        result = await collect_kafka(settings, prometheus=prometheus, metrics=kafka_metrics)
    elif source_id == "elasticsearch":
        result = await collect_elasticsearch(settings, payloads=elastic_payloads)
    elif source_id == "opentelemetry":
        result = await collect_tracing(settings, payloads=tracing_payloads) if tracing_configured(settings) or tracing_payloads else {"configured": bool(settings.otlp_url), "health": "unconfigured" if not settings.otlp_url else "configured", "error": None if settings.otlp_url else "endpoint_not_configured"}
    elif source_id in {"prometheus", "thanos"}:
        configured = bool(settings.prometheus_url if source_id == "prometheus" else settings.thanos_url)
        result = {"configured": configured, "health": "configured" if configured else "unconfigured", "error": None if configured else "endpoint_not_configured"}
    else:
        item = next((entry for entry in catalogue(settings)["items"] if entry["id"] == source_id), None)
        if item is None:
            raise ValueError("unknown_data_source")
        result = {"configured": item["configured"], "health": item["health"], "error": item["error"]}
    return {
        "id": source_id,
        "configured": bool(result.get("configured")),
        "health": result.get("health"),
        "error": result.get("error"),
        "capabilities": next((entry["capabilities"] for entry in catalogue(settings)["items"] if entry["id"] == source_id), []),
        "dashboard_templates": TEMPLATES.get(source_id, []),
        "credentials": "server_side_only",
        "fabricated": False,
        "cluster": settings.cluster,
        "environment": settings.environment,
    }
