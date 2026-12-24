from __future__ import annotations

import base64
import hashlib
import secrets
from typing import Any
from urllib.parse import urlencode

import httpx
from joserfc import jwt
from joserfc.jwk import KeySet
from joserfc.jwt import JWTClaimsRegistry

from .config import GatewaySettings


def pkce_pair() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(64)
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


class OidcClient:
    def __init__(self, settings: GatewaySettings, http: httpx.Client | None = None):
        self.settings = settings
        self.http = http or httpx.Client(timeout=10.0, follow_redirects=False, verify=settings.tls_verify())
        self._metadata: dict[str, Any] | None = None
        self._jwks: dict[str, Any] | None = None

    def metadata(self) -> dict[str, Any]:
        if self._metadata is None:
            response = self.http.get(
                f"{self.settings.oidc_issuer}/.well-known/openid-configuration"
            )
            response.raise_for_status()
            payload = response.json()
            if payload.get("issuer") != self.settings.oidc_issuer:
                raise ValueError("OIDC discovery issuer mismatch")
            self._metadata = payload
        return self._metadata

    def jwks(self) -> dict[str, Any]:
        if self._jwks is None:
            response = self.http.get(self.metadata()["jwks_uri"])
            response.raise_for_status()
            self._jwks = response.json()
        return self._jwks

    def authorization_url(
        self,
        state: str,
        nonce: str,
        challenge: str,
        login_hint: str | None = None,
    ) -> str:
        params = {
            "response_type": "code",
            "client_id": self.settings.oidc_client_id,
            "redirect_uri": self.settings.oidc_redirect_url,
            "scope": self.settings.oidc_scopes,
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
        if login_hint:
            params["login_hint"] = login_hint
        query = urlencode(params)
        return f"{self.metadata()['authorization_endpoint']}?{query}"

    def exchange_code(self, code: str, verifier: str) -> dict[str, Any]:
        data = {
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": self.settings.oidc_redirect_url,
            "client_id": self.settings.oidc_client_id,
            "code_verifier": verifier,
        }
        auth = None
        if self.settings.oidc_client_secret:
            auth = (self.settings.oidc_client_id, self.settings.oidc_client_secret)
        response = self.http.post(self.metadata()["token_endpoint"], data=data, auth=auth)
        response.raise_for_status()
        return response.json()

    def validate_id_token(self, token: str, nonce: str) -> dict[str, Any]:
        key_set = KeySet.import_key_set(self.jwks())
        decoded = jwt.decode(token, key_set, algorithms=["RS256"])
        claims = dict(decoded.claims)
        registry = JWTClaimsRegistry(
            iss={"essential": True, "value": self.settings.oidc_issuer},
            aud={"essential": True, "value": self.settings.oidc_client_id},
            exp={"essential": True},
            iat={"essential": True},
            nonce={"essential": True, "value": nonce},
        )
        registry.validate(claims)
        return claims

    def groups_from_claims(self, claims: dict[str, Any]) -> list[str]:
        raw = claims.get(self.settings.oidc_groups_claim, [])
        if isinstance(raw, str):
            return [raw]
        if isinstance(raw, list):
            return [str(item) for item in raw]
        return []
