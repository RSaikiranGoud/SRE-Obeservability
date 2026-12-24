"""Static checks for Stage 3 auth manifests. These do not apply them."""
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[2]


class AuthGatewayPreparationTests(unittest.TestCase):
    def test_active_manifests_keep_live_api_disabled(self):
        deployment = (ROOT / "k8s" / "deployment.yaml").read_text(encoding="utf-8")
        gateway = (ROOT / "k8s" / "auth-gateway.prepared.yaml").read_text(encoding="utf-8")
        nginx = (ROOT / "k8s" / "nginx-auth-configmap.yaml").read_text(encoding="utf-8")
        self.assertIn("sentinel-frontend-nginx-auth", deployment)
        self.assertIn("live_api_disabled", deployment)
        self.assertIn('SENTINEL_LIVE_PROXY_ENABLED: "false"', gateway)
        self.assertIn('SENTINEL_TELEMETRY_PROXY_ENABLED: "false"', gateway)
        self.assertIn("auth_request /internal/sentinel-auth", nginx)
        self.assertIn("location ~ ^/api/ { return 404; }", nginx)
        self.assertNotIn("proxy_pass http://sentinel_backend", deployment)
        self.assertNotIn("proxy_pass http://sentinel_backend", nginx)

    def test_stage3_auth_files_are_apply_ready(self):
        for name in (
            "auth-gateway.prepared.yaml",
            "networkpolicy-auth.prepared.yaml",
            "traefik-https-redirect.prepared.yaml",
            "networkpolicy-backend-auth.prepared.yaml",
            "nginx-auth-configmap.yaml",
            "sentinel-lab-ca.yaml",
        ):
            text = (ROOT / "k8s" / name).read_text(encoding="utf-8")
            self.assertNotIn('sentinel.aurowise.com/apply: "false"', text)
            self.assertNotIn("PREPARED ONLY", text)
        nginx = (ROOT / "k8s" / "nginx-auth.prepared.conf").read_text(encoding="utf-8")
        self.assertIn("auth_request /internal/sentinel-auth", nginx)
        self.assertIn("location = /api/telemetry/live", nginx)
        self.assertIn("proxy_set_header Authorization \"\"", nginx)
        self.assertNotIn("SENTINEL_API_TOKEN", nginx)

    def test_gateway_keeps_live_proxy_disabled_and_secrets_out_of_git(self):
        text = (ROOT / "k8s" / "auth-gateway.prepared.yaml").read_text(encoding="utf-8")
        self.assertIn('SENTINEL_LIVE_PROXY_ENABLED: "false"', text)
        self.assertIn('SENTINEL_TELEMETRY_PROXY_ENABLED: "false"', text)
        self.assertIn("sentinel-auth-gateway-secrets", text)
        self.assertIn("sha256:5b2e626787ae8dc2df8cdf5bb6671bf8b96daaade0da0c07baee91bb44f322ed", text)
        self.assertNotIn("SENTINEL_OIDC_CLIENT_SECRET", text)
        self.assertNotIn("SENTINEL_SESSION_SECRET", text)
        self.assertNotIn("SENTINEL_API_TOKEN", text)
        self.assertNotIn("kind: Ingress", text)
