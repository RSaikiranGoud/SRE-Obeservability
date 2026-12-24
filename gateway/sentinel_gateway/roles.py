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
    re.compile(r"^/api/telemetry/live$"),
)

OPERATOR_PATHS = (re.compile(rf"^/api/v1/incidents/{UUID}/investigate$"),)
ADMIN_PATHS = (re.compile(r"^/api/v1/analysis/run$"),)


def map_groups(groups: list[str], mapping: dict[str, str]) -> str | None:
    matched = [mapping[group] for group in groups if group in mapping]
    if not matched:
        return None
    return max(matched, key=lambda role: ROLE_RANK[role])


def required_role(method: str, path: str) -> str | None:
    verb = method.upper()
    pathname = path.split("?", 1)[0]
    if verb == "GET" and any(pattern.match(pathname) for pattern in READ_PATHS):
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
