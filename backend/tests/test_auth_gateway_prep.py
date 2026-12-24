"""Static checks for Phase 2B prepared auth manifests. These do not apply them."""
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[2]


class AuthGatewayPreparationTests(unittest.TestCase):
    def test_active_manifests_keep_live_api_disabled(self):
        deployment = (ROOT / "k8s" / "deployment.yaml").read_text(encoding="utf-8")
        self.assertIn("live_api_disabled", deployment)
        self.assertNotIn("sentinel-auth-gateway", deployment)
        self.assertNotIn("proxy_pass http://sentinel_backend", deployment)

    def test_prepared_auth_files_are_marked_unapplied(self):
        for name in (
            "auth-gateway.prepared.yaml",
            "networkpolicy-auth.prepared.yaml",
            "traefik-https-redirect.prepared.yaml",
            "networkpolicy-backend-auth.prepared.yaml",
        ):
            text = (ROOT / "k8s" / name).read_text(encoding="utf-8")
            self.assertIn('sentinel.aurowise.com/apply: "false"', text)
            self.assertIn("PREPARED ONLY", text)
        nginx = (ROOT / "k8s" / "nginx-auth.prepared.conf").read_text(encoding="utf-8")
        self.assertIn("PREPARED ONLY", nginx)
        self.assertIn("auth_request /internal/sentinel-auth", nginx)
        self.assertIn("location = /api/telemetry/live", nginx)
        self.assertIn("proxy_set_header Authorization \"\"", nginx)
        self.assertNotIn("SENTINEL_API_TOKEN", nginx)

    def test_prepared_gateway_keeps_live_proxy_disabled_and_secrets_empty(self):
        text = (ROOT / "k8s" / "auth-gateway.prepared.yaml").read_text(encoding="utf-8")
        self.assertIn('SENTINEL_LIVE_PROXY_ENABLED: "false"', text)
        self.assertIn('SENTINEL_TELEMETRY_PROXY_ENABLED: "false"', text)
        self.assertIn("sentinel-auth-gateway-secrets", text)
        self.assertIn('SENTINEL_API_TOKEN: ""', text)
        self.assertNotIn("kind: Ingress", text)
