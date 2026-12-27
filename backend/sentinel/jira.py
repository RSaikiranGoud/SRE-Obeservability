"""Jira Cloud REST adapter. Credentials stay server-side."""
from __future__ import annotations

import base64
import json
import re
from datetime import datetime, timezone
from urllib.parse import urlsplit

import httpx

ISSUE_KEY = re.compile(r"^[A-Z][A-Z0-9]+-\d+$")
SAFE_TEXT = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
CLOUD_ID = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
SCOPED_API_ROOT = "https://api.atlassian.com/ex/jira"
REQUIRED_PERMISSIONS = ("BROWSE_PROJECTS", "CREATE_ISSUES")
_CLOUD_ID_CACHE = {}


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
        "api_routing": "scoped_token" if settings.jira_url else None,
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


def _when(value):
    if value in (None, ""):
        return None
    try:
        return datetime.fromtimestamp(float(value), tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    except (TypeError, ValueError, OSError):
        return _clean(value, 64)


def _items(values, limit=8):
    items = []
    for value in values or []:
        text = _clean(value, 500)
        if text:
            items.append(text)
        if len(items) >= limit:
            break
    return items


def _evidence_lines(incident, investigation, rca):
    lines = []
    evidence = (investigation or {}).get("evidence") or ((incident.get("anomaly") or {}).get("evidence") or {})
    if isinstance(evidence, dict):
        for key in ("partition_count", "consumers_available", "consumer_lag", "brokers_online", "brokers_expected", "offline_partitions", "under_replicated_partitions"):
            if key in evidence and evidence.get(key) is not None:
                lines.append(f"{key}: {evidence.get(key)}")
    for item in (rca.get("supporting_evidence") or [])[:12]:
        if not isinstance(item, dict):
            continue
        reference = item.get("reference")
        if reference and str(reference).startswith("evidence.context."):
            continue
        value = item.get("value")
        if reference and value is not None and not isinstance(value, (dict, list)):
            lines.append(f"{reference}: {value}")
    return list(dict.fromkeys(lines))[:16]


def _timeline(incident):
    rows = []
    for label, key in (("First detected", "first_detected"), ("Last detected", "last_detected"), ("Last observed", "last_observed"), ("Last investigated", "last_investigated"), ("Resolved", "resolved_at")):
        stamp = _when(incident.get(key))
        if stamp:
            rows.append(f"{label}: {stamp}")
    for event in (incident.get("history") or [])[:8]:
        if isinstance(event, dict):
            stamp = _when(event.get("at") or event.get("created_at") or event.get("observed_at"))
            detail = event.get("event") or event.get("status") or event.get("summary")
            if stamp or detail:
                rows.append(" · ".join(part for part in (stamp, _clean(detail, 200)) if part))
        elif event:
            rows.append(_clean(event, 200))
    return rows


def _console_link(settings, incident_id):
    base = (getattr(settings, "console_url", "") or "").rstrip("/")
    path = f"/incidents/{incident_id}"
    return f"{base}{path}" if base else path


def _adf_text(text, href=None):
    node = {"type": "text", "text": _clean(text, 4000) or " "}
    if href:
        node["marks"] = [{"type": "link", "attrs": {"href": href}}]
    return node


def _adf_paragraph(text, href=None):
    return {"type": "paragraph", "content": [_adf_text(text, href)]}


def _adf_heading(text, level=2):
    return {"type": "heading", "attrs": {"level": level}, "content": [_adf_text(text)]}


def _adf_bullets(items):
    return {
        "type": "bulletList",
        "content": [{"type": "listItem", "content": [_adf_paragraph(item)]} for item in items],
    }


def _adf_table(rows):
    content = []
    for index, row in enumerate(rows):
        cell_type = "tableHeader" if index == 0 else "tableCell"
        content.append({
            "type": "tableRow",
            "content": [{"type": cell_type, "attrs": {}, "content": [_adf_paragraph(cell)]} for cell in row],
        })
    return {"type": "table", "attrs": {"isNumberColumnEnabled": False, "layout": "default"}, "content": content}


def description_adf(sections):
    content = []
    for section in sections:
        content.append(_adf_heading(section["heading"]))
        if section.get("table"):
            content.append(_adf_table(section["table"]))
        if section.get("paragraphs"):
            content.extend(_adf_paragraph(item) for item in section["paragraphs"])
        if section.get("bullets"):
            content.append(_adf_bullets(section["bullets"]))
        if section.get("link"):
            content.append(_adf_paragraph(section["link"]["text"], section["link"]["href"]))
    return {"type": "doc", "version": 1, "content": content or [_adf_paragraph("No stored incident evidence was available.")]}


def adf_from_text(text):
    content = []
    bullets = []

    def flush_bullets():
        nonlocal bullets
        if bullets:
            content.append(_adf_bullets(bullets))
            bullets = []

    for raw in _clean(text, 30000).splitlines():
        line = raw.strip()
        if not line:
            flush_bullets()
            continue
        if line.startswith("- "):
            bullets.append(line[2:])
            continue
        flush_bullets()
        if line.startswith("# "):
            content.append(_adf_heading(line[2:], 1))
        elif line.startswith("## "):
            content.append(_adf_heading(line[3:], 2))
        elif line.endswith(":") and len(line) < 80:
            content.append(_adf_heading(line[:-1], 2))
        elif line.startswith("http://") or line.startswith("https://"):
            content.append(_adf_paragraph(line, line))
        else:
            content.append(_adf_paragraph(line))
    flush_bullets()
    return {"type": "doc", "version": 1, "content": content or [_adf_paragraph("No description was provided.")]}


def preview_ticket(settings, incident, investigation=None, link=None):
    anomaly = incident.get("anomaly") or {}
    diagnosis = (investigation or {}).get("diagnosis") or incident.get("diagnosis") or {}
    rca = ((investigation or {}).get("rca") or diagnosis.get("rca") or {})
    resource = anomaly.get("resource") or {}
    incident_id = incident.get("id")
    summary = _clean(anomaly.get("summary") or f"Sentinel incident {incident_id}", 240)
    confidence = rca.get("root_cause_confidence")
    if confidence is None:
        confidence = rca.get("confidence")
    if confidence is None:
        hypotheses = diagnosis.get("hypotheses") or []
        confidence = hypotheses[0].get("confidence") if hypotheses else anomaly.get("confidence")
    status = rca.get("diagnosis_status") or diagnosis.get("status") or "insufficient_evidence"
    diagnostic = _items(rca.get("recommended_diagnostic_actions") or diagnosis.get("investigation_steps") or rca.get("recommended_actions") or rca.get("investigation_steps"))
    resolution = _items(rca.get("recommended_remediation") or diagnosis.get("remediation_recommendations"))
    recovery = _items(rca.get("verification_steps"))
    evidence = _evidence_lines(incident, investigation, rca)
    related = _items((incident.get("correlation") or {}).get("related_ids") or rca.get("related_resources"), 8)
    impact = rca.get("observed_impact") or diagnosis.get("impact")
    confirmed = []
    probable = []
    root = rca.get("most_likely_root_cause")
    if root and status == "confirmed":
        confirmed.append(root)
    elif root:
        probable.append(root)
    for item in diagnosis.get("hypotheses") or []:
        cause = item.get("cause") if isinstance(item, dict) else None
        if cause and cause not in confirmed and cause not in probable:
            (confirmed if status == "confirmed" else probable).append(cause)
    for item in diagnosis.get("alternatives") or rca.get("alternative_hypotheses") or []:
        cause = item.get("cause") if isinstance(item, dict) else item
        if cause:
            probable.append(_clean(cause, 400))
    model = (investigation or {}).get("model_source") or diagnosis.get("source")
    revision = (investigation or {}).get("revision") or incident.get("investigation_revision")
    link_url = _console_link(settings, incident_id)
    sections = [
        {"heading": "Executive summary", "paragraphs": [summary]},
        {"heading": "Incident details", "table": [
            ["Field", "Value"],
            ["Severity", anomaly.get("severity") or "unknown"],
            ["Status", incident.get("status") or "unknown"],
            ["First detection", _when(incident.get("first_detected")) or "Not stored"],
            ["Latest observation", _when(incident.get("last_observed") or incident.get("last_detected")) or "Not stored"],
            ["Environment", resource.get("environment") or settings.environment],
            ["Cluster", resource.get("cluster") or settings.cluster],
            ["Category", anomaly.get("category") or "unknown"],
            ["Sentinel incident UUID", incident_id],
            ["Investigation revision", str(revision) if revision is not None else "Not stored"],
            ["AI model used", model or "Not stored"],
            ["Confidence classification", f"{status}{'' if confidence is None else f' {confidence}'}"],
        ]},
        {"heading": "Affected resources", "paragraphs": [json.dumps(resource, sort_keys=True) if resource else "No affected resource is stored."]},
        {"heading": "Business or service impact", "paragraphs": [impact or "No separate business-impact statement is stored."]},
        {"heading": "Observed metrics and supporting evidence", "bullets": evidence or ["No numeric supporting evidence is stored."]},
        {"heading": "Incident timeline", "bullets": _timeline(incident) or ["No timeline events are stored."]},
        {"heading": "Confirmed findings", "bullets": confirmed or ["No confirmed finding is stored."]},
        {"heading": "Probable root causes", "bullets": probable or ["No probable root cause is stored."]},
        {"heading": "Recommended diagnostic actions", "bullets": diagnostic or ["No stored diagnostic action is available."]},
        {"heading": "Suggested resolution steps", "bullets": resolution or ["No stored resolution step is available. Sentinel does not execute remediation."]},
        {"heading": "Acceptance and recovery criteria", "bullets": recovery or ["No stored recovery criteria are available."]},
        {"heading": "Related incidents", "bullets": related or ["No related incidents are stored."]},
        {"heading": "Sentinel incident detail", "link": {"text": link_url, "href": link_url if link_url.startswith("http") else f"https://sentinel.k8s.ad.aurowise.com{link_url}"}},
    ]
    plain = []
    for section in sections:
        plain.append(section["heading"])
        plain.extend(section.get("paragraphs") or [])
        if section.get("table"):
            plain.extend(" | ".join(row) for row in section["table"])
        plain.extend(f"- {item}" for item in section.get("bullets") or [])
        if section.get("link"):
            plain.append(section["link"]["href"])
        plain.append("")
    return {
        "project": settings.jira_project or None,
        "issue_type": settings.jira_issue_type or "Task",
        "summary": summary,
        "description": "\n".join(plain).strip(),
        "description_adf": description_adf(sections),
        "labels": ["sentinel", settings.environment, anomaly.get("severity") or "unknown"],
        "incident_id": incident_id,
        "existing_link": link,
        "requires_confirmation": True,
        "editable": True,
        "auto_create": False,
    }


def apply_preview_edits(preview, summary=None, description=None):
    edited = dict(preview)
    if summary:
        edited["summary"] = _clean(summary, 240)
    if description:
        edited["description"] = _clean(description, 30000)
        edited["description_adf"] = adf_from_text(edited["description"])
    return edited


def _auth_header(settings):
    token = base64.b64encode(f"{settings.jira_email}:{settings.jira_token}".encode()).decode()
    return {"Authorization": f"Basic {token}", "Accept": "application/json", "Content-Type": "application/json"}


def _client(settings, transport=None):
    return httpx.Client(timeout=settings.query_timeout, transport=transport, follow_redirects=False, trust_env=False, verify=True)


def resolve_cloud_id(settings, transport=None):
    configured_id = (getattr(settings, "jira_cloud_id", "") or "").strip()
    if configured_id:
        if not CLOUD_ID.fullmatch(configured_id):
            raise ValueError("jira_cloud_id_invalid")
        return configured_id
    site = (settings.jira_url or "").rstrip("/")
    if not site:
        raise PermissionError("jira_unconfigured")
    cached = _CLOUD_ID_CACHE.get(site)
    if cached:
        return cached
    with _client(settings, transport) as client:
        response = client.get(site + "/_edge/tenant_info", headers={"Accept": "application/json"})
    response.raise_for_status()
    cloud_id = str((response.json() or {}).get("cloudId") or "")
    if not CLOUD_ID.fullmatch(cloud_id):
        raise ValueError("jira_cloud_id_invalid")
    _CLOUD_ID_CACHE[site] = cloud_id
    return cloud_id


def api_base(settings, transport=None):
    return f"{SCOPED_API_ROOT}/{resolve_cloud_id(settings, transport)}"


def _request(settings, method, path, transport=None, **kwargs):
    url = api_base(settings, transport) + path
    with _client(settings, transport) as client:
        return client.request(method, url, headers=_auth_header(settings), **kwargs)


def test_connection(settings, transport=None):
    if not settings.jira_url or not settings.jira_email or not settings.jira_token:
        return {"ok": False, "status": "not_configured", "error": "jira_unconfigured"}
    try:
        cloud_id = resolve_cloud_id(settings, transport)
        response = _request(settings, "GET", "/rest/api/3/myself", transport)
        if response.status_code in {401, 403}:
            return {"ok": False, "status": "connection_failed", "error": "jira_authentication_failed"}
        response.raise_for_status()
        payload = response.json()
        result = {
            "ok": True,
            "status": "connected",
            "account": payload.get("displayName") or payload.get("emailAddress") or "authenticated",
            "cloud_id": cloud_id,
            "api_routing": "scoped_token",
            "project": settings.jira_project or None,
            "issue_type": settings.jira_issue_type or None,
        }
        if settings.jira_project:
            projects = discover_projects(settings, transport)
            issue_types = discover_issue_types(settings, transport)
            permissions = check_permissions(settings, transport)
            result["project_found"] = any(item.get("key") == settings.jira_project for item in projects.get("items") or [])
            result["issue_type_found"] = any(item.get("name") == (settings.jira_issue_type or "Task") for item in issue_types.get("items") or [])
            result["permissions"] = permissions.get("permissions") or {}
            result["projects_status"] = projects.get("status")
            result["issue_types_status"] = issue_types.get("status")
            if projects.get("status") != "ok" or issue_types.get("status") != "ok" or permissions.get("status") != "ok":
                result["ok"] = False
                result["status"] = "connection_failed"
                result["error"] = "jira_discovery_failed"
            elif not result["project_found"] or not result["issue_type_found"] or not all(result["permissions"].get(name) for name in REQUIRED_PERMISSIONS):
                result["ok"] = False
                result["status"] = "permission_failed"
                result["error"] = "jira_permission_failed"
        return result
    except (httpx.HTTPError, ValueError, TypeError, PermissionError):
        return {"ok": False, "status": "connection_failed", "error": "jira_connection_failed"}


def discover_projects(settings, transport=None):
    if not configured(settings) and not (settings.jira_url and settings.jira_email and settings.jira_token):
        return {"status": "not_configured", "items": []}
    try:
        response = _request(settings, "GET", "/rest/api/3/project/search", transport, params={"maxResults": 50})
        response.raise_for_status()
        items = [{"id": item.get("id"), "key": item.get("key"), "name": item.get("name")} for item in (response.json().get("values") or [])]
        return {"status": "ok", "items": items}
    except (httpx.HTTPError, ValueError, TypeError, PermissionError):
        return {"status": "connection_failed", "items": [], "error": "jira_connection_failed"}


def discover_issue_types(settings, transport=None):
    if not settings.jira_project:
        return {"status": "not_configured", "items": []}
    try:
        response = _request(settings, "GET", f"/rest/api/3/issue/createmeta/{settings.jira_project}/issuetypes", transport)
        response.raise_for_status()
        payload = response.json()
        items = [{"id": item.get("id"), "name": item.get("name")} for item in (payload.get("issueTypes") or payload.get("values") or [])]
        return {"status": "ok", "items": items}
    except (httpx.HTTPError, ValueError, TypeError, PermissionError):
        return {"status": "connection_failed", "items": [], "error": "jira_connection_failed"}


def check_permissions(settings, transport=None):
    if not settings.jira_project:
        return {"status": "not_configured", "permissions": {}}
    try:
        response = _request(
            settings,
            "GET",
            "/rest/api/3/mypermissions",
            transport,
            params={"projectKey": settings.jira_project, "permissions": ",".join(REQUIRED_PERMISSIONS)},
        )
        response.raise_for_status()
        payload = (response.json() or {}).get("permissions") or {}
        permissions = {name: bool((payload.get(name) or {}).get("havePermission")) for name in REQUIRED_PERMISSIONS}
        return {"status": "ok", "permissions": permissions}
    except (httpx.HTTPError, ValueError, TypeError, PermissionError):
        return {"status": "connection_failed", "permissions": {}, "error": "jira_connection_failed"}


def create_issue(settings, preview, transport=None):
    if not configured(settings):
        raise PermissionError("jira_unconfigured")
    document = preview.get("description_adf") or adf_from_text(preview.get("description") or "")
    body = {
        "fields": {
            "project": {"key": settings.jira_project},
            "issuetype": {"name": settings.jira_issue_type or "Task"},
            "summary": preview["summary"][:240],
            "description": document,
            "labels": [label for label in preview.get("labels") or [] if re.fullmatch(r"[A-Za-z0-9_-]+", str(label))],
        }
    }
    response = _request(settings, "POST", "/rest/api/3/issue", transport, json=body)
    if response.status_code >= 400:
        raise RuntimeError("jira_create_failed")
    payload = response.json()
    key = payload.get("key")
    if not key or not ISSUE_KEY.fullmatch(key):
        raise RuntimeError("jira_create_failed")
    site = settings.jira_url.rstrip("/")
    return {"issue_key": key, "issue_url": f"{site}/browse/{key}", "id": payload.get("id")}


def update_issue_description(settings, issue_key, preview, transport=None):
    if not ISSUE_KEY.fullmatch(issue_key or ""):
        raise ValueError("invalid_jira_issue_key")
    if not configured(settings):
        raise PermissionError("jira_unconfigured")
    document = preview.get("description_adf") or adf_from_text(preview.get("description") or "")
    body = {"fields": {"summary": preview["summary"][:240], "description": document}}
    response = _request(settings, "PUT", f"/rest/api/3/issue/{issue_key}", transport, json=body)
    if response.status_code >= 400:
        raise RuntimeError("jira_update_failed")
    return fetch_issue(settings, issue_key, transport)


def fetch_issue(settings, issue_key, transport=None):
    if not ISSUE_KEY.fullmatch(issue_key or ""):
        raise ValueError("invalid_jira_issue_key")
    if not (settings.jira_url and settings.jira_email and settings.jira_token):
        raise PermissionError("jira_unconfigured")
    response = _request(settings, "GET", f"/rest/api/3/issue/{issue_key}", transport, params={"fields": "summary,status,assignee"})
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


def validate_cloud_id(value):
    text = (value or "").strip()
    if text and not CLOUD_ID.fullmatch(text):
        raise ValueError("jira_cloud_id must be a UUID")
    return text
