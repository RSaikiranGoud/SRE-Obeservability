"""Static checks for Phase 1 proxy preparation. These do not apply manifests."""
from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[2]


class FrontendProxyPreparationTests(unittest.TestCase):
    def test_active_nginx_preserves_prometheus_and_disables_backend_proxy(self):
        deployment = (ROOT / "k8s" / "deployment.yaml").read_text(encoding="utf-8")
        docker_nginx = (ROOT / "nginx.conf").read_text(encoding="utf-8")
        for text in (deployment, docker_nginx):
            self.assertIn("location = /api/v1/incidents", text)
            self.assertIn("location = /api/sentinel/session", text)
            self.assertIn("live_api_disabled", text)
            self.assertIn("location ^~ /api/ { return 404; }", text)
            self.assertNotIn("proxy_pass http://sentinel_backend", text)
            self.assertNotIn("SENTINEL_API_TOKEN", text)
        self.assertIn("location = /api/telemetry/live", deployment)
        self.assertIn("step=(30|60|300|900)", deployment)
        self.assertIn("location = /api/telemetry/live { return 404; }", docker_nginx)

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
        self.assertIn("name: sentinel-frontend-nginx-live-v1", deployment)

    def test_prepared_policy_is_not_the_active_manifest(self):
        active = (ROOT / "backend" / "deploy" / "networkpolicy.yaml").read_text(encoding="utf-8")
        prepared = (ROOT / "k8s" / "networkpolicy-frontend-backend.prepared.yaml").read_text(encoding="utf-8")
        self.assertNotIn("sentinel-frontend", active)
        self.assertIn('sentinel.aurowise.com/apply: "false"', prepared)
        self.assertIn("app.kubernetes.io/name: sentinel-frontend", prepared)

    def test_frontend_source_does_not_embed_backend_credentials(self):
        source_root = ROOT / "src"
        pattern = re.compile(r"""SENTINEL_API_TOKEN\s*[:=]\s*['"][^'"]+""")
        for path in source_root.rglob("*"):
            if path.suffix not in {".ts", ".tsx"}:
                continue
            text = path.read_text(encoding="utf-8")
            self.assertIsNone(pattern.search(text), path)
            self.assertNotIn("Bearer local-token", text)
