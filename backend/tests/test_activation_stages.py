"""Static checks that Stage B-G activation files stay prepared and unapplied."""
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[2]
ACTIVATION = ROOT / "k8s" / "activation"


class ActivationStagePreparationTests(unittest.TestCase):
    def test_active_manifests_keep_later_flags_disabled(self):
        backend = (ROOT / "backend" / "deploy" / "configmap.yaml").read_text(encoding="utf-8")
        gateway = (ROOT / "k8s" / "auth-gateway.prepared.yaml").read_text(encoding="utf-8")
        self.assertIn('SENTINEL_TELEMETRY_QUERY_ENABLED: "true"', backend)
        self.assertIn('SENTINEL_TELEMETRY_QUERY_ENABLED: "true"', gateway)
        self.assertIn('SENTINEL_INVENTORY_QUERY_ENABLED: "true"', backend)
        self.assertIn('SENTINEL_INVENTORY_QUERY_ENABLED: "true"', gateway)
        self.assertIn('SENTINEL_ALERTMANAGER_QUERY_ENABLED: "true"', backend)
        self.assertIn('SENTINEL_ALERTMANAGER_QUERY_ENABLED: "true"', gateway)
        self.assertIn('SENTINEL_LOKI_QUERY_ENABLED: "true"', backend)
        self.assertIn('SENTINEL_LOKI_QUERY_ENABLED: "true"', gateway)
        self.assertIn("SENTINEL_LOKI_URL: http://loki.logging.svc:3100", backend)
        self.assertIn('SENTINEL_LAB_GROK_ENABLED: "false"', backend)
        for flag in (
            'SENTINEL_LIVE_INVESTIGATE_ENABLED: "false"',
            'SENTINEL_TELEMETRY_PROXY_ENABLED: "false"',
        ):
            self.assertIn(flag, gateway)

    def test_prepared_stage_files_are_marked_unapplied(self):
        expected = {
            "stage-b-telemetry.prepared.yaml": "b",
            "stage-c-inventory.prepared.yaml": "c",
            "stage-d-alertmanager.prepared.yaml": "d",
            "stage-e-loki.prepared.yaml": "e",
            "stage-f-investigate.prepared.yaml": "f",
            "stage-g-grok.prepared.yaml": "g",
            "stage-g-grok-secret.prepared.yaml": "g",
            "stage-g-grok-runtime.prepared.yaml": "g",
        }
        for name, stage in expected.items():
            text = (ACTIVATION / name).read_text(encoding="utf-8")
            self.assertIn("PREPARED ONLY", text)
            self.assertIn('sentinel.aurowise.com/apply: "false"', text)
            self.assertIn(f'sentinel.aurowise.com/stage: "{stage}"', text)
            self.assertNotIn("SENTINEL_API_TOKEN", text)
            self.assertNotIn("password", text.lower())

    def test_stage_c_adds_only_namespace_reads(self):
        text = (ACTIVATION / "stage-c-inventory.prepared.yaml").read_text(encoding="utf-8")
        self.assertIn('"namespaces"', text)
        self.assertNotIn("secrets", text)
        self.assertNotIn("configmaps", text)
        self.assertNotIn("create", text)
        self.assertNotIn("update", text)
        self.assertNotIn("patch", text)
        self.assertNotIn("delete", text)

    def test_stage_e_limits_loki_egress_to_the_single_binary(self):
        text = (ACTIVATION / "stage-e-loki.prepared.yaml").read_text(encoding="utf-8")
        self.assertIn("http://loki.logging.svc:3100", text)
        self.assertIn("app.kubernetes.io/component: single-binary", text)
        self.assertIn("port: 3100", text)
        self.assertNotIn("loki-canary", text)
        self.assertNotIn("fluent-bit", text)
        self.assertNotIn("alloy", text)

    def test_stage_f_keeps_grok_disabled_and_stage_g_requires_later_approval(self):
        stage_f = (ACTIVATION / "stage-f-investigate.prepared.yaml").read_text(encoding="utf-8")
        stage_g = (ACTIVATION / "stage-g-grok.prepared.yaml").read_text(encoding="utf-8")
        self.assertIn('SENTINEL_LIVE_INVESTIGATE_ENABLED: "true"', stage_f)
        self.assertIn('SENTINEL_LAB_GROK_ENABLED: "false"', stage_f)
        self.assertIn('SENTINEL_LAB_GROK_ENABLED: "true"', stage_g)
        self.assertIn("billing confirmation", stage_g)
        self.assertNotIn("SENTINEL_GROK_API_KEY", stage_g)
        secret = (ACTIVATION / "stage-g-grok-secret.prepared.yaml").read_text(encoding="utf-8")
        runtime = (ACTIVATION / "stage-g-grok-runtime.prepared.yaml").read_text(encoding="utf-8")
        self.assertIn("name: sentinel-grok-lab", secret)
        self.assertNotIn("stringData:", secret)
        self.assertNotIn("GROK_BUILD_API_KEY:", secret)
        self.assertIn("name: sentinel-grok-lab", runtime)
        self.assertIn("optional: true", runtime)
        self.assertIn("mountPath: /tmp", runtime)
        self.assertNotIn("0.0.0.0/0", runtime)
        self.assertIn('SENTINEL_LAB_GROK_ENABLED: "false"', (ROOT / "backend" / "deploy" / "configmap.yaml").read_text(encoding="utf-8"))
