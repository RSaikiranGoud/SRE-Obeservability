"""Bounded, server-owned diagnostic tools for Copilot. Clients cannot supply queries."""
from __future__ import annotations

import time

from .inventory import InventoryError, collect as collect_inventory
from .jira import configured as jira_configured, preview_ticket, status_payload as jira_status
from .telemetry_query import execute_query

MAX_FACTS = 24
MAX_ROWS = 20
TOOL_TIMEOUT_HINT = 15


def _fact(text):
    return str(text)[:400]


def _limit(items, count=MAX_ROWS):
    return list(items)[:count]


def plan_tools(question, incident_id=None):
    text = (question or "").lower()
    tools = []
    if any(token in text for token in ("health", "estate", "infrastructure", "kubernetes", "cluster")):
        tools.extend(["estate_health", "inventory_summary"])
    if any(token in text for token in ("restart", "restarted", "pods")):
        tools.append("pod_restarts")
    if any(token in text for token in ("incident", "anomal", "summarise", "summarize", "today")):
        tools.append("incidents_anomalies")
    if any(token in text for token in ("why", "root cause", "analyse", "analyze", "explain", "fail")):
        tools.append("incident_explain" if incident_id else "incidents_anomalies")
    if any(token in text for token in ("investigate next", "what should i", "next")):
        tools.append("investigate_next")
    if any(token in text for token in ("cpu", "throttl")):
        tools.append("cpu_status")
    if any(token in text for token in ("memory", "baseline")):
        tools.append("memory_status")
    if any(token in text for token in ("loki", "log", "error")):
        tools.append("application_logs")
    if "sql" in text or "blocking" in text:
        tools.append("sqlserver_status")
    if "kafka" in text or "lag" in text or "consumer" in text:
        tools.append("kafka_status")
    if any(token in text for token in ("elastic", "opensearch")):
        tools.append("search_status")
    if "postgres" in text:
        tools.append("postgresql_status")
    if "jira" in text or "ticket" in text:
        tools.append("jira_preview" if incident_id else "jira_status")
    if incident_id and "incident_explain" not in tools:
        tools.append("incident_explain")
    if not tools:
        tools = ["estate_health", "incidents_anomalies"]
    ordered = []
    for name in tools:
        if name not in ordered:
            ordered.append(name)
    return ordered[:6]


async def _telemetry(settings, client, query_id, mode="instant"):
    if not settings.telemetry_query_enabled:
        return {"status": "unavailable", "reason": "telemetry_query_disabled"}
    if not settings.prometheus_url:
        return {"status": "not_configured", "reason": "prometheus_unconfigured"}
    params = {"id": query_id, "mode": mode, "source": "prometheus"}
    if mode == "range":
        end = int(time.time())
        params.update({"start": str(end - 3600), "end": str(end), "step": "300"})
    try:
        return await execute_query(settings, client, params)
    except PermissionError as exc:
        return {"status": "unavailable", "reason": str(exc)}
    except ValueError as exc:
        return {"status": "unavailable", "reason": str(exc)}
    except RuntimeError as exc:
        return {"status": "connection_failed", "reason": str(exc)}


def _vector_values(payload):
    rows = []
    for item in ((payload or {}).get("data") or {}).get("result") or []:
        metric = item.get("metric") or {}
        value = item.get("value")
        number = None
        if isinstance(value, list) and len(value) > 1:
            try:
                number = float(value[1])
            except (TypeError, ValueError):
                number = None
        rows.append({"metric": metric, "value": number})
    rows.sort(key=lambda row: row["value"] if row["value"] is not None else -1, reverse=True)
    return rows


async def run_tool(name, context):
    settings = context["settings"]
    if name == "estate_health":
        return await estate_health(context)
    if name == "inventory_summary":
        return await inventory_summary(context)
    if name == "pod_restarts":
        return await pod_restarts(context)
    if name == "incidents_anomalies":
        return await incidents_anomalies(context)
    if name == "incident_explain":
        return await incident_explain(context)
    if name == "investigate_next":
        return await investigate_next(context)
    if name == "cpu_status":
        return await metric_status(context, "cpu", "node CPU utilisation")
    if name == "memory_status":
        return await metric_status(context, "memory", "node memory utilisation")
    if name == "application_logs":
        return await application_logs(context)
    if name == "sqlserver_status":
        return platform_status(settings, context["engine"], "sqlserver", "SQL Server")
    if name == "postgresql_status":
        return platform_status(settings, context["engine"], "postgresql", "PostgreSQL")
    if name == "kafka_status":
        return platform_status(settings, context["engine"], "kafka", "Kafka")
    if name == "search_status":
        return platform_status(settings, context["engine"], "elasticsearch", "Elasticsearch or OpenSearch")
    if name == "jira_status":
        return {"tool": name, **jira_status(settings, context["store"], context.get("incident_id"))}
    if name == "jira_preview":
        return await jira_preview(context)
    return {"tool": name, "status": "unavailable", "facts": ["Unknown diagnostic tool."]}


async def estate_health(context):
    settings, client = context["settings"], context["telemetry"]
    queries = ("ready-nodes", "running-pods", "cpu", "memory", "scrape-health", "pending-pods", "node-not-ready", "workload-unavailable")
    facts, tables, charts = [], [], []
    missing = []
    for query_id in queries:
        payload = await _telemetry(settings, client, query_id)
        if payload.get("status") in {"not_configured", "unavailable", "connection_failed"}:
            missing.append(f"{query_id}: {payload.get('reason') or payload.get('status')}")
            continue
        rows = _vector_values(payload)
        value = rows[0]["value"] if rows else None
        unit = payload.get("unit") or ""
        facts.append(_fact(f"{payload.get('name') or query_id}: {value if value is not None else 'no data'} {unit}".strip()))
        charts.append({"id": query_id, "name": payload.get("name"), "unit": unit, "value": value})
    status = "ok" if facts else ("not_configured" if missing else "no_data")
    return {
        "tool": "estate_health",
        "status": status,
        "facts": facts or ["Kubernetes estate telemetry returned no current samples."],
        "limitations": missing,
        "charts": charts,
        "tables": tables,
        "links": ["/overview", "/dashboards"],
    }


async def inventory_summary(context):
    settings, kubernetes = context["settings"], context["kubernetes"]
    if not settings.inventory_query_enabled or not settings.kubernetes_url:
        return {"tool": "inventory_summary", "status": "not_configured", "facts": ["Kubernetes inventory is not configured."], "configuration_path": "/administration/data-sources"}
    try:
        payload = await collect_inventory(settings, kubernetes, {"kind": "pods"})
    except PermissionError:
        return {"tool": "inventory_summary", "status": "unavailable", "facts": ["Kubernetes inventory query is disabled."]}
    except (InventoryError, ValueError):
        return {"tool": "inventory_summary", "status": "connection_failed", "facts": ["Kubernetes inventory request failed."]}
    items = payload.get("items") or []
    facts = [_fact(f"Inventory returned {len(items)} pods in environment {settings.cluster}.")]
    return {"tool": "inventory_summary", "status": payload.get("status") or "ok", "facts": facts, "tables": [{"name": "pods", "rows": _limit([{"name": item.get("name"), "namespace": item.get("namespace"), "status": (item.get("status") or {}).get("phase")} for item in items])}], "links": ["/explore"]}


async def pod_restarts(context):
    payload = await _telemetry(context["settings"], context["telemetry"], "pod-restarts")
    if payload.get("status") in {"not_configured", "unavailable", "connection_failed"}:
        return {"tool": "pod_restarts", "status": payload.get("status"), "facts": [f"Pod restart telemetry is {payload.get('status')}."], "limitations": [payload.get("reason")]}
    rows = [row for row in _vector_values(payload) if (row["value"] or 0) > 0]
    facts = [_fact(f"{len(rows)} pods recorded container restarts in the last hour.")]
    table = [{"namespace": (row["metric"] or {}).get("namespace"), "pod": (row["metric"] or {}).get("pod"), "restarts": row["value"]} for row in _limit(rows)]
    if not rows:
        facts.append("No pod restart increases were observed in the last hour.")
    return {"tool": "pod_restarts", "status": "ok" if rows else "no_data", "facts": facts, "tables": [{"name": "pod_restarts", "rows": table}], "links": ["/dashboards"]}


async def incidents_anomalies(context):
    store, engine = context["store"], context["engine"]
    incidents = store.list(50, 0, "open")
    anomalies = [item.to_dict() if hasattr(item, "to_dict") else item for item in (engine.anomalies or [])]
    facts = [
        _fact(f"{len(incidents)} open incidents are stored."),
        _fact(f"{len(anomalies)} current anomalies are active."),
    ]
    rows = []
    for incident in incidents[:MAX_ROWS]:
        anomaly = incident.get("anomaly") or {}
        rows.append({
            "id": incident.get("id"),
            "status": incident.get("status"),
            "severity": anomaly.get("severity"),
            "category": anomaly.get("category"),
            "summary": anomaly.get("summary"),
        })
    return {
        "tool": "incidents_anomalies",
        "status": "ok" if incidents or anomalies else "no_data",
        "facts": facts,
        "tables": [{"name": "open_incidents", "rows": rows}],
        "links": ["/incidents", "/anomalies"],
        "incidents": rows,
    }


async def incident_explain(context):
    incident_id = context.get("incident_id")
    if not incident_id:
        return {"tool": "incident_explain", "status": "insufficient_evidence", "facts": ["Select an incident UUID to explain stored evidence."]}
    incident = context["store"].get(incident_id)
    if not incident:
        return {"tool": "incident_explain", "status": "no_data", "facts": ["The requested incident was not found."]}
    investigation = context["store"].investigation(incident_id) or {}
    rca = investigation.get("rca") or ((incident.get("diagnosis") or {}).get("rca") or {})
    anomaly = incident.get("anomaly") or {}
    facts = [
        _fact(f"Incident {incident_id} is {incident.get('status')}."),
        _fact(anomaly.get("summary") or "No detector summary is stored."),
    ]
    if rca.get("most_likely_root_cause"):
        facts.append(_fact(f"Stored root cause: {rca.get('most_likely_root_cause')}"))
    status = rca.get("diagnosis_status") or "insufficient_evidence"
    return {
        "tool": "incident_explain",
        "status": status,
        "facts": facts,
        "rca": {
            "diagnosis_status": rca.get("diagnosis_status"),
            "most_likely_root_cause": rca.get("most_likely_root_cause"),
            "confidence": rca.get("confidence"),
            "recommended_actions": rca.get("recommended_actions") or rca.get("investigation_steps") or [],
        },
        "model_source": investigation.get("model_source") or (incident.get("diagnosis") or {}).get("source"),
        "links": [f"/incidents/{incident_id}"],
        "incident": {"id": incident_id, "status": incident.get("status"), "anomaly": {"category": anomaly.get("category"), "severity": anomaly.get("severity"), "summary": anomaly.get("summary"), "resource": anomaly.get("resource")}},
    }


async def investigate_next(context):
    payload = await incidents_anomalies(context)
    incidents = payload.get("incidents") or []
    ranked = sorted(incidents, key=lambda item: 0 if item.get("severity") == "critical" else 1)
    facts = payload.get("facts") or []
    if ranked:
        first = ranked[0]
        facts.append(_fact(f"Investigate {first.get('id')} next: {first.get('summary') or first.get('category')}."))
    else:
        facts.append("No open incident currently requires investigation.")
    payload.update({"tool": "investigate_next", "facts": facts[:MAX_FACTS]})
    return payload


async def metric_status(context, query_id, label):
    payload = await _telemetry(context["settings"], context["telemetry"], query_id)
    if payload.get("status") in {"not_configured", "unavailable", "connection_failed"}:
        return {"tool": query_id, "status": payload.get("status"), "facts": [f"{label} is {payload.get('status')}."]}
    rows = _vector_values(payload)
    value = rows[0]["value"] if rows else None
    facts = [_fact(f"Current {label}: {value if value is not None else 'no data'} {payload.get('unit') or ''}".strip())]
    if query_id == "cpu" and "throttl" in (context.get("question") or "").lower():
        facts.append("CPU throttling is not in the approved telemetry catalogue. Current node CPU utilisation is the available observation.")
        return {"tool": "cpu_status", "status": "insufficient_evidence", "facts": facts, "charts": [{"id": query_id, "value": value, "unit": payload.get("unit")}]}
    if query_id == "memory":
        facts.append("A seven-day baseline comparison uses stored detector evidence when a memory incident exists. Copilot does not run unrestricted PromQL.")
    return {"tool": query_id, "status": "ok" if value is not None else "no_data", "facts": facts, "charts": [{"id": query_id, "value": value, "unit": payload.get("unit")}]}


async def application_logs(context):
    settings = context["settings"]
    if not settings.loki_url or not settings.loki_query_enabled:
        return {"tool": "application_logs", "status": "not_configured", "facts": ["Loki is not configured for Copilot queries."], "configuration_path": "/administration/data-sources"}
    incident_id = context.get("incident_id")
    if not incident_id:
        return {"tool": "application_logs", "status": "insufficient_evidence", "facts": ["Select an incident to retrieve bounded Loki evidence. Arbitrary LogQL is not accepted."]}
    incident = context["store"].get(incident_id)
    if not incident:
        return {"tool": "application_logs", "status": "no_data", "facts": ["The requested incident was not found."]}
    try:
        payload = await context["loki"].query_incident((incident.get("anomaly") or {}).get("resource") or {}, incident.get("last_observed") or incident.get("last_detected"))
    except PermissionError:
        return {"tool": "application_logs", "status": "unavailable", "facts": ["Loki query is disabled."]}
    except Exception:
        return {"tool": "application_logs", "status": "connection_failed", "facts": ["Loki request failed."]}
    excerpt = (payload or {}).get("excerpt") or ""
    return {"tool": "application_logs", "status": "ok" if excerpt else "no_data", "facts": [_fact(f"Loki returned {payload.get('line_count') or 0} bounded lines.")], "excerpt": excerpt[:2000], "untrusted": True}


def platform_status(settings, engine, key, label):
    observed = (engine.last_platform or {}).get(key) or {}
    configured = bool(observed.get("configured"))
    if key == "sqlserver":
        configured = configured or bool(settings.sqlserver_dsn or settings.sqlserver_host)
    if key == "postgresql":
        configured = configured or bool(settings.postgresql_monitor_dsn)
    if key == "kafka":
        configured = configured or bool(settings.kafka_bootstrap)
    if key == "elasticsearch":
        configured = configured or bool(settings.elasticsearch_url)
    if not configured:
        return {"tool": key, "status": "not_configured", "facts": [f"{label} is not configured."], "configuration_path": "/administration/data-sources"}
    health = observed.get("health") or "configured"
    facts = [_fact(f"{label} health: {health}.")]
    anomalies = [item.to_dict() if hasattr(item, "to_dict") else item for item in (engine.last_platform_anomalies or []) if (item.category if hasattr(item, "category") else item.get("category", "")).startswith(key.split("sql")[0] if key != "sqlserver" else "sql")]
    if key == "kafka":
        anomalies = [item.to_dict() if hasattr(item, "to_dict") else item for item in (engine.last_platform_anomalies or []) if str(item.category if hasattr(item, "category") else item.get("category", "")).startswith("kafka")]
    if anomalies:
        facts.append(_fact(f"{len(anomalies)} current {label} findings are active."))
    return {"tool": key, "status": health, "facts": facts, "findings": [{"category": item.get("category"), "summary": item.get("summary"), "severity": item.get("severity")} for item in anomalies[:MAX_ROWS]]}


async def jira_preview(context):
    settings, store, incident_id = context["settings"], context["store"], context.get("incident_id")
    if not jira_configured(settings):
        return {"tool": "jira_preview", "status": "not_configured", "facts": ["Jira Cloud is not configured."], "configuration_path": "/administration/integrations"}
    if not incident_id:
        return {"tool": "jira_preview", "status": "insufficient_evidence", "facts": ["Select an incident before preparing a Jira ticket."]}
    incident = store.get(incident_id)
    if not incident:
        return {"tool": "jira_preview", "status": "no_data", "facts": ["The requested incident was not found."]}
    preview = preview_ticket(settings, incident, store.investigation(incident_id), store.jira_link(incident_id))
    return {"tool": "jira_preview", "status": "ok", "facts": ["A Jira ticket preview was prepared from stored incident evidence. Submission requires confirmation."], "preview": preview}
