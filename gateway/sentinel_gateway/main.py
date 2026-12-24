from __future__ import annotations

from typing import Any
from urllib.parse import urlencode
import secrets

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
import httpx

from .config import GatewaySettings
from .oidc import OidcClient, pkce_pair
from .roles import map_groups, required_role, role_allows
from .session import UNTRUSTED_HEADERS, SessionManager

SESSION_COOKIE = "sentinel_session"
LOGIN_COOKIE = "sentinel_login"
CSRF_COOKIE = "sentinel_csrf"

TELEMETRY_QUERIES = {
    "memory": "100 * (1 - sum(node_memory_MemAvailable_bytes{job=\"node-exporter\"}) / sum(node_memory_MemTotal_bytes{job=\"node-exporter\"}))",
    "cpu": "100 * (1 - avg(rate(node_cpu_seconds_total{job=\"node-exporter\",mode=\"idle\"}[5m])))",
    "ready-nodes": "sum(kube_node_status_condition{job=\"kube-state-metrics\",condition=\"Ready\",status=\"true\"})",
    "running-pods": "sum(kube_pod_status_phase{job=\"kube-state-metrics\",phase=\"Running\"})",
    "restarts": "sum(increase(kube_pod_container_status_restarts_total{job=\"kube-state-metrics\"}[1h]))",
    "scrape-health": "100 * sum(up) / count(up)",
}


def create_app(
    settings: GatewaySettings | None = None,
    oidc: OidcClient | None = None,
    http: httpx.Client | None = None,
) -> FastAPI:
    settings = settings or GatewaySettings.from_env()
    http = http or httpx.Client(timeout=10.0, follow_redirects=False, verify=True)
    oidc = oidc or OidcClient(settings, http)
    sessions = SessionManager(
        settings.session_secret or "unconfigured",
        settings.session_idle_seconds,
        settings.session_absolute_seconds,
    )
    app = FastAPI(title="Sentinel auth gateway", docs_url=None, redoc_url=None)
    app.state.settings = settings
    app.state.sessions = sessions

    def cookie_args() -> dict[str, Any]:
        return {
            "httponly": True,
            "secure": settings.cookie_secure,
            "samesite": "lax",
            "path": "/",
        }

    def no_store(response: Response) -> Response:
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    def unauthenticated() -> JSONResponse:
        return no_store(JSONResponse({"detail": "unauthenticated"}, status_code=401))

    def unauthorised() -> JSONResponse:
        return no_store(JSONResponse({"detail": "unauthorised"}, status_code=403))

    def read_session(request: Request):
        return sessions.load(request.cookies.get(SESSION_COOKIE))

    def authorise(request: Request, method: str, path: str):
        needed = required_role(method, path)
        if needed is None:
            return None, no_store(JSONResponse({"detail": "not_found"}, status_code=404))
        session = read_session(request)
        if session is None:
            return None, unauthenticated()
        if not role_allows(session.role, needed):
            return None, unauthorised()
        if method.upper() in {"POST", "PUT", "PATCH", "DELETE"}:
            origin = request.headers.get("origin")
            if origin and origin.rstrip("/") != settings.public_origin:
                return None, unauthorised()
            csrf = request.headers.get("x-csrf-token")
            if not csrf or csrf != session.csrf:
                return None, unauthorised()
        return session, None

    @app.middleware("http")
    async def strip_untrusted_headers(request: Request, call_next):
        # Identity comes from the verified session cookie, never from caller headers.
        headers = [
            (key, value)
            for key, value in request.scope["headers"]
            if key.decode("latin-1").lower() not in UNTRUSTED_HEADERS
        ]
        request.scope["headers"] = headers
        response = await call_next(request)
        if request.url.path.startswith("/api/") or request.url.path.startswith("/oauth2/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.get("/healthz")
    def healthz():
        return {"status": "alive"}

    @app.get("/oauth2/start")
    def login_start():
        if not settings.configured:
            return no_store(JSONResponse({"detail": "auth_not_configured"}, status_code=503))
        verifier, challenge = pkce_pair()
        state = secrets.token_urlsafe(32)
        nonce = secrets.token_urlsafe(32)
        response = RedirectResponse(oidc.authorization_url(state, nonce, challenge), status_code=302)
        response.set_cookie(
            LOGIN_COOKIE,
            sessions.dump_login({"state": state, "nonce": nonce, "verifier": verifier}),
            max_age=600,
            **cookie_args(),
        )
        return no_store(response)

    @app.get("/oauth2/callback")
    def login_callback(request: Request, code: str | None = None, state: str | None = None):
        login = sessions.load_login(request.cookies.get(LOGIN_COOKIE))
        if not settings.configured or not login or not code or not state or state != login["state"]:
            return unauthenticated()
        try:
            tokens = oidc.exchange_code(code, login["verifier"])
            claims = oidc.validate_id_token(tokens["id_token"], login["nonce"])
        except Exception:
            return unauthenticated()
        role = map_groups(oidc.groups_from_claims(claims), settings.role_mapping)
        if role is None:
            response = unauthorised()
            response.delete_cookie(LOGIN_COOKIE, path="/")
            return response
        session = sessions.create(str(claims["sub"]), role)
        response = RedirectResponse("/", status_code=302)
        response.set_cookie(SESSION_COOKIE, sessions.dump(session), **cookie_args())
        response.set_cookie(
            CSRF_COOKIE,
            session.csrf,
            httponly=False,
            secure=settings.cookie_secure,
            samesite="lax",
            path="/",
        )
        response.delete_cookie(LOGIN_COOKIE, path="/")
        return no_store(response)

    @app.api_route("/oauth2/sign_out", methods=["GET", "POST"])
    def logout():
        target = "/"
        if settings.oidc_end_session_url:
            query = urlencode({"post_logout_redirect_uri": settings.public_origin + "/"})
            target = f"{settings.oidc_end_session_url}?{query}"
        elif settings.configured:
            end_session = oidc.metadata().get("end_session_endpoint")
            if end_session:
                query = urlencode({"post_logout_redirect_uri": settings.public_origin + "/"})
                target = f"{end_session}?{query}"
        response = RedirectResponse(target, status_code=302)
        response.delete_cookie(SESSION_COOKIE, path="/")
        response.delete_cookie(CSRF_COOKIE, path="/")
        response.delete_cookie(LOGIN_COOKIE, path="/")
        return no_store(response)

    @app.get("/api/sentinel/session")
    def session_view(request: Request):
        session = read_session(request)
        if session is None:
            return unauthenticated()
        if not role_allows(session.role, "Viewer"):
            return unauthorised()
        refreshed = sessions.dump(session)
        response = JSONResponse(
            {"authenticated": True, "authorised": True, "role": session.role}
        )
        response.set_cookie(SESSION_COOKIE, refreshed, **cookie_args())
        return no_store(response)

    @app.get("/internal/sentinel-auth")
    def internal_auth(request: Request):
        path = request.headers.get("x-original-uri", "")
        method = request.headers.get("x-original-method", "GET")
        session, error = authorise(request, method, path)
        if error:
            return error
        response = Response(status_code=200)
        response.headers["X-Sentinel-Role"] = session.role
        return no_store(response)

    async def guarded(request: Request) -> Response:
        session, error = authorise(request, request.method, request.url.path)
        if error:
            return error
        path = request.url.path
        if path == "/api/telemetry/live":
            if request.method.upper() != "GET":
                return no_store(JSONResponse({"detail": "method_not_allowed"}, status_code=405))
            metric = request.query_params.get("metric", "")
            start = request.query_params.get("start", "")
            end = request.query_params.get("end", "")
            step = request.query_params.get("step", "")
            query = TELEMETRY_QUERIES.get(metric)
            if (
                query is None
                or not start.isdigit()
                or not end.isdigit()
                or step not in {"30", "60", "300", "900"}
                or len(start) != 10
                or len(end) != 10
            ):
                return no_store(JSONResponse({"detail": "invalid_telemetry_query"}, status_code=400))
            if not settings.telemetry_proxy_enabled:
                return no_store(JSONResponse({"detail": "live_api_disabled"}, status_code=503))
            upstream = http.get(
                f"{settings.prometheus_url}/api/v1/query_range",
                params={
                    "query": query,
                    "start": start,
                    "end": end,
                    "step": step,
                    "timeout": "5s",
                    "limit": "1",
                },
            )
            return no_store(Response(upstream.content, status_code=upstream.status_code, media_type="application/json"))
        if not settings.live_proxy_enabled:
            return no_store(JSONResponse({"detail": "live_api_disabled"}, status_code=503))
        if not settings.api_token:
            return no_store(JSONResponse({"detail": "api_auth_not_configured"}, status_code=503))
        backend_path = path
        if path == "/api/sentinel/health":
            backend_path = "/health"
        elif path == "/api/sentinel/ready":
            backend_path = "/ready"
        url = f"{settings.backend_url}{backend_path}"
        if request.url.query:
            url = f"{url}?{request.url.query}"
        headers = {"Accept": "application/json", "Authorization": f"Bearer {settings.api_token}"}
        upstream = http.request(request.method, url, headers=headers)
        return no_store(
            Response(upstream.content, status_code=upstream.status_code, media_type="application/json")
        )

    for route in (
        "/api/sentinel/health",
        "/api/sentinel/ready",
        "/api/v1/metrics/status",
        "/api/v1/anomalies",
        "/api/v1/incidents",
        "/api/v1/analysis/run",
        "/api/telemetry/live",
    ):
        app.add_api_route(route, guarded, methods=["GET", "POST"])

    @app.api_route("/api/v1/incidents/{incident_id}", methods=["GET"])
    async def incident_detail(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/investigation", methods=["GET"])
    async def incident_investigation(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/investigate", methods=["POST"])
    async def incident_investigate(incident_id: str, request: Request):
        return await guarded(request)

    return app


app = create_app()
