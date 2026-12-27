import unittest
from pathlib import Path

from sentinel.evaluation_faultlab import MEASURES, SCENARIOS, catalogue


ROOT = Path(__file__).resolve().parents[2]


class FaultLabEvaluationPreparationTests(unittest.TestCase):
    def test_catalogue_covers_required_scenarios_without_injection(self):
        payload = catalogue()
        self.assertEqual(payload["status"], "prepared")
        self.assertFalse(payload["faults_injected"])
        self.assertEqual(payload["model_calls"], 0)
        self.assertEqual(payload["namespace"], "sentinel-fault-lab")
        ids = {item["id"] for item in SCENARIOS}
        self.assertEqual(
            ids,
            {
                "healthy-control",
                "oomkilled",
                "crashloop",
                "cpu-throttle",
                "pending",
                "invalid-image",
                "failed-readiness",
                "missing-dependency",
                "application-latency",
                "cascade",
            },
        )
        self.assertEqual(set(payload["measures"]), set(MEASURES))
        self.assertGreaterEqual(len(MEASURES), 12)

    def test_expected_findings_stay_independent_of_model_answers(self):
        for item in SCENARIOS:
            self.assertTrue(item["must_identify"])
            self.assertTrue(item["forbidden"])
            self.assertTrue(item["ai_should_add"])
            self.assertNotIn("model_answer", item)
            self.assertNotIn("ground_truth_in_prompt", item)

    def test_prepared_manifests_stay_unapplied_and_restricted(self):
        namespace = (ROOT / "k8s" / "sentinel-fault-lab.prepared.yaml").read_text(encoding="utf-8")
        workloads = (ROOT / "k8s" / "sentinel-fault-lab-workloads.prepared.yaml").read_text(encoding="utf-8")
        for text in (namespace, workloads):
            self.assertIn("DEPLOYED", text)
            self.assertIn('sentinel.aurowise.com/apply: "true"', text)
            self.assertNotIn("privileged: true", text)
            self.assertNotIn("hostPath:", text)
            self.assertNotIn("hostNetwork: true", text)
            self.assertNotIn("hostPID: true", text)
        self.assertIn("pod-security.kubernetes.io/enforce: restricted", namespace)
        self.assertIn('sentinel.aurowise.com/max-runtime-seconds: "1800"', namespace)
        self.assertIn("kind: LimitRange", namespace)
        self.assertIn("kind: ResourceQuota", namespace)
        self.assertIn('persistentvolumeclaims: "0"', namespace)
        self.assertIn('secrets: "1"', namespace)
        self.assertIn("default-deny", namespace)
        self.assertIn("allow-kubelet-probes", namespace)
        self.assertIn("imagePullSecrets:", workloads)
        self.assertIn("fault-lab-registry", workloads)
        self.assertIn("fault-lab-busybox:1.36@sha256:b7f3d86d6e84fc17718c48bcde1450807faa2d56704205c697b4bd5df7b9e29f", workloads)
        self.assertIn("name: healthy-control", workloads)
        self.assertIn("name: oomkilled", workloads)
        self.assertIn("name: crashloop", workloads)
        self.assertIn("name: cpu-throttle", workloads)
        self.assertIn("name: pending-unschedulable", workloads)
        self.assertIn("name: invalid-image", workloads)
        self.assertIn("name: failed-readiness", workloads)
        self.assertIn("name: missing-dependency", workloads)
        self.assertIn("name: application-latency", workloads)
        self.assertIn("name: cascade-backend", workloads)
        self.assertIn("runAsNonRoot: true", workloads)
        self.assertNotIn("postgresql", workloads)
