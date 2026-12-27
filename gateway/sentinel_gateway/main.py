from __future__ import annotations

from typing import Any
from urllib.parse import urlencode
import secrets

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
import httpx

from .config import GatewaySettings
from .oidc import OidcClient, pkce_pair
from .roles import map_groups, required_role, role_allows, safe_login_hint, safe_next_path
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
    http = http or httpx.Client(timeout=10.0, follow_redirects=False, verify=settings.tls_verify())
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

    def login_redirect(error: str) -> RedirectResponse:
        response = RedirectResponse(f"/login?error={error}", status_code=302)
        response.delete_cookie(LOGIN_COOKIE, path="/")
        return no_store(response)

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

    @app.get("/api/sentinel/auth-config")
    def auth_config():
        provider = settings.oidc_provider_name
        if not provider and settings.oidc_issuer:
            provider = settings.oidc_issuer.split("://", 1)[-1].split("/", 1)[0]
        return no_store(
            JSONResponse(
                {
                    "configured": settings.configured,
                    "providerName": provider or "Identity provider",
                    "loginPath": "/oauth2/start",
                }
            )
        )

    @app.get("/oauth2/start")
    def login_start(next: str | None = None, login_hint: str | None = None):
        if not settings.configured:
            return login_redirect("unavailable")
        verifier, challenge = pkce_pair()
        state = secrets.token_urlsafe(32)
        nonce = secrets.token_urlsafe(32)
        try:
            authorize = oidc.authorization_url(
                state,
                nonce,
                challenge,
                safe_login_hint(login_hint),
            )
        except Exception:
            return login_redirect("unavailable")
        response = RedirectResponse(authorize, status_code=302)
        response.set_cookie(
            LOGIN_COOKIE,
            sessions.dump_login(
                {
                    "state": state,
                    "nonce": nonce,
                    "verifier": verifier,
                    "next": safe_next_path(next),
                }
            ),
            max_age=600,
            **cookie_args(),
        )
        return no_store(response)

    @app.get("/oauth2/callback")
    def login_callback(request: Request, code: str | None = None, state: str | None = None):
        login = sessions.load_login(request.cookies.get(LOGIN_COOKIE))
        if not settings.configured or not login or not code or not state or state != login["state"]:
            return login_redirect("failed")
        try:
            tokens = oidc.exchange_code(code, login["verifier"])
            claims = oidc.validate_id_token(tokens["id_token"], login["nonce"])
        except Exception:
            return login_redirect("failed")
        role = map_groups(oidc.groups_from_claims(claims), settings.role_mapping)
        if role is None:
            return login_redirect("unauthorised")
        display_name = str(claims.get("name") or claims.get("preferred_username") or claims["sub"])
        session = sessions.create(str(claims["sub"]), role, display_name)
        response = RedirectResponse(safe_next_path(login.get("next")), status_code=302)
        response.set_cookie(
            SESSION_COOKIE,
            sessions.dump(session),
            max_age=settings.session_absolute_seconds,
            **cookie_args(),
        )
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
        logout_query = {"post_logout_redirect_uri": settings.public_origin + "/"}
        if settings.oidc_client_id:
            logout_query["client_id"] = settings.oidc_client_id
        if settings.oidc_end_session_url:
            target = f"{settings.oidc_end_session_url}?{urlencode(logout_query)}"
        elif settings.configured:
            end_session = oidc.metadata().get("end_session_endpoint")
            if end_session:
                target = f"{end_session}?{urlencode(logout_query)}"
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
            {
                "authenticated": True,
                "authorised": True,
                "role": session.role,
                "subject": session.sub,
                "name": session.name or session.sub,
                "capabilities": {
                    "telemetry_query": settings.telemetry_query_enabled,
                    "alertmanager_query": settings.alertmanager_query_enabled,
                    "inventory_query": settings.inventory_query_enabled,
                    "loki_query": settings.loki_query_enabled,
                    "live_investigate": settings.live_investigate_enabled,
                    "analysis_run": False,
                },
            }
        )
        response.set_cookie(
            SESSION_COOKIE,
            refreshed,
            max_age=settings.session_absolute_seconds,
            **cookie_args(),
        )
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
        if path in {"/api/v1/telemetry/catalogue", "/api/v1/telemetry/query"} and not settings.telemetry_query_enabled:
            return no_store(JSONResponse({"detail": "live_api_disabled"}, status_code=503))
        if path == "/api/v1/alerts" and not settings.alertmanager_query_enabled:
            return no_store(JSONResponse({"detail": "live_api_disabled"}, status_code=503))
        if path == "/api/v1/inventory" and not settings.inventory_query_enabled:
            return no_store(JSONResponse({"detail": "live_api_disabled"}, status_code=503))
        if path.endswith("/logs") and not settings.loki_query_enabled:
            return no_store(JSONResponse({"detail": "live_api_disabled"}, status_code=503))
        if not settings.live_proxy_enabled:
            return no_store(JSONResponse({"detail": "live_api_disabled"}, status_code=503))
        method = request.method.upper()
        investigate_post = method == "POST" and path.endswith("/investigate")
        datasource_test = method == "POST" and path.startswith("/api/v1/datasources/") and path.endswith("/test")
        copilot_post = method == "POST" and path.startswith("/api/v1/copilot/")
        jira_post = method == "POST" and (path.startswith("/api/v1/integrations/jira") or "/jira/" in path)
        if method != "GET" and not ((investigate_post and settings.live_investigate_enabled) or datasource_test or copilot_post or jira_post):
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
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {settings.api_token}",
            "X-Sentinel-User": session.sub,
            "X-Sentinel-Role": session.role,
        }
        body = await request.body() if investigate_post or datasource_test or copilot_post or jira_post else None
        if body:
            headers["Content-Type"] = request.headers.get("content-type") or "application/json"
        timeout = 120.0 if investigate_post or copilot_post else 10.0
        upstream = http.request(method, url, headers=headers, content=body, timeout=timeout)
        return no_store(
            Response(upstream.content, status_code=upstream.status_code, media_type="application/json")
        )

    for route in (
        "/api/sentinel/health",
        "/api/sentinel/ready",
        "/api/v1/metrics/status",
        "/api/v1/anomalies",
        "/api/v1/incidents",
        "/api/v1/investigation/models",
        "/api/v1/datasources",
        "/api/v1/intelligence",
        "/api/v1/intelligence/fixtures",
        "/api/v1/detectors/shadow",
        "/api/v1/telemetry/catalogue",
        "/api/v1/telemetry/query",
        "/api/v1/alerts",
        "/api/v1/inventory",
        "/api/v1/clusters",
        "/api/v1/analysis/run",
        "/api/telemetry/live",
        "/api/v1/copilot/models",
        "/api/v1/copilot/conversations",
        "/api/v1/integrations/jira",
        "/api/v1/integrations/jira/test",
        "/api/v1/integrations/jira/projects",
        "/api/v1/integrations/jira/issue-types",
    ):
        app.add_api_route(route, guarded, methods=["GET", "POST"])

    @app.api_route("/api/v1/incidents/{incident_id}", methods=["GET"])
    async def incident_detail(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/investigation", methods=["GET"])
    async def incident_investigation(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/logs", methods=["GET"])
    async def incident_logs(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/investigate", methods=["POST"])
    async def incident_investigate(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/datasources/{source_id}/test", methods=["POST"])
    async def datasource_test(source_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/copilot/conversations/{conversation_id}", methods=["GET"])
    async def copilot_conversation(conversation_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/copilot/conversations/{conversation_id}/messages", methods=["POST"])
    async def copilot_messages(conversation_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/copilot/conversations/{conversation_id}/archive", methods=["POST"])
    async def copilot_archive(conversation_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/copilot/conversations/{conversation_id}/delete", methods=["POST"])
    async def copilot_delete(conversation_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/jira", methods=["GET"])
    async def incident_jira(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/jira/preview", methods=["POST"])
    async def incident_jira_preview(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/jira/create", methods=["POST"])
    async def incident_jira_create(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/jira/link", methods=["POST"])
    async def incident_jira_link(incident_id: str, request: Request):
        return await guarded(request)

    @app.api_route("/api/v1/incidents/{incident_id}/jira/refresh", methods=["POST"])
    async def incident_jira_refresh(incident_id: str, request: Request):
        return await guarded(request)

    return app


app = create_app()
