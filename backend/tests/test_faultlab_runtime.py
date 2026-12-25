import unittest

from sentinel.evaluation_faultlab import MEASURES, catalogue
from sentinel.faultlab_runtime import MAX_RUNTIME_SECONDS, ScenarioDeadline, enforce


class FaultLabRuntimeTests(unittest.TestCase):
    def test_deadline_is_independent_of_scenario_progress(self):
        deadline = ScenarioDeadline("missing-dependency", started_at=1000)
        self.assertFalse(deadline.overdue(1000 + MAX_RUNTIME_SECONDS))
        self.assertTrue(deadline.overdue(1000 + MAX_RUNTIME_SECONDS + 1))
        self.assertEqual(deadline.remaining(1000 + 100), MAX_RUNTIME_SECONDS - 100)

    def test_overdue_cleanup_defaults_to_dry_run_and_preserves_controls(self):
        deadline = ScenarioDeadline("missing-dependency", started_at=0)
        plan = enforce(deadline, MAX_RUNTIME_SECONDS + 5, ["missing-dependency"])
        self.assertEqual(plan["action"], "cleanup")
        self.assertTrue(plan["dry_run"])
        self.assertFalse(plan["delete_namespace"])
        self.assertIn("NetworkPolicy", plan["preserve"])
        self.assertFalse(deadline.cleaned)

    def test_supplied_deleter_cleans_only_scenario_workloads(self):
        deleted = []
        deadline = ScenarioDeadline("crashloop", started_at=0)
        plan = enforce(deadline, MAX_RUNTIME_SECONDS + 1, ["crashloop"], delete_workload=deleted.append)
        self.assertEqual(deleted, ["crashloop"])
        self.assertEqual(plan["deleted"], ["crashloop"])
        self.assertTrue(deadline.cleaned)

    def test_second_evaluation_catalogue_is_prepared_not_executed(self):
        payload = catalogue()
        self.assertEqual(payload["second_evaluation"]["status"], "prepared_not_executed")
        self.assertFalse(payload["second_evaluation"]["faults_injected"])
        self.assertIn("detection_recall", MEASURES)
        self.assertIn("resource_attribution", MEASURES)
        self.assertIn("recovery_latency", MEASURES)
