"""Bounded defensive redaction before evidence persistence or model sharing."""
import re
from urllib.parse import urlsplit

REDACTED = "[REDACTED]"
SENSITIVE = r"(?:password|passwd|secret|token|api[_-]?key|access[_-]?key|credential|authorization|dsn|connection[_-]?string)"


class Redactor:
    def __init__(self, settings, container=None):
        self.values = set()
        for name in ("api_token", "database_url", "litellm_key", "loki_token", "prometheus_token", "prometheus_password", "sqlserver_dsn", "sqlserver_password", "postgresql_monitor_dsn", "kafka_bootstrap", "kafka_sasl_password", "elasticsearch_token", "elasticsearch_password", "tracing_token"):
            value = getattr(settings, name, "")
            if value:
                self.values.add(value)
                try:
                    password = urlsplit(value).password
                    if password:
                        self.values.add(password)
                except ValueError:
                    pass
        # Inline env values are never part of the evidence contract. Remember
        # them only to remove echoes in messages, arguments and previous logs.
        for env in (container or {}).get("env", []):
            if isinstance(env.get("value"), str) and len(env["value"]) >= 4:
                self.values.add(env["value"])

    def text(self, value, limit=2000):
        text = str(value or "")
        for secret in sorted(self.values, key=len, reverse=True):
            text = text.replace(secret, REDACTED)
        text = re.sub(r"(?i)(https?|postgres(?:ql)?|redis|amqps?)://[^\s/@]+@", r"\1://[REDACTED]@", text)
        text = re.sub(r"(?i)\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+", r"\1 [REDACTED]", text)
        assignment = rf'''(?ix)\b([\w.-]*{SENSITIVE}[\w.-]*)["']?\s*[:=]\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^\s;,}}]+)'''
        text = re.sub(assignment, lambda m: m[1]+"="+REDACTED, text)
        text = re.sub(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b", REDACTED, text)
        text = re.sub(r"\b(?:sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16})\b", REDACTED, text)
        text = re.sub(r"-----BEGIN [^-]*(?:PRIVATE KEY|CERTIFICATE)-----.*?-----END [^-]+-----", REDACTED, text, flags=re.S)
        # Unknown opaque values are conservatively withheld. Image digest hex
        # is public identity, not a credential, and is intentionally retained.
        opaque = re.compile(r"(?<![A-Za-z0-9])[A-Za-z0-9_+/=-]{32,}(?![A-Za-z0-9])")
        text = opaque.sub(lambda m: m[0] if text[max(0,m.start()-7):m.start()] == "sha256:" and re.fullmatch(r"[a-fA-F0-9]{64}", m[0]) else REDACTED, text)
        return text[:limit] + (" [TRUNCATED]" if len(text) > limit else "")

    def argv(self, values):
        output, hide_next = [], False
        for value in values[:32]:
            if hide_next:
                output.append(REDACTED)
                hide_next = False
                continue
            value = str(value)
            output.append(self.text(value, 2000))
            hide_next = bool(re.fullmatch(rf"(?i)--?[\w-]*{SENSITIVE}[\w-]*", value))
        return output
