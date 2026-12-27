from dataclasses import dataclass, field
import os
from urllib.parse import urlsplit


def validate_url(value: str, name: str) -> str:
    if not value:
        return value
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError(f"{name} must be an HTTP(S) URL without credentials, query or fragment")
    return value.rstrip("/")


@dataclass(frozen=True)
class Settings:
    prometheus_url: str = ""
    prometheus_token: str = field(default="", repr=False)
    prometheus_username: str = field(default="", repr=False)
    prometheus_password: str = field(default="", repr=False)
    prometheus_ca: str = ""
    thanos_url: str = ""
    telemetry_query_enabled: bool = False
    alertmanager_url: str = ""
    alertmanager_query_enabled: bool = False
    inventory_query_enabled: bool = False
    loki_query_enabled: bool = False
    database_url: str = field(default="", repr=False)
    api_token: str = field(default="", repr=False)
    litellm_url: str = ""
    litellm_key: str = field(default="", repr=False)
    litellm_model: str = ""
    litellm_models: tuple[str, ...] = ()
    investigation_provider: str = "litellm"
    lab_grok_enabled: bool = False
    grok_model: str = "grok-4.7"
    kubernetes_url: str = ""
    kubernetes_ca: str = "/var/run/secrets/kubernetes.io/serviceaccount/ca.crt"
    kubernetes_token_file: str = "/var/run/secrets/kubernetes.io/serviceaccount/token"
    collect_log_signals: bool = False
    collect_previous_logs: bool = False
    previous_log_namespaces: tuple[str, ...] = ()
    kubernetes_max_investigations: int = 20
    investigation_timeout: float = 45.0
    investigation_max_requests: int = 24
    manual_investigation_interval: int = 60
    loki_url: str = ""
    loki_token: str = field(default="", repr=False)
    collect_application_logs: bool = False
    application_log_namespaces: tuple[str, ...] = ()
    ingress_controller_namespace: str = ""
    ingress_controller_selector: str = ""
    cluster: str = "default"
    environment: str = "default"
    scan_interval: int = 300
    condition_scan_interval: int = 60
    telemetry_scan_interval: int = 180
    baseline_days: int = 7
    resolution: int = 300
    baseline_resolution: int = 1800
    query_timeout: float = 15
    query_retries: int = 2
    concurrency: int = 4
    max_series: int = 500
    max_samples: int = 250000
    max_cache_samples: int = 500000
    max_response_bytes: int = 16000000
    llm_max_tokens: int = 1200
    llm_max_calls: int = 3
    llm_input_bytes: int = 24000
    metric_filter: str = ""
    categories: tuple[str, ...] = ()
    cpu_spike_ratio: float = 2.5
    cpu_saturation: float = .9
    memory_growth_ratio: float = .2
    disk_warning: float = .85
    scheduler_enabled: bool = True
    historical_reconciliation_enabled: bool = False
    lifecycle_epoch: float = 0.0
    detector_shadow_enabled: bool = False
    incident_persistence_enabled: bool = True
    elasticsearch_url: str = ""
    elasticsearch_token: str = field(default="", repr=False)
    elasticsearch_username: str = field(default="", repr=False)
    elasticsearch_password: str = field(default="", repr=False)
    elasticsearch_ca: str = ""
    otlp_url: str = ""
    tracing_url: str = ""
    tracing_provider: str = "jaeger"
    tracing_token: str = field(default="", repr=False)
    cluster_registry: str = ""
    sqlserver_dsn: str = field(default="", repr=False)
    sqlserver_host: str = ""
    sqlserver_port: int = 1433
    sqlserver_database: str = "master"
    sqlserver_username: str = field(default="", repr=False)
    sqlserver_password: str = field(default="", repr=False)
    postgresql_monitor_dsn: str = field(default="", repr=False)
    kafka_bootstrap: str = field(default="", repr=False)
    kafka_security_protocol: str = "PLAINTEXT"
    kafka_sasl_mechanism: str = ""
    kafka_sasl_username: str = field(default="", repr=False)
    kafka_sasl_password: str = field(default="", repr=False)
    kafka_ssl_ca: str = ""
    llm_cost_ceiling_usd: float = 0.0
    jira_url: str = ""
    jira_email: str = field(default="", repr=False)
    jira_token: str = field(default="", repr=False)
    jira_cloud_id: str = ""
    jira_project: str = ""
    jira_issue_type: str = "Task"
    jira_auto_create: bool = False
    jira_auto_resolve: bool = False
    console_url: str = ""

    def __post_init__(self):
        for name in ("prometheus_url", "thanos_url", "alertmanager_url", "litellm_url", "kubernetes_url", "loki_url", "elasticsearch_url", "otlp_url", "tracing_url"):
            object.__setattr__(self, name, validate_url(getattr(self, name), name))
        if self.jira_url:
            from .jira import validate_cloud_id, validate_site
            object.__setattr__(self, "jira_url", validate_site(self.jira_url))
            object.__setattr__(self, "jira_cloud_id", validate_cloud_id(self.jira_cloud_id))
        if self.console_url:
            from .jira import validate_site
            object.__setattr__(self, "console_url", validate_site(self.console_url))
        if self.jira_auto_create or self.jira_auto_resolve:
            raise ValueError("automatic Jira ticket creation and resolution stay disabled")
        if self.tracing_provider not in {"jaeger", "tempo"}:
            raise ValueError("tracing_provider must be jaeger or tempo")
        for name in ("scan_interval", "condition_scan_interval", "telemetry_scan_interval", "baseline_days", "resolution", "baseline_resolution", "concurrency", "max_series", "max_samples", "max_cache_samples", "max_response_bytes", "llm_max_tokens", "llm_input_bytes", "kubernetes_max_investigations", "investigation_max_requests", "manual_investigation_interval", "sqlserver_port"):
            if getattr(self, name) <= 0:
                raise ValueError(f"{name} must be positive")
        if not self.cluster or not self.environment:
            raise ValueError("cluster and environment must be configured")
        if self.kafka_security_protocol not in {"PLAINTEXT", "SSL", "SASL_PLAINTEXT", "SASL_SSL"}:
            raise ValueError("kafka_security_protocol must be PLAINTEXT, SSL, SASL_PLAINTEXT or SASL_SSL")
        if self.elasticsearch_token and self.elasticsearch_username:
            raise ValueError("choose Elasticsearch bearer or basic authentication")
        if self.query_timeout <= 0 or self.investigation_timeout <= 0 or not 0 <= self.query_retries <= 5 or self.llm_max_calls < 0:
            raise ValueError("invalid timeout, retries or model call budget")
        if self.lifecycle_epoch < 0:
            raise ValueError("lifecycle_epoch must be zero or a unix timestamp")
        if not 0 < self.cpu_saturation <= 1 or not 0 < self.disk_warning <= 1 or self.cpu_spike_ratio <= 1 or self.memory_growth_ratio <= 0:
            raise ValueError("invalid detector thresholds")
        if self.investigation_provider not in {"litellm", "grok", "deterministic"}:
            raise ValueError("investigation_provider must be litellm, grok or deterministic")
        if self.llm_cost_ceiling_usd < 0:
            raise ValueError("llm_cost_ceiling_usd must be zero or positive")
        if self.prometheus_token and self.prometheus_username:
            raise ValueError("choose bearer or basic authentication")
        # Injected label selectors are not accepted; these are server-controlled settings.
        if any(c in self.metric_filter for c in "{}\n\r"):
            raise ValueError("metric_filter must contain only label matchers")

    @classmethod
    def from_env(cls):
        defaults = cls()
        values = {}
        for name in cls.__dataclass_fields__:
            raw = os.getenv("SENTINEL_" + name.upper())
            if raw is None:
                continue
            default = getattr(defaults, name)
            if isinstance(default, bool):
                if raw.lower() not in {"true", "false"}:
                    raise ValueError(f"{name} must be true or false")
                values[name] = raw.lower() == "true"
            elif isinstance(default, int):
                values[name] = int(raw)
            elif isinstance(default, float):
                values[name] = float(raw)
            elif isinstance(default, tuple):
                values[name] = tuple(x.strip() for x in raw.split(",") if x.strip())
            else:
                values[name] = raw
        return cls(**values)
