"""Read-only Jaeger and Tempo query adapter. Sentinel does not store traces."""
from __future__ import annotations

import ssl
import httpx

from .models import Anomaly

MAX_BYTES = 1_000_000
MAX_TRACES = 20
MAX_SPANS = 100
SLOW_SPAN_MS = 1000


class TracingError(Exception):
    pass


def configured(settings):
    return bool(settings.tracing_url)


def _headers(settings):
    headers = {"Accept": "application/json"}
    if settings.tracing_token:
        headers["Authorization"] = f"Bearer {settings.tracing_token}"
    return headers


def snapshot_from_traces(traces, services=None):
    spans = []
    dependencies = {}
    for trace in traces or []:
        processes = trace.get("processes") or {}
        for span in (trace.get("spans") or [])[:MAX_SPANS]:
            process = processes.get(span.get("processID") or span.get("processId") or "", {})
            service = process.get("serviceName") or span.get("serviceName") or span.get("service") or "unknown"
            if span.get("durationMs") is not None:
                duration_ms = float(span.get("durationMs") or 0)
            else:
                duration_ms = float(span.get("duration") or 0) / 1000
            error = bool(span.get("error") or any((tag.get("key") == "error" and str(tag.get("value")).lower() in {"true", "1"}) for tag in span.get("tags") or []))
            parent = span.get("parentService") or ""
            if parent and parent != service:
                dependencies[(parent, service)] = dependencies.get((parent, service), 0) + 1
            spans.append({
                "trace_id": span.get("traceID") or span.get("traceId") or trace.get("traceID") or trace.get("traceId"),
                "service": service,
                "operation": span.get("operationName") or span.get("name") or "",
                "duration_ms": round(duration_ms, 1),
                "error": error,
            })
            if len(spans) >= MAX_SPANS:
                break
        if len(spans) >= MAX_SPANS:
            break
    error_spans = [span for span in spans if span["error"]]
    slow_spans = [span for span in spans if span["duration_ms"] >= SLOW_SPAN_MS]
    durations = [span["duration_ms"] for span in spans]
    return {
        "services": list(services or sorted({span["service"] for span in spans})),
        "trace_count": len(traces or []),
        "span_count": len(spans),
        "error_spans": len(error_spans),
        "slow_spans": len(slow_spans),
        "max_duration_ms": max(durations) if durations else 0,
        "dependencies": [{"from": left, "to": right, "count": count} for (left, right), count in sorted(dependencies.items())],
        "spans": spans[:MAX_SPANS],
    }


def evaluate_tracing(snapshot):
    findings = []
    if snapshot.get("error_spans", 0) > 0:
        findings.append({
            "source": "tracing",
            "category": "tracing_error_spans",
            "severity": "warning",
            "summary": "Error spans were observed in the queried traces.",
            "evidence": {"error_spans": snapshot["error_spans"], "trace_count": snapshot.get("trace_count")},
            "read_only": True,
            "executed_actions": [],
        })
    if snapshot.get("slow_spans", 0) > 0:
        findings.append({
            "source": "tracing",
            "category": "tracing_slow_spans",
            "severity": "warning",
            "summary": "Slow spans were observed in the queried traces.",
            "evidence": {"slow_spans": snapshot["slow_spans"], "max_duration_ms": snapshot.get("max_duration_ms")},
            "read_only": True,
            "executed_actions": [],
        })
    return findings


async def fetch_jaeger(client, base, now):
    services_response = await client.get(base + "/api/services")
    services_response.raise_for_status()
    if len(services_response.content) > MAX_BYTES:
        raise TracingError("response_byte_budget_exceeded")
    services = (services_response.json() or {}).get("data") or []
    traces = []
    end_us = int((now or 0) * 1_000_000) or None
    start_us = int(((now or 0) - 900) * 1_000_000) if now else None
    for service in services[:5]:
        params = {"service": service, "limit": MAX_TRACES}
        if start_us and end_us:
            params.update({"start": start_us, "end": end_us})
        response = await client.get(base + "/api/traces", params=params)
        response.raise_for_status()
        if len(response.content) > MAX_BYTES:
            raise TracingError("response_byte_budget_exceeded")
        traces.extend((response.json() or {}).get("data") or [])
        if len(traces) >= MAX_TRACES:
            break
    return services, traces[:MAX_TRACES]


async def fetch_tempo(client, base, now):
    params = {"limit": MAX_TRACES}
    if now:
        params.update({"start": int(now - 900), "end": int(now)})
    response = await client.get(base + "/api/search", params=params)
    response.raise_for_status()
    if len(response.content) > MAX_BYTES:
        raise TracingError("response_byte_budget_exceeded")
    found = (response.json() or {}).get("traces") or []
    traces = []
    services = set()
    for item in found[:MAX_TRACES]:
        trace_id = item.get("traceID") or item.get("traceId")
        if not trace_id:
            continue
        detail = await client.get(base + f"/api/traces/{trace_id}")
        if detail.status_code == 404:
            continue
        detail.raise_for_status()
        if len(detail.content) > MAX_BYTES:
            raise TracingError("response_byte_budget_exceeded")
        payload = detail.json() or {}
        batches = payload.get("batches") or payload.get("resourceSpans") or []
        spans = []
        for batch in batches:
            resource = batch.get("resource") or {}
            service = "unknown"
            for attr in resource.get("attributes") or []:
                if attr.get("key") == "service.name":
                    service = ((attr.get("value") or {}).get("stringValue")) or service
            services.add(service)
            for scope in batch.get("scopeSpans") or batch.get("instrumentationLibrarySpans") or []:
                for span in scope.get("spans") or []:
                    start = int(span.get("startTimeUnixNano") or 0)
                    end = int(span.get("endTimeUnixNano") or 0)
                    spans.append({
                        "traceID": trace_id,
                        "serviceName": service,
                        "operationName": span.get("name") or "",
                        "durationMs": round((end - start) / 1_000_000, 1) if end and start else 0,
                        "error": str(((span.get("status") or {}).get("code") or "")).upper() in {"STATUS_CODE_ERROR", "2"},
                    })
        traces.append({"traceID": trace_id, "spans": spans, "processes": {}})
        if item.get("rootServiceName"):
            services.add(item["rootServiceName"])
    return sorted(services), traces


async def collect_tracing(settings, transport=None, payloads=None, now=0):
    if not configured(settings) and payloads is None:
        return {"configured": False, "health": "unconfigured", "findings": [], "error": "endpoint_not_configured"}
    try:
        if payloads is None:
            verify = ssl.create_default_context()
            async with httpx.AsyncClient(headers=_headers(settings), verify=verify, timeout=settings.query_timeout, transport=transport, follow_redirects=False) as client:
                if settings.tracing_provider == "tempo":
                    services, traces = await fetch_tempo(client, settings.tracing_url, now)
                else:
                    services, traces = await fetch_jaeger(client, settings.tracing_url, now)
        else:
            services, traces = payloads.get("services") or [], payloads.get("traces") or []
        snapshot = snapshot_from_traces(traces, services)
        findings = evaluate_tracing(snapshot)
        return {
            "configured": True,
            "health": "ok",
            "snapshot": snapshot,
            "findings": findings,
            "error": None,
            "observed_at": now,
            "provider": settings.tracing_provider,
            "read_only": True,
            "storage": "external",
        }
    except Exception:
        return {
            "configured": True,
            "health": "unavailable",
            "findings": [{
                "source": "tracing",
                "category": "tracing_unavailable",
                "severity": "critical",
                "summary": "Tracing query failed.",
                "evidence": {"error": "collection_failed"},
                "read_only": True,
                "executed_actions": [],
            }],
            "error": "collection_failed",
            "read_only": True,
            "storage": "external",
        }


def findings_to_anomalies(payload, settings):
    anomalies = []
    for finding in payload.get("findings") or []:
        anomalies.append(Anomaly(
            finding["category"],
            finding["severity"],
            {"cluster": settings.cluster, "environment": settings.environment, "instance": "tracing", "metric_category": finding["category"]},
            finding["summary"],
            finding.get("evidence") or {},
            0.8,
        ))
    return anomalies
