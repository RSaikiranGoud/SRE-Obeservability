from __future__ import annotations

from dataclasses import dataclass
import base64
import hashlib
import json
import secrets
import time

from cryptography.fernet import Fernet, InvalidToken
from itsdangerous import BadSignature, URLSafeTimedSerializer


UNTRUSTED_HEADERS = {
    "authorization",
    "x-user",
    "x-forwarded-user",
    "x-forwarded-email",
    "x-auth-request-user",
    "x-auth-request-email",
    "x-auth-request-preferred-username",
    "x-email",
    "remote-user",
    "x-sentinel-role",
    "x-sentinel-user",
}


def fernet_for(secret: str) -> Fernet:
    digest = hashlib.sha256(secret.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


@dataclass
class SessionData:
    sub: str
    role: str
    csrf: str
    issued_at: int
    last_seen: int
    expires_at: int
    name: str = ""


class SessionManager:
    def __init__(self, secret: str, idle_seconds: int, absolute_seconds: int):
        self.fernet = fernet_for(secret)
        self.login = URLSafeTimedSerializer(secret, salt="sentinel-oidc-login")
        self.idle_seconds = idle_seconds
        self.absolute_seconds = absolute_seconds

    def create(self, sub: str, role: str, name: str = "") -> SessionData:
        now = int(time.time())
        return SessionData(
            sub=sub,
            role=role,
            csrf=secrets.token_urlsafe(32),
            issued_at=now,
            last_seen=now,
            expires_at=now + self.absolute_seconds,
            name=name or sub,
        )

    def dump(self, session: SessionData) -> str:
        payload = {
            "sub": session.sub,
            "role": session.role,
            "csrf": session.csrf,
            "issued_at": session.issued_at,
            "last_seen": session.last_seen,
            "expires_at": session.expires_at,
            "name": session.name,
        }
        return self.fernet.encrypt(json.dumps(payload).encode("utf-8")).decode("ascii")

    def load(self, token: str | None) -> SessionData | None:
        if not token:
            return None
        try:
            payload = json.loads(self.fernet.decrypt(token.encode("ascii")).decode("utf-8"))
        except (InvalidToken, ValueError, json.JSONDecodeError):
            return None
        now = int(time.time())
        payload.setdefault("name", payload.get("sub", ""))
        session = SessionData(**payload)
        if now >= session.expires_at or now - session.last_seen > self.idle_seconds:
            return None
        session.last_seen = now
        return session

    def dump_login(self, payload: dict[str, str]) -> str:
        return self.login.dumps(payload)

    def load_login(self, token: str | None, max_age: int = 600) -> dict[str, str] | None:
        if not token:
            return None
        try:
            data = self.login.loads(token, max_age=max_age)
        except BadSignature:
            return None
        if not isinstance(data, dict):
            return None
        return {str(key): str(value) for key, value in data.items()}
