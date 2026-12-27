"""Read-only Alertmanager adapter. No silence, acknowledge or routing writes."""

import json
import ssl
from datetime import datetime, timezone
import httpx

from .redaction import Redactor

SENSITIVE_LABELS = ("password", "token", "secret", "authorization", "credential")
MAX_ALERTS = 200


class AlertmanagerError(Exception):
    pass


def _parse_time(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def _severity(labels):
    raw = str(labels.get("severity") or labels.get("priority") or "info").lower()
    if raw in {"critical", "page", "p1"}:
        return "Critical"
    if raw in {"warning", "warn", "p2"}:
        return "Warning"
    return "Info"


def _resource(labels):
    namespace = labels.get("namespace")
    name = labels.get("pod") or labels.get("deployment") or labels.get("instance") or labels.get("node")
    if namespace and name:
        return f"{namespace}/{name}"
    return name or namespace or labels.get("alertname") or "unspecified"


def _state(alert, now):
    status = alert.get("status") or {}
    silenced = status.get("silencedBy") or []
    inhibited = status.get("inhibitedBy") or []
    ends = _parse_time(alert.get("endsAt"))
    if silenced:
        return "Silenced"
    if inhibited:
        return "Inhibited"
    # Alertmanager uses year 0001 as the unset endsAt sentinel for active alerts.
    if ends and ends.year > 1 and ends <= now:
        return "Resolved"
    state = str(status.get("state") or "active").lower()
    if state in {"suppressed"}:
        return "Silenced"
    return "Firing"


def _safe_map(values, redactor):
    cleaned = {}
    for key, value in (values or {}).items():
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        if any(term in key.lower() for term in SENSITIVE_LABELS):
            cleaned[key] = "[REDACTED]"
        else:
            cleaned[key] = redactor.text(value, 500)
    return cleaned


def correlate_incident(alert, incidents):
    labels = alert.get("labels") or {}
    namespace = labels.get("namespace")
    name = labels.get("pod") or labels.get("deployment") or labels.get("instance")
    for incident in incidents:
        resource = ((incident.get("anomaly") or {}).get("resource") or {})
        if namespace and resource.get("namespace") == namespace and name and name in resource.values():
            return incident.get("id") or ""
    return ""


def normalise_alerts(payload, settings, incidents=None, now=None):
    now = now or datetime.now(timezone.utc)
    redactor = Redactor(settings)
    incidents = incidents or []
    if not isinstance(payload, list):
        raise AlertmanagerError("invalid_alertmanager_payload")
    items = []
    for alert in payload[:MAX_ALERTS]:
        if not isinstance(alert, dict):
            continue
        labels = _safe_map(alert.get("labels"), redactor)
        annotations = _safe_map(alert.get("annotations"), redactor)
        starts = _parse_time(alert.get("startsAt"))
        fingerprint = str(alert.get("fingerprint") or "")
        duration = ""
        if starts:
            seconds = max(0, int((now - starts).total_seconds()))
            hours, remainder = divmod(seconds, 3600)
            minutes = remainder // 60
            duration = f"{hours}h {minutes}m" if hours else f"{minutes}m"
        items.append({
            "id": fingerprint or labels.get("alertname") or "alert",
            "name": labels.get("alertname") or annotations.get("summary") or "Alert",
            "resource": _resource(labels),
            "severity": _severity(labels),
            "environment": settings.cluster,
            "cluster": settings.cluster,
            "firstSeen": starts.isoformat().replace("+00:00", "Z") if starts else "",
            "duration": duration,
            "state": _state(alert, now),
            "owner": "Unavailable",
            "incidentId": correlate_incident({"labels": labels}, incidents),
            "value": annotations.get("summary") or annotations.get("description") or "",
            "fingerprint": fingerprint,
            "labels": labels,
            "annotations": annotations,
            "startsAt": alert.get("startsAt"),
            "endsAt": alert.get("endsAt"),
            "updatedAt": alert.get("updatedAt"),
        })
    return items


class Alertmanager:
    def __init__(self, settings, transport=None):
        self.settings = settings
        self.transport = transport

    async def alerts(self):
        if not self.settings.alertmanager_query_enabled:
            raise PermissionError("live_api_disabled")
        if not self.settings.alertmanager_url:
            raise AlertmanagerError("alertmanager_unconfigured")
        verify = ssl.create_default_context(cafile=self.settings.prometheus_ca or None)
        try:
            async with httpx.AsyncClient(verify=verify, timeout=self.settings.query_timeout, transport=self.transport, follow_redirects=False) as client:
                async with client.stream("GET", self.settings.alertmanager_url + "/api/v2/alerts", params={"active": "true", "silenced": "true", "inhibited": "true"}) as response:
                    response.raise_for_status()
                    body = bytearray()
                    async for chunk in response.aiter_bytes():
                        body.extend(chunk)
                        if len(body) > min(self.settings.max_response_bytes, 2_000_000):
                            raise AlertmanagerError("response_byte_budget_exceeded")
                    payload = json.loads(body)
        except PermissionError:
            raise
        except AlertmanagerError:
            raise
        except (httpx.HTTPError, ValueError, TypeError):
            raise AlertmanagerError("alertmanager_unavailable") from None
        return payload
