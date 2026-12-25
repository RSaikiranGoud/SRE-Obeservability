"""Reusable read-only data-source contract.

Credentials stay server-side. Existing Prometheus, Thanos, Alertmanager, Loki
and Kubernetes adapters remain the live implementations. New sources expose the
same health, capability, authentication, query-limit and evidence contract.
"""
from __future__ import annotations

from dataclasses import dataclass


SOURCES = (
    "prometheus",
    "thanos",
    "alertmanager",
    "loki",
    "kubernetes",
    "opentelemetry",
    "sqlserver",
    "postgresql",
    "kafka",
    "elasticsearch",
)


@dataclass(frozen=True)
class DataSourceStatus:
    id: str
    configured: bool
    health: str
    capabilities: tuple[str, ...]
    authentication: str
    query_limits: dict
    evidence: tuple[str, ...]
    error: str | None = None

    def to_dict(self):
        return {
            "id": self.id,
            "configured": self.configured,
            "health": self.health,
            "capabilities": list(self.capabilities),
            "authentication": self.authentication,
            "query_limits": dict(self.query_limits),
            "evidence": list(self.evidence),
            "error": self.error,
        }


class DataSourceAdapter:
    source_id = ""
    capabilities = ()
    authentication = "none"
    query_limits = {}
    evidence = ()

    def configured(self, settings) -> bool:
        raise NotImplementedError

    def authentication_mode(self, settings) -> str:
        return self.authentication

    def health(self, settings) -> DataSourceStatus:
        ready = self.configured(settings)
        return DataSourceStatus(
            self.source_id,
            ready,
            "configured" if ready else "unconfigured",
            tuple(self.capabilities),
            self.authentication_mode(settings),
            dict(self.query_limits),
            tuple(self.evidence),
            None if ready else "endpoint_not_configured",
        )


class SettingsAdapter(DataSourceAdapter):
    def __init__(self, source_id, configured_fn, capabilities, query_limits, authentication="none", evidence=(), authentication_fn=None):
        self.source_id = source_id
        self._configured_fn = configured_fn
        self.capabilities = capabilities
        self.query_limits = query_limits
        self.authentication = authentication
        self.evidence = evidence
        self._authentication_fn = authentication_fn

    def configured(self, settings) -> bool:
        return bool(self._configured_fn(settings))

    def authentication_mode(self, settings) -> str:
        if self._authentication_fn:
            return self._authentication_fn(settings)
        return self.authentication


def _prometheus_auth(settings):
    if settings.prometheus_token:
        return "bearer"
    if settings.prometheus_username:
        return "basic"
    return "none"


ADAPTERS = (
    SettingsAdapter("prometheus", lambda s: s.prometheus_url, ("health", "discover", "range", "instant", "evidence"), {"max_series": 500, "timeout_seconds": 15}, authentication_fn=_prometheus_auth, evidence=("metrics", "targets")),
    SettingsAdapter("thanos", lambda s: s.thanos_url, ("health", "range", "instant", "evidence"), {"max_series": 500, "timeout_seconds": 15}, evidence=("metrics",)),
    SettingsAdapter("alertmanager", lambda s: s.alertmanager_url and s.alertmanager_query_enabled, ("health", "alerts", "evidence"), {"max_alerts": 200}, evidence=("alerts",)),
    SettingsAdapter("loki", lambda s: s.loki_url and s.loki_query_enabled, ("health", "incident_logs", "evidence"), {"max_lines": 50, "window_seconds": 900}, authentication="bearer", evidence=("logs",)),
    SettingsAdapter("kubernetes", lambda s: s.kubernetes_url and s.inventory_query_enabled, ("health", "inventory", "evidence"), {"timeout_seconds": 15}, authentication="service_account", evidence=("inventory", "events")),
    SettingsAdapter("opentelemetry", lambda s: s.tracing_url or s.otlp_url, ("health", "traces", "error_spans", "slow_spans", "dependencies", "evidence"), {"max_spans": 100, "max_traces": 20, "storage": "external"}, authentication="bearer", evidence=("traces", "dependencies")),
    SettingsAdapter("sqlserver", lambda s: s.sqlserver_dsn or s.sqlserver_host, ("health", "blocking", "deadlocks", "waits", "capacity", "availability_group", "evidence"), {"read_only": True, "timeout_seconds": 15, "max_rows": 50}, authentication="dsn", evidence=("waits", "blocking", "capacity", "availability_group")),
    SettingsAdapter("postgresql", lambda s: s.postgresql_monitor_dsn, ("health", "availability", "connections", "blocking", "deadlocks", "replication", "wal", "capacity", "autovacuum", "evidence"), {"read_only": True, "timeout_seconds": 15, "max_rows": 50}, authentication="dsn", evidence=("activity", "blocking", "replication", "capacity")),
    SettingsAdapter("kafka", lambda s: s.kafka_bootstrap, ("health", "lag", "brokers", "partitions", "offline_partitions", "consumers", "evidence"), {"read_only": True, "timeout_seconds": 15}, authentication="bootstrap", evidence=("lag", "brokers", "partitions")),
    SettingsAdapter("elasticsearch", lambda s: s.elasticsearch_url, ("health", "cluster", "shards", "allocation", "jvm", "disk", "evidence"), {"read_only": True, "timeout_seconds": 15, "max_bytes": 1000000}, evidence=("cluster", "jvm", "disk", "allocation")),
)


def catalogue(settings):
    items = [adapter.health(settings).to_dict() for adapter in ADAPTERS]
    return {
        "items": items,
        "credentials": "server_side_only",
        "customer_stack_required": False,
        "contract": ["health", "capabilities", "authentication", "query_limits", "evidence", "error"],
    }
