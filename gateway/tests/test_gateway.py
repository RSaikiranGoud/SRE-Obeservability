from __future__ import annotations

from pathlib import Path
import ssl
import sys
import tempfile
import threading
import time
import unittest
from urllib.parse import parse_qs, urlparse

import httpx
from fastapi.testclient import TestClient
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from mock_idp import MockIdentityProvider
from sentinel_gateway.config import GatewaySettings
from sentinel_gateway.main import CSRF_COOKIE, SESSION_COOKIE, create_app
from sentinel_gateway.oidc import OidcClient
from sentinel_gateway.roles import map_groups, required_role, role_allows
from sentinel_gateway.session import SessionManager


def start_idp(idp: MockIdentityProvider, port: int) -> uvicorn.Server:
    config = uvicorn.Config(idp.app, host="127.0.0.1", port=port, log_level="error")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    for _ in range(50):
        try:
            httpx.get(f"http://127.0.0.1:{port}/.well-known/openid-configuration", timeout=0.2)
            return server
        except httpx.HTTPError:
            time.sleep(0.05)
    raise RuntimeError("mock identity provider did not start")


class GatewayAuthTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.port = 8765
        cls.issuer = f"http://127.0.0.1:{cls.port}"
        cls.idp = MockIdentityProvider(
            cls.issuer,
            "sentinel-console",
            {
                "user-1": ["sentinel-operators"],
                "viewer-1": ["sentinel-viewers"],
                "admin-1": ["sentinel-administrators"],
                "none-1": ["unrelated"],
            },
        )
        cls.server = start_idp(cls.idp, cls.port)
        cls.settings = GatewaySettings(
            oidc_issuer=cls.issuer,
            oidc_client_id="sentinel-console",
            oidc_redirect_url="http://testserver/oauth2/callback",
            role_mapping={
                "sentinel-viewers": "Viewer",
                "sentinel-operators": "Operator",
                "sentinel-administrators": "Administrator",
            },
            session_secret="test-session-secret-value",
            public_origin="http://testserver",
            cookie_secure=False,
            live_proxy_enabled=False,
            telemetry_proxy_enabled=False,
        )
        cls.http = httpx.Client(timeout=5.0, follow_redirects=False, verify=True)
        cls.oidc = OidcClient(cls.settings, cls.http)
        cls.app = create_app(cls.settings, cls.oidc, cls.http)

    @classmethod
    def tearDownClass(cls):
        cls.server.should_exit = True
        cls.http.close()

    def setUp(self):
        self.client = TestClient(self.app, follow_redirects=False)

    def login(self, sub: str = "user-1") -> TestClient:
        start = self.client.get("/oauth2/start")
        self.assertEqual(start.status_code, 302)
        authorize = start.headers["location"]
        if "login_hint=" not in authorize:
            authorize = f"{authorize}&login_hint={sub}"
        idp_response = self.http.get(authorize)
        self.assertEqual(idp_response.status_code, 302)
        callback = idp_response.headers["location"].replace("http://testserver", "")
        finished = self.client.get(callback)
        return finished

    def test_role_mapping_denies_unknown_groups_and_ranks_roles(self):
        mapping = {
            "sentinel-viewers": "Viewer",
            "sentinel-operators": "Operator",
            "sentinel-administrators": "Administrator",
        }
        self.assertIsNone(map_groups(["other"], mapping))
        self.assertEqual(map_groups(["sentinel-viewers", "sentinel-operators"], mapping), "Operator")
        from sentinel_gateway.roles import safe_next_path

        self.assertEqual(safe_next_path("/incidents/abc"), "/incidents/abc")
        self.assertEqual(safe_next_path("https://evil.example"), "/overview")
        self.assertEqual(safe_next_path("//evil.example"), "/overview")
        from sentinel_gateway.roles import safe_login_hint

        self.assertEqual(safe_login_hint("alex.morgan@aurowise.com"), "alex.morgan@aurowise.com")
        self.assertIsNone(safe_login_hint("https://evil.example"))
        self.assertIsNone(safe_login_hint("not-an-email"))
        self.assertEqual(required_role("GET", "/api/v1/incidents"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/investigation/models"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/datasources"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/clusters"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/intelligence"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/intelligence/fixtures"), "Viewer")
        self.assertEqual(required_role("POST", "/api/v1/datasources/sqlserver/test"), "Administrator")
        self.assertEqual(required_role("GET", "/api/v1/detectors/shadow"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/telemetry/catalogue"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/telemetry/query"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/alerts"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/inventory"), "Viewer")
        self.assertEqual(required_role("GET", "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/logs"), "Viewer")
        self.assertEqual(required_role("POST", "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/investigate"), "Operator")
        self.assertEqual(required_role("POST", "/api/v1/analysis/run"), "Administrator")
        self.assertEqual(required_role("GET", "/api/v1/copilot/models"), "Viewer")
        self.assertEqual(required_role("POST", "/api/v1/copilot/conversations"), "Viewer")
        self.assertEqual(required_role("POST", "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/jira/create"), "Operator")
        self.assertEqual(required_role("POST", "/api/v1/integrations/jira/test"), "Administrator")
        self.assertEqual(required_role("GET", "/api/v1/integrations/jira/projects"), "Administrator")
        self.assertTrue(role_allows("Administrator", "Viewer"))
        self.assertFalse(role_allows("Viewer", "Operator"))

    def test_unauthenticated_session_and_direct_api_access_are_denied(self):
        session = self.client.get("/api/sentinel/session")
        self.assertEqual(session.status_code, 401)
        self.assertEqual(session.json()["detail"], "unauthenticated")
        config = self.client.get("/api/sentinel/auth-config")
        self.assertEqual(config.status_code, 200)
        self.assertEqual(config.json()["configured"], True)
        self.assertEqual(config.json()["loginPath"], "/oauth2/start")
        self.assertNotIn("secret", config.text.lower())
        self.assertEqual(session.headers["cache-control"], "no-store")
        incidents = self.client.get("/api/v1/incidents")
        self.assertEqual(incidents.status_code, 401)
        telemetry = self.client.get(
            "/api/telemetry/live?metric=memory&start=1700000000&end=1700003600&step=30"
        )
        self.assertEqual(telemetry.status_code, 401)

    def test_spoofed_identity_headers_do_not_authenticate(self):
        response = self.client.get(
            "/api/v1/incidents",
            headers={
                "Authorization": "Bearer browser-token",
                "X-Forwarded-User": "admin-1",
                "X-Auth-Request-User": "admin-1",
                "Remote-User": "admin-1",
                "X-Sentinel-Role": "Administrator",
            },
        )
        self.assertEqual(response.status_code, 401)
        session = self.client.get(
            "/api/sentinel/session",
            headers={"X-Forwarded-User": "admin-1", "Authorization": "Bearer stolen"},
        )
        self.assertEqual(session.status_code, 401)

    def test_login_sets_session_and_returns_verified_role(self):
        hinted = self.client.get("/oauth2/start?next=/incidents&login_hint=alex.morgan@aurowise.com")
        self.assertEqual(hinted.status_code, 302)
        self.assertIn("login_hint=alex.morgan%40aurowise.com", hinted.headers["location"])
        start = self.client.get("/oauth2/start?next=/incidents")
        self.assertEqual(start.status_code, 302)
        idp_response = self.http.get(start.headers["location"] + "&login_hint=user-1")
        finished = self.client.get(idp_response.headers["location"].replace("http://testserver", ""))
        self.assertEqual(finished.status_code, 302)
        self.assertEqual(finished.headers["location"], "/incidents")
        self.client.cookies.clear()
        finished = self.login("user-1")
        self.assertEqual(finished.status_code, 302)
        self.assertIn(SESSION_COOKIE, finished.cookies)
        session = self.client.get("/api/sentinel/session")
        self.assertEqual(session.status_code, 200)
        self.assertEqual(
            session.json(),
            {
                "authenticated": True,
                "authorised": True,
                "role": "Operator",
                "subject": "user-1",
                "name": "user-1",
                "capabilities": {
                    "telemetry_query": False,
                    "alertmanager_query": False,
                    "inventory_query": False,
                    "loki_query": False,
                    "live_investigate": False,
                    "analysis_run": False,
                },
            },
        )
        self.assertNotIn("token", session.text.lower())
        live = self.client.get("/api/v1/incidents")
        self.assertEqual(live.status_code, 503)
        self.assertEqual(live.json()["detail"], "live_api_disabled")
        telemetry = self.client.get(
            "/api/telemetry/live?metric=memory&start=1700000000&end=1700003600&step=30"
        )
        self.assertEqual(telemetry.status_code, 503)
        rejected = self.client.get("/api/telemetry/live?query=up")
        self.assertEqual(rejected.status_code, 400)

    def test_user_without_mapped_role_is_denied(self):
        finished = self.login("none-1")
        self.assertEqual(finished.status_code, 302)
        self.assertEqual(finished.headers["location"], "/login?error=unauthorised")
        self.assertEqual(self.client.get("/api/sentinel/session").status_code, 401)

    def test_viewer_cannot_investigate_or_run_analysis(self):
        self.login("viewer-1")
        csrf = self.client.cookies.get(CSRF_COOKIE)
        denied = self.client.post(
            "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/investigate",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(denied.status_code, 403)
        analysis = self.client.post(
            "/api/v1/analysis/run",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(analysis.status_code, 403)
        allowed = self.client.get("/api/v1/anomalies")
        self.assertEqual(allowed.status_code, 503)

    def test_operator_cannot_run_analysis_and_csrf_is_required(self):
        self.login("user-1")
        csrf = self.client.cookies.get(CSRF_COOKIE)
        missing = self.client.post(
            "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/investigate"
        )
        self.assertEqual(missing.status_code, 403)
        allowed = self.client.post(
            "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/investigate",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(allowed.status_code, 503)
        analysis = self.client.post(
            "/api/v1/analysis/run",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(analysis.status_code, 403)

    def test_administrator_can_reach_analysis_gate(self):
        self.login("admin-1")
        csrf = self.client.cookies.get(CSRF_COOKIE)
        analysis = self.client.post(
            "/api/v1/analysis/run",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(analysis.status_code, 503)

    def test_live_read_proxy_still_blocks_writes_and_telemetry(self):
        settings = GatewaySettings(
            oidc_issuer=self.issuer,
            oidc_client_id="sentinel-console",
            oidc_redirect_url="http://testserver/oauth2/callback",
            role_mapping={
                "sentinel-viewers": "Viewer",
                "sentinel-operators": "Operator",
                "sentinel-administrators": "Administrator",
            },
            session_secret="test-session-secret-value",
            public_origin="http://testserver",
            cookie_secure=False,
            live_proxy_enabled=True,
            telemetry_proxy_enabled=False,
            api_token="server-token",
        )
        client = TestClient(create_app(settings, self.oidc, self.http), follow_redirects=False)
        start = client.get("/oauth2/start?next=/overview")
        idp_response = self.http.get(start.headers["location"] + "&login_hint=admin-1")
        finished = client.get(idp_response.headers["location"].replace("http://testserver", ""))
        self.assertEqual(finished.status_code, 302)
        csrf = client.cookies.get(CSRF_COOKIE)
        investigate = client.post(
            "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/investigate",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(investigate.status_code, 503)
        self.assertEqual(investigate.json()["detail"], "live_api_disabled")
        analysis = client.post(
            "/api/v1/analysis/run",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(analysis.status_code, 503)
        telemetry = client.get(
            "/api/telemetry/live?metric=memory&start=1700000000&end=1700003600&step=30"
        )
        self.assertEqual(telemetry.status_code, 503)
        self.assertEqual(telemetry.json()["detail"], "live_api_disabled")
        catalogue = client.get("/api/v1/telemetry/catalogue")
        self.assertEqual(catalogue.status_code, 503)
        self.assertEqual(catalogue.json()["detail"], "live_api_disabled")
        alerts = client.get("/api/v1/alerts")
        self.assertEqual(alerts.status_code, 503)
        self.assertEqual(alerts.json()["detail"], "live_api_disabled")
        inventory = client.get("/api/v1/inventory")
        self.assertEqual(inventory.status_code, 503)
        self.assertEqual(inventory.json()["detail"], "live_api_disabled")
        logs = client.get("/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/logs")
        self.assertEqual(logs.status_code, 503)
        self.assertEqual(logs.json()["detail"], "live_api_disabled")

    def test_investigate_flag_defaults_off_and_analysis_stays_blocked(self):
        settings = GatewaySettings(
            oidc_issuer=self.issuer,
            oidc_client_id="sentinel-console",
            oidc_redirect_url="http://testserver/oauth2/callback",
            role_mapping={
                "sentinel-viewers": "Viewer",
                "sentinel-operators": "Operator",
                "sentinel-administrators": "Administrator",
            },
            session_secret="test-session-secret-value",
            public_origin="http://testserver",
            cookie_secure=False,
            live_proxy_enabled=True,
            live_investigate_enabled=False,
            api_token="server-token",
        )
        self.assertFalse(settings.live_investigate_enabled)
        client = TestClient(create_app(settings, self.oidc, self.http), follow_redirects=False)
        start = client.get("/oauth2/start?next=/overview")
        idp_response = self.http.get(start.headers["location"] + "&login_hint=user-1")
        finished = client.get(idp_response.headers["location"].replace("http://testserver", ""))
        self.assertEqual(finished.status_code, 302)
        csrf = client.cookies.get(CSRF_COOKIE)
        investigate = client.post(
            "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/investigate",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(investigate.status_code, 503)
        analysis = client.post(
            "/api/v1/analysis/run",
            headers={"X-CSRF-Token": csrf, "Origin": "http://testserver"},
        )
        self.assertEqual(analysis.status_code, 403)

    def test_expired_session_is_rejected(self):
        manager = SessionManager("test-session-secret-value", idle_seconds=1, absolute_seconds=1)
        session = manager.create("user-1", "Operator")
        session.last_seen = int(time.time()) - 5
        session.expires_at = int(time.time()) - 1
        self.client.cookies.set(SESSION_COOKIE, manager.dump(session))
        response = self.client.get("/api/sentinel/session")
        self.assertEqual(response.status_code, 401)

    def test_logout_clears_the_session(self):
        self.login("user-1")
        self.assertEqual(self.client.get("/api/sentinel/session").status_code, 200)
        logout = self.client.get("/oauth2/sign_out")
        self.assertEqual(logout.status_code, 302)
        self.assertIn("client_id=sentinel-console", logout.headers["location"])
        self.assertIn("post_logout_redirect_uri=", logout.headers["location"])
        self.client.cookies.clear()
        self.assertEqual(self.client.get("/api/sentinel/session").status_code, 401)

    def test_invalid_state_and_nonce_are_rejected(self):
        start = self.client.get("/oauth2/start")
        authorize = start.headers["location"] + "&login_hint=user-1"
        idp_response = self.http.get(authorize)
        parsed = urlparse(idp_response.headers["location"])
        query = parse_qs(parsed.query)
        bad = self.client.get(f"/oauth2/callback?code={query['code'][0]}&state=wrong")
        self.assertEqual(bad.status_code, 302)
        self.assertEqual(bad.headers["location"], "/login?error=failed")
        expired = self.idp.expire_token({"nonce": "n"})
        with self.assertRaises(Exception):
            self.oidc.validate_id_token(expired, "n")
        good_nonce_mismatch = self.idp.expire_token(
            {"exp": int(time.time()) + 300, "iat": int(time.time()), "nonce": "expected"}
        )
        with self.assertRaises(Exception):
            self.oidc.validate_id_token(good_nonce_mismatch, "other")

    def test_internal_auth_requires_a_session_for_original_request(self):
        denied = self.client.get(
            "/internal/sentinel-auth",
            headers={"X-Original-URI": "/api/v1/incidents", "X-Original-Method": "GET"},
        )
        self.assertEqual(denied.status_code, 401)
        self.login("viewer-1")
        allowed = self.client.get(
            "/internal/sentinel-auth",
            headers={"X-Original-URI": "/api/telemetry/live", "X-Original-Method": "GET"},
        )
        self.assertEqual(allowed.status_code, 200)
        blocked = self.client.get(
            "/internal/sentinel-auth",
            headers={
                "X-Original-URI": "/api/v1/analysis/run",
                "X-Original-Method": "POST",
                "X-CSRF-Token": self.client.cookies.get(CSRF_COOKIE),
            },
        )
        self.assertEqual(blocked.status_code, 403)


class GatewayTlsTests(unittest.TestCase):
    def test_tls_verify_loads_ca_file(self):
        trust = (Path(__file__).resolve().parents[2] / "identity" / "keycloak-trust.yaml").read_text(encoding="utf-8")
        start = trust.index("-----BEGIN CERTIFICATE-----", trust.index("ad-ca.crt"))
        end = trust.index("-----END CERTIFICATE-----", start) + len("-----END CERTIFICATE-----")
        pem = "\n".join(line.strip() for line in trust[start:end].splitlines()) + "\n"
        with tempfile.NamedTemporaryFile("w", suffix=".crt", delete=False) as handle:
            handle.write(pem)
            ca_path = handle.name
        try:
            settings = GatewaySettings(tls_ca_file=ca_path)
            verify = settings.tls_verify()
            self.assertIsInstance(verify, ssl.SSLContext)
        finally:
            Path(ca_path).unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
