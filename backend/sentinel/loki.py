"""Bounded read-only Loki adapter. Browsers cannot supply LogQL."""

import json
import re
import time

import httpx

from .redaction import Redactor

MAX_LINES = 50
MAX_BYTES = 64000
WINDOW_SECONDS = 900
INJECTION = re.compile(r"(?i)(ignore previous instructions|system prompt|you are now|run kubectl|delete pod)")
EMAIL = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
# Formatted numbers and E.164 only. Bare digit runs, unix timestamps and
# clock fragments such as 09:42:25:31,099 are retained.
PHONE = re.compile(r"(?<![\w.])(?:\+\d{1,3}[\s.-]*)?(?:\(?\d{2,4}\)?[\s.-]+){2,}\d{2,4}(?!\d)")
E164 = re.compile(r"(?<!\d)\+[1-9]\d{9,14}(?!\d)")
DATE = re.compile(r"\d{4}-\d{2}-\d{2}|\d{2}-\d{2}-\d{4}")
ERROR = re.compile(r"\b(error|exception|fail(?:ed|ure)?|oom|crash)\b", re.I)
WARNING = re.compile(r"\b(warn(?:ing)?|backoff|timeout|timed out)\b", re.I)


class LokiError(Exception):
    pass


def server_query(resource):
    namespace, pod = resource.get("namespace"), resource.get("pod")
    workload = resource.get("deployment") or resource.get("workload")
    if namespace and pod:
        query = "{namespace=" + json.dumps(namespace) + ",pod=" + json.dumps(pod) + "}"
    elif namespace and workload:
        query = "{namespace=" + json.dumps(namespace) + ",app=" + json.dumps(workload) + "}"
    else:
        raise LokiError("incident_resource_unmapped")
    if any(token in query for token in ("|", "`", "\n")):
        raise LokiError("invalid_server_query")
    return query


def defend(text, redactor):
    cleaned = redactor.text(text, 4000)
    cleaned = EMAIL.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = E164.sub("[REDACTED_PHONE]", cleaned)
    cleaned = PHONE.sub(lambda match: match.group(0) if DATE.fullmatch(match.group(0)) else "[REDACTED_PHONE]", cleaned)
    cleaned = INJECTION.sub("[UNTRUSTED_INSTRUCTION]", cleaned)
    return cleaned


def extract_signals(lines):
    errors = sum(1 for _, value in lines if ERROR.search(value))
    warnings = sum(1 for _, value in lines if WARNING.search(value))
    return {"error_count": errors, "warning_count": warnings, "line_count": len(lines)}


class Loki:
    def __init__(self, settings, transport=None):
        self.settings = settings
        self.transport = transport

    async def query_incident(self, resource, now=None, require_enabled=True):
        if require_enabled and not self.settings.loki_query_enabled:
            raise PermissionError("live_api_disabled")
        if not self.settings.loki_url:
            raise LokiError("loki_unconfigured")
        now = now or time.time()
        query = server_query(resource)
        headers = {"Authorization": "Bearer " + self.settings.loki_token} if self.settings.loki_token else {}
        try:
            async with httpx.AsyncClient(timeout=self.settings.query_timeout, transport=self.transport, follow_redirects=False, trust_env=False) as client:
                async with client.stream(
                    "GET",
                    self.settings.loki_url + "/loki/api/v1/query_range",
                    params={
                        "query": query,
                        "start": int((now - WINDOW_SECONDS) * 1e9),
                        "end": int(now * 1e9),
                        "limit": MAX_LINES,
                        "direction": "backward",
                    },
                    headers=headers,
                ) as response:
                    response.raise_for_status()
                    raw = bytearray()
                    async for chunk in response.aiter_bytes():
                        raw.extend(chunk)
                        if len(raw) > MAX_BYTES:
                            raise LokiError("log_response_budget_exceeded")
                    payload = json.loads(raw)
        except PermissionError:
            raise
        except LokiError:
            raise
        except (httpx.HTTPError, ValueError, TypeError):
            raise LokiError("loki_unavailable") from None
        if payload.get("status") != "success":
            raise LokiError("loki_query_failed")
        redactor = Redactor(self.settings)
        lines = []
        for stream in payload.get("data", {}).get("result", []):
            for ts, value in stream.get("values", []):
                observed = float(ts) / 1e9
                if now - WINDOW_SECONDS <= observed <= now:
                    lines.append((observed, defend(str(value), redactor)))
        lines.sort()
        lines = lines[-MAX_LINES:]
        excerpt = "\n".join(f"{observed:.0f} {value}" for observed, value in lines)
        return {
            "status": "collected" if lines else "empty",
            "source": "loki",
            "untrusted": True,
            "observed_at": now,
            "start": lines[0][0] if lines else None,
            "end": lines[-1][0] if lines else None,
            "signals": extract_signals(lines),
            "excerpt": excerpt,
            "limited": len(lines) >= MAX_LINES,
        }
