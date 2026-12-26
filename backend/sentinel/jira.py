"""Jira Cloud REST adapter. Credentials stay server-side."""
from __future__ import annotations

import base64
import json
import re
from urllib.parse import urlsplit

import httpx

ISSUE_KEY = re.compile(r"^[A-Z][A-Z0-9]+-\d+$")
SAFE_TEXT = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")


def configured(settings):
    return bool(settings.jira_url and settings.jira_email and settings.jira_token and settings.jira_project)


def public_status(settings, link=None):
    return {
        "configured": configured(settings),
        "site": settings.jira_url or None,
        "project": settings.jira_project or None,
        "issue_type": settings.jira_issue_type or None,
        "authentication": "server_secret" if settings.jira_token else "unconfigured",
        "auto_create": bool(settings.jira_auto_create),
        "auto_resolve": bool(settings.jira_auto_resolve),
        "status": "configured" if configured(settings) else "not_configured",
        "link": link,
        "credential_reference": "server_secret" if settings.jira_token else "unconfigured",
    }


def status_payload(settings, store, incident_id=None):
    link = store.jira_link(incident_id) if incident_id else None
    payload = public_status(settings, link)
    if not configured(settings):
        payload["facts"] = ["Jira Cloud is not configured."]
        payload["configuration_path"] = "/administration/integrations"
    elif link:
        payload["facts"] = [f"Incident is linked to {link.get('issue_key')}."]
    else:
        payload["facts"] = ["Jira is configured. No ticket is linked to this incident."]
    return payload


def _clean(value, limit=4000):
    text = SAFE_TEXT.sub("", str(value or ""))
    return text[:limit]


def preview_ticket(settings, incident, investigation=None, link=None):
    anomaly = incident.get("anomaly") or {}
    rca = ((investigation or {}).get("rca") or ((incident.get("diagnosis") or {}).get("rca") or {}))
    resource = anomaly.get("resource") or {}
    summary = _clean(anomaly.get("summary") or f"Sentinel incident {incident.get('id')}", 240)
    body = [
        f"Sentinel incident UUID: {incident.get('id')}",
        f"Status: {incident.get('status')}",
        f"Severity: {anomaly.get('severity') or 'unknown'}",
        f"Environment: {settings.environment}",
        f"Cluster: {settings.cluster}",
        f"Category: {anomaly.get('category') or 'unknown'}",
        f"Resource: {json.dumps(resource, sort_keys=True)}",
        f"Description: {anomaly.get('summary') or 'No detector summary is stored.'}",
        f"Root cause: {rca.get('most_likely_root_cause') or 'Insufficient evidence'}",
        f"Confidence: {rca.get('diagnosis_status') or 'insufficient_evidence'} {rca.get('confidence') if rca.get('confidence') is not None else ''}".strip(),
        "Recommended actions:",
    ]
    actions = rca.get("recommended_actions") or rca.get("investigation_steps") or ["Review stored Sentinel evidence."]
    body.extend(f"- {item}" for item in actions[:8])
    body.append(f"Sentinel link: /incidents/{incident.get('id')}")
    correlation = incident.get("correlation") or {}
    if correlation.get("related_ids"):
        body.append("Related incidents: " + ", ".join(correlation.get("related_ids")[:8]))
    return {
        "project": settings.jira_project or None,
        "issue_type": settings.jira_issue_type or "Bug",
        "summary": summary,
        "description": "\n".join(body),
        "labels": ["sentinel", settings.environment, anomaly.get("severity") or "unknown"],
        "incident_id": incident.get("id"),
        "existing_link": link,
        "requires_confirmation": True,
        "auto_create": False,
    }


def _auth_header(settings):
    token = base64.b64encode(f"{settings.jira_email}:{settings.jira_token}".encode()).decode()
    return {"Authorization": f"Basic {token}", "Accept": "application/json", "Content-Type": "application/json"}


def _client(settings, transport=None):
    return httpx.Client(timeout=settings.query_timeout, transport=transport, follow_redirects=False, trust_env=False, verify=True)


def test_connection(settings, transport=None):
    if not settings.jira_url or not settings.jira_email or not settings.jira_token:
        return {"ok": False, "status": "not_configured", "error": "jira_unconfigured"}
    try:
        with _client(settings, transport) as client:
            response = client.get(settings.jira_url + "/rest/api/3/myself", headers=_auth_header(settings))
        if response.status_code in {401, 403}:
            return {"ok": False, "status": "connection_failed", "error": "jira_authentication_failed"}
        response.raise_for_status()
        payload = response.json()
        return {"ok": True, "status": "connected", "account": payload.get("displayName") or payload.get("emailAddress") or "authenticated"}
    except (httpx.HTTPError, ValueError, TypeError):
        return {"ok": False, "status": "connection_failed", "error": "jira_connection_failed"}


def discover_projects(settings, transport=None):
    if not configured(settings) and not (settings.jira_url and settings.jira_email and settings.jira_token):
        return {"status": "not_configured", "items": []}
    try:
        with _client(settings, transport) as client:
            response = client.get(settings.jira_url + "/rest/api/3/project/search", headers=_auth_header(settings), params={"maxResults": 50})
        response.raise_for_status()
        items = [{"id": item.get("id"), "key": item.get("key"), "name": item.get("name")} for item in (response.json().get("values") or [])]
        return {"status": "ok", "items": items}
    except (httpx.HTTPError, ValueError, TypeError):
        return {"status": "connection_failed", "items": [], "error": "jira_connection_failed"}


def discover_issue_types(settings, transport=None):
    if not settings.jira_project:
        return {"status": "not_configured", "items": []}
    try:
        with _client(settings, transport) as client:
            response = client.get(settings.jira_url + f"/rest/api/3/issue/createmeta/{settings.jira_project}/issuetypes", headers=_auth_header(settings))
        response.raise_for_status()
        items = [{"id": item.get("id"), "name": item.get("name")} for item in (response.json().get("issueTypes") or response.json().get("values") or [])]
        return {"status": "ok", "items": items}
    except (httpx.HTTPError, ValueError, TypeError):
        return {"status": "connection_failed", "items": [], "error": "jira_connection_failed"}


def create_issue(settings, preview, transport=None):
    if not configured(settings):
        raise PermissionError("jira_unconfigured")
    document = {
        "type": "doc",
        "version": 1,
        "content": [{"type": "paragraph", "content": [{"type": "text", "text": preview["description"][:30000]}]}],
    }
    body = {
        "fields": {
            "project": {"key": settings.jira_project},
            "issuetype": {"name": settings.jira_issue_type or "Bug"},
            "summary": preview["summary"][:240],
            "description": document,
            "labels": [label for label in preview.get("labels") or [] if re.fullmatch(r"[A-Za-z0-9_-]+", str(label))],
        }
    }
    with _client(settings, transport) as client:
        response = client.post(settings.jira_url + "/rest/api/3/issue", headers=_auth_header(settings), json=body)
    if response.status_code >= 400:
        raise RuntimeError("jira_create_failed")
    payload = response.json()
    key = payload.get("key")
    if not key or not ISSUE_KEY.fullmatch(key):
        raise RuntimeError("jira_create_failed")
    site = settings.jira_url.rstrip("/")
    return {"issue_key": key, "issue_url": f"{site}/browse/{key}", "id": payload.get("id")}


def fetch_issue(settings, issue_key, transport=None):
    if not ISSUE_KEY.fullmatch(issue_key or ""):
        raise ValueError("invalid_jira_issue_key")
    if not (settings.jira_url and settings.jira_email and settings.jira_token):
        raise PermissionError("jira_unconfigured")
    with _client(settings, transport) as client:
        response = client.get(settings.jira_url + f"/rest/api/3/issue/{issue_key}", headers=_auth_header(settings), params={"fields": "summary,status,assignee"})
    if response.status_code == 404:
        raise KeyError("jira_issue_not_found")
    if response.status_code >= 400:
        raise RuntimeError("jira_connection_failed")
    payload = response.json()
    fields = payload.get("fields") or {}
    assignee = fields.get("assignee") or {}
    status = (fields.get("status") or {}).get("name")
    site = settings.jira_url.rstrip("/")
    return {
        "issue_key": payload.get("key") or issue_key,
        "issue_url": f"{site}/browse/{payload.get('key') or issue_key}",
        "status": status,
        "assignee": assignee.get("displayName"),
        "summary": fields.get("summary"),
    }


def validate_site(url):
    parsed = urlsplit(url or "")
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("jira_url must be an HTTPS URL without credentials, query or fragment")
    return url.rstrip("/")
