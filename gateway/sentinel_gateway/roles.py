from __future__ import annotations

import re

ROLE_RANK = {"Viewer": 1, "Operator": 2, "Administrator": 3}

UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"

READ_PATHS = (
    re.compile(r"^/api/sentinel/session$"),
    re.compile(r"^/api/sentinel/health$"),
    re.compile(r"^/api/sentinel/ready$"),
    re.compile(r"^/api/v1/metrics/status$"),
    re.compile(r"^/api/v1/anomalies$"),
    re.compile(r"^/api/v1/incidents$"),
    re.compile(rf"^/api/v1/incidents/{UUID}$"),
    re.compile(rf"^/api/v1/incidents/{UUID}/investigation$"),
    re.compile(rf"^/api/v1/incidents/{UUID}/logs$"),
    re.compile(r"^/api/v1/investigation/models$"),
    re.compile(r"^/api/v1/datasources$"),
    re.compile(r"^/api/v1/intelligence$"),
    re.compile(r"^/api/v1/intelligence/fixtures$"),
    re.compile(r"^/api/v1/detectors/shadow$"),
    re.compile(r"^/api/v1/telemetry/catalogue$"),
    re.compile(r"^/api/v1/telemetry/query$"),
    re.compile(r"^/api/v1/alerts$"),
    re.compile(r"^/api/v1/inventory$"),
    re.compile(r"^/api/v1/clusters$"),
    re.compile(r"^/api/telemetry/live$"),
    re.compile(r"^/api/v1/copilot/models$"),
    re.compile(r"^/api/v1/copilot/conversations$"),
    re.compile(rf"^/api/v1/copilot/conversations/{UUID}$"),
    re.compile(r"^/api/v1/integrations/jira$"),
    re.compile(rf"^/api/v1/incidents/{UUID}/jira$"),
)

OPERATOR_PATHS = (
    re.compile(rf"^/api/v1/incidents/{UUID}/investigate$"),
    re.compile(rf"^/api/v1/incidents/{UUID}/jira/create$"),
    re.compile(rf"^/api/v1/incidents/{UUID}/jira/link$"),
    re.compile(rf"^/api/v1/incidents/{UUID}/jira/refresh$"),
)
VIEWER_POST_PATHS = (
    re.compile(r"^/api/v1/copilot/conversations$"),
    re.compile(rf"^/api/v1/copilot/conversations/{UUID}/messages$"),
    re.compile(rf"^/api/v1/copilot/conversations/{UUID}/archive$"),
    re.compile(rf"^/api/v1/copilot/conversations/{UUID}/delete$"),
    re.compile(rf"^/api/v1/incidents/{UUID}/jira/preview$"),
)
ADMIN_PATHS = (
    re.compile(r"^/api/v1/analysis/run$"),
    re.compile(r"^/api/v1/datasources/[a-z0-9_-]+/test$"),
    re.compile(r"^/api/v1/integrations/jira/test$"),
)
ADMIN_GET_PATHS = (
    re.compile(r"^/api/v1/integrations/jira/projects$"),
    re.compile(r"^/api/v1/integrations/jira/issue-types$"),
)


def safe_next_path(value: str | None) -> str:
    if not value:
        return "/overview"
    if not value.startswith("/") or value.startswith("//") or "\\" in value or "://" in value:
        return "/overview"
    if value.startswith("/login") or value.startswith("/oauth2"):
        return "/overview"
    return value


def safe_login_hint(value: str | None) -> str | None:
    if not value:
        return None
    hint = value.strip()
    if len(hint) > 254 or hint.count("@") != 1 or " " in hint or "/" in hint or "\\" in hint:
        return None
    local, domain = hint.split("@", 1)
    if not local or "." not in domain or domain.startswith(".") or domain.endswith("."):
        return None
    return hint


def map_groups(groups: list[str], mapping: dict[str, str]) -> str | None:
    matched = [mapping[group] for group in groups if group in mapping]
    if not matched:
        return None
    return max(matched, key=lambda role: ROLE_RANK[role])


def required_role(method: str, path: str) -> str | None:
    verb = method.upper()
    pathname = path.split("?", 1)[0]
    if verb == "GET" and any(pattern.match(pathname) for pattern in ADMIN_GET_PATHS):
        return "Administrator"
    if verb == "GET" and any(pattern.match(pathname) for pattern in READ_PATHS):
        return "Viewer"
    if verb == "POST" and any(pattern.match(pathname) for pattern in VIEWER_POST_PATHS):
        return "Viewer"
    if verb == "POST" and any(pattern.match(pathname) for pattern in OPERATOR_PATHS):
        return "Operator"
    if verb == "POST" and any(pattern.match(pathname) for pattern in ADMIN_PATHS):
        return "Administrator"
    return None


def role_allows(role: str | None, needed: str) -> bool:
    if not role or role not in ROLE_RANK:
        return False
    return ROLE_RANK[role] >= ROLE_RANK[needed]
