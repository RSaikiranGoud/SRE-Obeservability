from __future__ import annotations

from dataclasses import dataclass, field
import json
import os
import ssl
from urllib.parse import urlsplit


ROLES = ("Viewer", "Operator", "Administrator")


def _require_http_url(value: str, name: str) -> str:
    parsed = urlsplit(value)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError(f"{name} must be an HTTP(S) URL without credentials")
    return value.rstrip("/")


@dataclass(frozen=True)
class GatewaySettings:
    oidc_issuer: str = ""
    oidc_provider_name: str = ""
    oidc_client_id: str = ""
    oidc_client_secret: str = field(default="", repr=False)
    oidc_redirect_url: str = ""
    oidc_scopes: str = "openid profile email groups"
    oidc_groups_claim: str = "groups"
    oidc_end_session_url: str = ""
    role_mapping: dict[str, str] = field(default_factory=dict)
    session_secret: str = field(default="", repr=False)
    session_idle_seconds: int = 1800
    session_absolute_seconds: int = 28800
    public_origin: str = ""
    cookie_secure: bool = True
    live_proxy_enabled: bool = False
    telemetry_proxy_enabled: bool = False
    telemetry_query_enabled: bool = False
    alertmanager_query_enabled: bool = False
    inventory_query_enabled: bool = False
    loki_query_enabled: bool = False
    live_investigate_enabled: bool = False
    api_token: str = field(default="", repr=False)
    backend_url: str = "http://sentinel.sentinel-ai-sre.svc.cluster.local:8000"
    prometheus_url: str = "http://monitoring-kube-prometheus-prometheus.monitoring.svc.cluster.local:9090"
    tls_ca_file: str = ""

    def __post_init__(self) -> None:
        if self.oidc_issuer:
            object.__setattr__(self, "oidc_issuer", _require_http_url(self.oidc_issuer, "oidc_issuer"))
        if self.oidc_redirect_url:
            object.__setattr__(
                self, "oidc_redirect_url", _require_http_url(self.oidc_redirect_url, "oidc_redirect_url")
            )
        if self.public_origin:
            object.__setattr__(self, "public_origin", _require_http_url(self.public_origin, "public_origin"))
        if self.backend_url:
            object.__setattr__(self, "backend_url", _require_http_url(self.backend_url, "backend_url"))
        if self.prometheus_url:
            object.__setattr__(self, "prometheus_url", _require_http_url(self.prometheus_url, "prometheus_url"))
        if self.session_idle_seconds <= 0 or self.session_absolute_seconds <= 0:
            raise ValueError("session timeouts must be positive")
        if self.tls_ca_file and not os.path.isfile(self.tls_ca_file):
            raise ValueError("tls_ca_file must be an existing CA bundle")
        unknown = {role for role in self.role_mapping.values() if role not in ROLES}
        if unknown:
            raise ValueError("role mapping may only use Viewer, Operator or Administrator")

    @property
    def configured(self) -> bool:
        return bool(
            self.oidc_issuer
            and self.oidc_client_id
            and self.oidc_redirect_url
            and self.session_secret
            and self.public_origin
        )

    @classmethod
    def from_env(cls) -> "GatewaySettings":
        mapping_raw = os.getenv("SENTINEL_ROLE_MAPPING", "{}")
        mapping = json.loads(mapping_raw) if mapping_raw else {}
        if not isinstance(mapping, dict):
            raise ValueError("SENTINEL_ROLE_MAPPING must be a JSON object")
        return cls(
            oidc_issuer=os.getenv("SENTINEL_OIDC_ISSUER", ""),
            oidc_provider_name=os.getenv("SENTINEL_OIDC_PROVIDER_NAME", ""),
            oidc_client_id=os.getenv("SENTINEL_OIDC_CLIENT_ID", ""),
            oidc_client_secret=os.getenv("SENTINEL_OIDC_CLIENT_SECRET", ""),
            oidc_redirect_url=os.getenv("SENTINEL_OIDC_REDIRECT_URL", ""),
            oidc_scopes=os.getenv("SENTINEL_OIDC_SCOPES", "openid profile email groups"),
            oidc_groups_claim=os.getenv("SENTINEL_OIDC_GROUPS_CLAIM", "groups"),
            oidc_end_session_url=os.getenv("SENTINEL_OIDC_END_SESSION_URL", ""),
            role_mapping={str(key): str(value) for key, value in mapping.items()},
            session_secret=os.getenv("SENTINEL_SESSION_SECRET", ""),
            session_idle_seconds=int(os.getenv("SENTINEL_SESSION_IDLE_SECONDS", "1800")),
            session_absolute_seconds=int(os.getenv("SENTINEL_SESSION_ABSOLUTE_SECONDS", "28800")),
            public_origin=os.getenv("SENTINEL_PUBLIC_ORIGIN", ""),
            cookie_secure=os.getenv("SENTINEL_COOKIE_SECURE", "true").lower() == "true",
            live_proxy_enabled=os.getenv("SENTINEL_LIVE_PROXY_ENABLED", "false").lower() == "true",
            telemetry_proxy_enabled=os.getenv("SENTINEL_TELEMETRY_PROXY_ENABLED", "false").lower() == "true",
            telemetry_query_enabled=os.getenv("SENTINEL_TELEMETRY_QUERY_ENABLED", "false").lower() == "true",
            alertmanager_query_enabled=os.getenv("SENTINEL_ALERTMANAGER_QUERY_ENABLED", "false").lower() == "true",
            inventory_query_enabled=os.getenv("SENTINEL_INVENTORY_QUERY_ENABLED", "false").lower() == "true",
            loki_query_enabled=os.getenv("SENTINEL_LOKI_QUERY_ENABLED", "false").lower() == "true",
            live_investigate_enabled=os.getenv("SENTINEL_LIVE_INVESTIGATE_ENABLED", "false").lower() == "true",
            api_token=os.getenv("SENTINEL_API_TOKEN", ""),
            backend_url=os.getenv(
                "SENTINEL_BACKEND_URL",
                "http://sentinel.sentinel-ai-sre.svc.cluster.local:8000",
            ),
            prometheus_url=os.getenv(
                "SENTINEL_PROMETHEUS_URL",
                "http://monitoring-kube-prometheus-prometheus.monitoring.svc.cluster.local:9090",
            ),
            tls_ca_file=os.getenv("SENTINEL_TLS_CA_FILE", ""),
        )

    def tls_verify(self) -> bool | ssl.SSLContext:
        if not self.tls_ca_file:
            return True
        context = ssl.create_default_context()
        context.load_verify_locations(cafile=self.tls_ca_file)
        return context
