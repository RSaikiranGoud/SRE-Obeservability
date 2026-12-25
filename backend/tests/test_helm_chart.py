import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / "charts" / "sentinel"


class HelmChartTests(unittest.TestCase):
    def test_chart_contains_portable_install_surface(self):
        required = [
            "Chart.yaml",
            "values.yaml",
            "templates/backend.yaml",
            "templates/frontend.yaml",
            "templates/gateway.yaml",
            "templates/ingress.yaml",
            "templates/networkpolicy.yaml",
            "templates/rbac.yaml",
            "templates/serviceaccount.yaml",
            "templates/migration-job.yaml",
            "templates/frontend.yaml",
        ]
        for relative in required:
            self.assertTrue((ROOT / relative).is_file(), relative)
        values = (ROOT / "values.yaml").read_text(encoding="utf-8")
        self.assertIn("external: true", values)
        self.assertIn("detectorShadowEnabled: true", values)
        self.assertIn("incidentPersistenceEnabled: false", values)
        self.assertNotIn("aurowise.com", values)
        self.assertNotIn("harbor.k8s", values)
        self.assertIn("replicas: 1", values)
        self.assertIn("liveProxyEnabled: false", values)
        rbac = (ROOT / "templates" / "rbac.yaml").read_text(encoding="utf-8")
        self.assertIn('verbs: ["get", "list"]', rbac)
        self.assertNotIn('"create"', rbac)
        self.assertNotIn('"delete"', rbac)
        self.assertNotIn('"patch"', rbac)
        self.assertNotIn('"update"', rbac)
        frontend = (ROOT / "templates" / "frontend.yaml").read_text(encoding="utf-8")
        self.assertNotIn("aurowise.com", frontend)
        self.assertNotIn("sentinel-ai-sre", frontend)
        self.assertIn("containerPort", frontend)

    def test_chart_does_not_claim_high_availability(self):
        readme = (ROOT.parents[1] / "docs" / "SENTINEL_HELM_INSTALL.md").read_text(encoding="utf-8")
        self.assertIn("does not claim high availability", readme.lower())
