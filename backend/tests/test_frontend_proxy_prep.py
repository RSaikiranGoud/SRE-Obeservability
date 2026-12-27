"""Static checks for frontend proxy preparation and Stage 3 auth nginx."""
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[2]


class FrontendProxyPreparationTests(unittest.TestCase):
    def test_active_nginx_authenticates_and_pins_the_live_frontend_image(self):
        deployment = (ROOT / "k8s" / "deployment.yaml").read_text(encoding="utf-8")
        nginx = (ROOT / "k8s" / "nginx-auth-configmap.yaml").read_text(encoding="utf-8")
        docker_nginx = (ROOT / "nginx.conf").read_text(encoding="utf-8")
        gateway = (ROOT / "k8s" / "auth-gateway.prepared.yaml").read_text(encoding="utf-8")
        self.assertIn("name: sentinel-frontend-nginx-auth", deployment)
        self.assertIn("sha256:212daa6eb0deea047f62a01ec7c9061d849f2fc8b6cd9bf09d5f538532651ff7", deployment)
        self.assertIn("location = /api/v1/clusters", nginx)
        self.assertIn("location = /api/v1/datasources", nginx)
        self.assertIn("location = /api/v1/detectors/shadow", nginx)
        self.assertIn("location = /api/v1/incidents", nginx)
        self.assertIn("location = /api/v1/investigation/models", nginx)
        self.assertIn("location = /api/v1/copilot/models", nginx)
        self.assertIn("location = /api/v1/integrations/jira", nginx)
        self.assertIn("location = /api/v1/telemetry/catalogue", nginx)
        self.assertIn("location = /api/v1/alerts", nginx)
        self.assertIn("location = /api/v1/inventory", nginx)
        self.assertIn("/logs$", nginx)
        self.assertIn("location = /api/sentinel/session", nginx)
        self.assertIn("auth_request /internal/sentinel-auth", nginx)
        self.assertIn("location = /api/telemetry/live", nginx)
        self.assertIn("location ~ ^/api/ { return 404; }", nginx)
        self.assertNotIn("location ^~ /api/ { return 404; }", nginx)
        self.assertIn('SENTINEL_LIVE_PROXY_ENABLED: "true"', gateway)
        self.assertIn('SENTINEL_TELEMETRY_PROXY_ENABLED: "false"', gateway)
        self.assertNotIn("proxy_pass http://sentinel_backend", nginx)
        self.assertNotIn("SENTINEL_API_TOKEN", nginx)
        self.assertIn("location = /api/telemetry/live { return 404; }", docker_nginx)
        self.assertIn("location = /api/v1/investigation/models", docker_nginx)
        self.assertIn("location = /api/v1/telemetry/catalogue", docker_nginx)
        self.assertIn("location = /api/v1/alerts", docker_nginx)
        self.assertIn("location = /api/v1/inventory", docker_nginx)
        self.assertNotIn("SENTINEL_API_TOKEN", docker_nginx)

    def test_prepared_proxy_authenticates_before_injecting_the_server_token(self):
        prepared = (ROOT / "k8s" / "nginx-backend-proxy.prepared.conf").read_text(encoding="utf-8")
        deployment = (ROOT / "k8s" / "deployment.yaml").read_text(encoding="utf-8")
        self.assertIn("PREPARED ONLY", prepared)
        self.assertIn("auth_request /internal/sentinel-auth", prepared)
        self.assertIn("proxy_pass_request_headers off", prepared)
        self.assertIn("GET  /api/v1/incidents", prepared)
        self.assertIn("POST /api/v1/analysis/run", prepared)
        self.assertIn("/api/v1/query", prepared)
        self.assertNotIn("proxy_pass http://sentinel_backend", deployment)

    def test_prepared_policy_is_not_the_active_manifest(self):
        active = (ROOT / "backend" / "deploy" / "networkpolicy.yaml").read_text(encoding="utf-8")
        prepared = (ROOT / "k8s" / "networkpolicy-frontend-backend.prepared.yaml").read_text(encoding="utf-8")
        backend_auth = (ROOT / "k8s" / "networkpolicy-backend-auth.prepared.yaml").read_text(encoding="utf-8")
        self.assertNotIn("sentinel-frontend", active)
        self.assertIn('sentinel.aurowise.com/apply: "false"', prepared)
        self.assertIn("app.kubernetes.io/name: sentinel-frontend", prepared)
        self.assertIn("app.kubernetes.io/name: sentinel-auth-gateway", backend_auth)

    def test_frontend_source_does_not_embed_backend_credentials(self):
        source_root = ROOT / "src"
        pattern = re.compile(r"""SENTINEL_API_TOKEN\s*[:=]\s*['"][^'"]+""")
        for path in source_root.rglob("*"):
            if path.suffix not in {".ts", ".tsx"}:
                continue
            text = path.read_text(encoding="utf-8")
            self.assertIsNone(pattern.search(text), path)
            self.assertNotIn("Bearer local-token", text)
