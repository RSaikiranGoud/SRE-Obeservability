import json
import unittest

from sentinel.investigation import safe_evidence
from sentinel.models import Anomaly


class InvestigationEvidenceTests(unittest.TestCase):
    def test_bounded_untrusted_loki_excerpt_reaches_model_input(self):
        anomaly = Anomaly(
            "cpu_spike",
            "warning",
            {"namespace": "demo", "pod": "api"},
            "CPU spike",
            {
                "current": 1.2,
                "loki": {
                    "status": "collected",
                    "untrusted": True,
                    "excerpt": "1800000000 connection refused",
                    "signals": {"error_count": 1, "warning_count": 0, "line_count": 1},
                    "limited": False,
                    "start": 1800000000,
                    "end": 1800000000,
                },
            },
        )
        payload = safe_evidence(anomaly)
        self.assertEqual(payload["evidence"]["loki"]["excerpt"], "1800000000 connection refused")
        self.assertTrue(payload["evidence"]["loki"]["untrusted"])
        self.assertTrue(payload["evidence"]["loki"]["approved_for_processing"])
        self.assertEqual(payload["evidence"]["current"], 1.2)

    def test_untrusted_flag_is_required_before_logs_enter_model_input(self):
        anomaly = Anomaly(
            "cpu_spike",
            "warning",
            {"namespace": "demo", "pod": "api"},
            "CPU spike",
            {"loki": {"status": "collected", "excerpt": "secret-log-line"}},
        )
        self.assertNotIn("secret-log-line", json.dumps(safe_evidence(anomaly)))
