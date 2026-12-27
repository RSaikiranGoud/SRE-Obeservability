from __future__ import annotations

import base64
import hashlib
import time
from urllib.parse import parse_qs, urlparse

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from joserfc import jwt
from joserfc.jwk import RSAKey


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


class MockIdentityProvider:
    def __init__(self, issuer: str, client_id: str, groups_by_sub: dict[str, list[str]] | None = None):
        self.issuer = issuer.rstrip("/")
        self.client_id = client_id
        self.groups_by_sub = groups_by_sub or {"user-1": ["sentinel-operators"]}
        self.key = RSAKey.generate_key(2048, parameters={"kid": "test-key"})
        self.codes: dict[str, dict[str, str]] = {}
        self.app = FastAPI()
        self._mount()

    def _mount(self) -> None:
        provider = self

        @self.app.get("/.well-known/openid-configuration")
        def discovery():
            return {
                "issuer": provider.issuer,
                "authorization_endpoint": f"{provider.issuer}/authorize",
                "token_endpoint": f"{provider.issuer}/token",
                "jwks_uri": f"{provider.issuer}/jwks",
                "end_session_endpoint": f"{provider.issuer}/logout",
            }

        @self.app.get("/jwks")
        def jwks():
            public = provider.key.as_dict(private=False)
            public["kid"] = "test-key"
            public["use"] = "sig"
            public["alg"] = "RS256"
            return {"keys": [public]}

        @self.app.get("/authorize")
        def authorize(request: Request):
            params = dict(request.query_params)
            if params.get("code_challenge_method") != "S256" or not params.get("code_challenge"):
                return JSONResponse({"error": "invalid_request"}, status_code=400)
            accept = request.headers.get("accept", "")
            if not params.get("login_hint") and "text/html" in accept:
                query = str(request.url.query)
                return HTMLResponse(
                    "<!doctype html><title>Mock OIDC</title>"
                    "<h1>Mock identity provider</h1>"
                    f"<p><a href='/authorize?{query}&login_hint=user-1'>Continue as Operator</a></p>"
                    f"<p><a href='/authorize?{query}&login_hint=none-1'>Continue as unmapped identity</a></p>"
                )
            code = f"code-{params.get('state', 'missing')}"
            hint = params.get("login_hint") or "user-1"
            sub = hint if hint in provider.groups_by_sub else "user-1"
            provider.codes[code] = {
                "challenge": params["code_challenge"],
                "nonce": params.get("nonce", ""),
                "redirect_uri": params.get("redirect_uri", ""),
                "sub": sub,
            }
            query = f"code={code}&state={params.get('state', '')}"
            return RedirectResponse(f"{params['redirect_uri']}?{query}", status_code=302)

        @self.app.post("/token")
        async def token(request: Request):
            form = parse_qs((await request.body()).decode("utf-8"))
            grant_type = form.get("grant_type", [""])[0]
            code = form.get("code", [""])[0]
            redirect_uri = form.get("redirect_uri", [""])[0]
            client_id = form.get("client_id", [""])[0]
            code_verifier = form.get("code_verifier", [""])[0]
            record = provider.codes.get(code)
            if (
                grant_type != "authorization_code"
                or record is None
                or client_id != provider.client_id
                or redirect_uri != record["redirect_uri"]
            ):
                return JSONResponse({"error": "invalid_grant"}, status_code=400)
            challenge = _b64url(hashlib.sha256(code_verifier.encode("ascii")).digest())
            if challenge != record["challenge"]:
                return JSONResponse({"error": "invalid_grant"}, status_code=400)
            now = int(time.time())
            claims = {
                "iss": provider.issuer,
                "aud": provider.client_id,
                "sub": record["sub"],
                "iat": now,
                "exp": now + 300,
                "nonce": record["nonce"],
                "groups": provider.groups_by_sub.get(record["sub"], []),
                "name": record["sub"],
                "preferred_username": record["sub"],
            }
            token = jwt.encode({"alg": "RS256", "kid": "test-key"}, claims, provider.key)
            return {"token_type": "Bearer", "id_token": token, "expires_in": 300}

        @self.app.get("/logout")
        def logout(request: Request):
            target = request.query_params.get("post_logout_redirect_uri", "")
            parsed = urlparse(target)
            if parsed.scheme in {"http", "https"} and parsed.hostname in {"127.0.0.1", "localhost", "testserver"}:
                return RedirectResponse(target, status_code=302)
            return {"status": "logged_out"}

    def expire_token(self, claims_update: dict) -> str:
        now = int(time.time())
        claims = {
            "iss": self.issuer,
            "aud": self.client_id,
            "sub": "user-1",
            "iat": now - 400,
            "exp": now - 10,
            "nonce": "n",
            "groups": ["sentinel-operators"],
        }
        claims.update(claims_update)
        return jwt.encode({"alg": "RS256", "kid": "test-key"}, claims, self.key)
