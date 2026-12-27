import unittest

from sentinel.evaluation_realworld import REQUIRED_FAMILIES, SCENARIOS, catalogue


class RealworldEvaluationPreparationTests(unittest.TestCase):
    def test_catalogue_covers_required_families_without_model_calls(self):
        payload = catalogue()
        self.assertEqual(payload["model_calls"], 0)
        self.assertFalse(payload["faults_injected"])
        self.assertEqual(payload["missing_families"], [])
        self.assertEqual(set(payload["families"]), REQUIRED_FAMILIES)
        self.assertGreaterEqual(len(SCENARIOS), 10)

    def test_each_scenario_asks_for_findings_beyond_deterministic_rules(self):
        for item in SCENARIOS:
            self.assertTrue(item["ai_additional_finding"])
            self.assertTrue(item["deterministic_finding"])
            self.assertTrue(item["forbidden"])
            self.assertNotIn("ground_truth_in_prompt", item)
