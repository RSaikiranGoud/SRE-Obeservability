"""Sentinel process metrics. These gauges are not detector inputs."""
from __future__ import annotations


def _line(name, metric_value, labels=None):
    if labels:
        rendered = ",".join(f'{key}="{label}"' for key, label in labels.items())
        return f"{name}{{{rendered}}} {metric_value}"
    return f"{name} {metric_value}"


def render(engine, store_ok):
    profile = engine.last_scan_profile or {}
    collection = engine.last_collection
    cache_series = 0
    collector = getattr(engine, "collector", None)
    cache = getattr(collector, "cache", None)
    if isinstance(cache, dict):
        cache_series = sum(len(rows) for rows in cache.values())
    platform = engine.last_platform or {}
    lines = [
        "# HELP sentinel_scan_duration_seconds Duration of the last scan.",
        "# TYPE sentinel_scan_duration_seconds gauge",
        _line("sentinel_scan_duration_seconds", float(profile.get("duration_seconds") or 0)),
        "# HELP sentinel_scan_success Whether the last scan completed without collection failure.",
        "# TYPE sentinel_scan_success gauge",
        _line("sentinel_scan_success", 0 if engine.last_error else 1 if engine.last_scan else 0),
        "# HELP sentinel_collector_failures Number of collector category failures in the last scan.",
        "# TYPE sentinel_collector_failures gauge",
        _line("sentinel_collector_failures", len((collection.failures if collection else {}) or {})),
        "# HELP sentinel_cache_series Cached series retained by the collector.",
        "# TYPE sentinel_cache_series gauge",
        _line("sentinel_cache_series", cache_series),
        "# HELP sentinel_detector_anomalies Anomalies produced by the last scan.",
        "# TYPE sentinel_detector_anomalies gauge",
        _line("sentinel_detector_anomalies", len(engine.anomalies or [])),
        "# HELP sentinel_database_up Incident store connectivity.",
        "# TYPE sentinel_database_up gauge",
        _line("sentinel_database_up", 1 if store_ok else 0),
        "# HELP sentinel_shadow_enabled Detector shadow mode.",
        "# TYPE sentinel_shadow_enabled gauge",
        _line("sentinel_shadow_enabled", 1 if engine.s.detector_shadow_enabled else 0),
        "# HELP sentinel_persistence_enabled Incident persistence.",
        "# TYPE sentinel_persistence_enabled gauge",
        _line("sentinel_persistence_enabled", 1 if engine.s.incident_persistence_enabled and not engine.s.detector_shadow_enabled else 0),
    ]
    for source in ("sqlserver", "postgresql", "kafka", "elasticsearch", "tracing"):
        payload = platform.get(source) or {}
        up = 1 if payload.get("health") in {"ok", "green", "yellow"} else 0
        configured = 1 if payload.get("configured") else 0
        lines.append(_line("sentinel_datasource_configured", configured, {"source": source}))
        lines.append(_line("sentinel_datasource_up", up, {"source": source}))
    return "\n".join(lines) + "\n"
