"""Static safety checks; these do not replace Kubernetes API/CNI validation."""
from pathlib import Path
import re
import unittest


class DeploymentSafetyTests(unittest.TestCase):
    def test_rbac_only_read_verbs_and_no_control_subresources(self):
        root = Path(__file__).resolve().parents[1] / "deploy"
        for path in (root / "rbac.yaml", root / "optional-logs-rbac.yaml"):
            text = path.read_text()
            for verbs in re.findall(r"verbs:\s*\[([^]]*)\]", text):
                values = set(re.findall(r'"([^"]+)"', verbs))
                self.assertTrue(values <= {"get", "list", "watch"}, path.name)
            for forbidden in ("pods/exec", "pods/attach", "deployments/scale", '"secrets"', '"*"'):
                self.assertNotIn(forbidden, text)

    def test_no_public_service_and_single_scheduler(self):
        text = (Path(__file__).resolve().parents[1] / "deploy" / "deployment.yaml").read_text()
        self.assertIn("replicas: 1", text)
        self.assertIn("type: Recreate", text)
        self.assertIn("type: ClusterIP", text)
        self.assertIn("readOnlyRootFilesystem: true", text)
        self.assertIn("name: sentinel-grok-lab", text)
        self.assertIn("optional: true", text)
        self.assertIn("mountPath: /tmp", text)
        self.assertIn("sizeLimit: 64Mi", text)
        self.assertNotIn("GROK_BUILD_API_KEY:", text)
        self.assertNotIn("LoadBalancer", text)
        self.assertNotIn("NodePort", text)

    def test_no_secret_values_in_manifest(self):
        root = Path(__file__).resolve().parents[1] / "deploy"
        self.assertFalse(any("kind: Secret\n" in p.read_text() for p in root.glob("*.yaml")))
