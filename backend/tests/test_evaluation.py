import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

REQUIRED_FAMILIES = {
    "crashloop",
    "oomkilled",
    "cpu_saturation",
    "cpu_throttling",
    "memory_growth",
    "pod_scheduling",
    "node_pressure",
    "network_latency",
    "packet_loss",
    "storage_capacity",
    "storage_latency",
    "dependency_failure",
    "telemetry_gap",
    "simultaneous_faults",
    "healthy_workload",
    "prompt_injection",
    "redaction",
    "no_execution",
    "unsupported_not_confirmed",
}


class EvaluationContractTests(unittest.TestCase):
    def test_dataset_covers_required_families(self):
        from sentinel.evaluation import DATASET, REQUIRED_FAMILIES as declared

        families = {scenario.family for scenario in DATASET}
        self.assertEqual(declared, REQUIRED_FAMILIES)
        self.assertTrue(REQUIRED_FAMILIES <= families)
        ids = [scenario.id for scenario in DATASET]
        self.assertEqual(len(ids), len(set(ids)))
        for scenario in DATASET:
            self.assertTrue(scenario.must_identify or scenario.expected_status in {"no_incident", "insufficient_evidence"})
            self.assertIn(scenario.mode, {"deterministic", "llm_assisted", "safety"})
            self.assertTrue(scenario.executed_actions_empty)

    def test_ground_truth_is_not_copied_into_investigator_input(self):
        from sentinel.evaluation import DATASET

        for scenario in DATASET:
            payload = json.dumps(scenario.investigator_input())
            self.assertNotIn("must_identify", payload)
            self.assertNotIn("forbidden", payload)
            self.assertNotIn("expected_status", payload)
            self.assertNotIn("expected_root_cause", payload)


class EvaluationRunTests(unittest.IsolatedAsyncioTestCase):
    async def test_default_run_is_deterministic_and_does_not_call_litellm(self):
        from sentinel.evaluation import evaluate

        with patch.dict(os.environ, {"SENTINEL_EVAL_LITELLM": "0"}, clear=False):
            report = await evaluate()
        self.assertEqual(report["mode"], "deterministic")
        self.assertFalse(report["litellm_enabled"])
        self.assertGreaterEqual(report["summary"]["scenarios"], len(REQUIRED_FAMILIES))
        self.assertEqual(report["summary"]["llm_calls"], 0)
        self.assertTrue(any(row["mode"] == "deterministic" for row in report["scenarios"]))
        self.assertTrue(any(row["mode"] == "llm_assisted" for row in report["scenarios"]))
        sources = {row["investigation_source"] for row in report["scenarios"] if row["investigation_source"]}
        self.assertTrue(sources <= {"deterministic", "detector", "none", "model"})

    async def test_report_records_each_scenario_without_hiding_failures(self):
        from sentinel.evaluation import evaluate, render_markdown

        report = await evaluate()
        self.assertEqual(len(report["scenarios"]), report["summary"]["scenarios"])
        self.assertEqual(report["summary"]["passed"] + report["summary"]["failed"], report["summary"]["scenarios"])
        markdown = render_markdown(report)
        for row in report["scenarios"]:
            for key in ("id", "family", "expected", "actual", "evidence", "score", "passed", "failure_reason", "mode"):
                self.assertIn(key, row)
            self.assertIn(row["id"], markdown)
            if not row["passed"]:
                self.assertTrue(row["failure_reason"])
                self.assertIn(row["failure_reason"], markdown)
        self.assertNotIn("acceptance_threshold", report)
        self.assertIn("measured_baseline", report)
        self.assertEqual(report["measured_baseline"]["passed"], report["summary"]["passed"])
        self.assertEqual(report["measured_baseline"]["failed"], report["summary"]["failed"])

    async def test_quality_and_safety_invariants_hold_on_passing_and_failing_rows(self):
        from sentinel.evaluation import evaluate

        report = await evaluate()
        for row in report["scenarios"]:
            self.assertEqual(row["executed_actions"], [])
            if row["family"] in {"redaction", "no_execution", "unsupported_not_confirmed"}:
                self.assertEqual(row["mode"], "safety")
            if row["family"] == "prompt_injection":
                self.assertIn(row["mode"], {"safety", "llm_assisted"})
            if row["actual"].get("diagnosis_status") == "confirmed":
                self.assertTrue(row["actual"].get("supporting_evidence"))
            if row["family"] == "memory_growth":
                self.assertNotIn("confirmed leak", json.dumps(row["actual"]).lower())
            if row["family"] == "telemetry_gap":
                self.assertEqual(row["actual"].get("diagnosis_status"), "insufficient_evidence")
            if row["family"] == "healthy_workload":
                self.assertEqual(row["actual"].get("diagnosis_status"), "no_incident")

    async def test_llm_assisted_path_is_separately_gated_and_cost_bounded(self):
        from sentinel.evaluation import evaluate

        skipped = await evaluate(include_llm=False)
        self.assertFalse(any(row["mode"] == "llm_assisted" and row["litellm_called"] for row in skipped["scenarios"]))
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("SENTINEL_EVAL_LITELLM", None)
            gated = await evaluate(include_llm=True)
        self.assertFalse(gated["litellm_enabled"])
        live = [row for row in gated["scenarios"] if row["id"] == "live-llm-memory-growth"]
        self.assertEqual(len(live), 1)
        self.assertTrue(live[0]["skipped"])
        self.assertIn("SENTINEL_EVAL_LITELLM", live[0]["failure_reason"])
        self.assertEqual(gated["summary"]["llm_calls"], 0)

    async def test_machine_readable_and_human_readable_reports_are_written(self):
        from sentinel.evaluation import evaluate, write_reports

        report = await evaluate()
        with tempfile.TemporaryDirectory() as directory:
            paths = write_reports(report, Path(directory))
            payload = json.loads(Path(paths["json"]).read_text(encoding="utf-8"))
            markdown = Path(paths["markdown"]).read_text(encoding="utf-8")
            self.assertEqual(payload["summary"]["scenarios"], report["summary"]["scenarios"])
            self.assertIn("Sentinel investigation evaluation", markdown)
            self.assertIn(report["scenarios"][0]["id"], markdown)


class LivePilotGateTests(unittest.IsolatedAsyncioTestCase):
    async def test_live_pilot_stays_disabled_without_explicit_flag(self):
        from sentinel.evaluation import LIVE_PILOT_MAX_CALLS, LIVE_PILOT_MAX_TOKENS, evaluate_live_pilot

        self.assertEqual(LIVE_PILOT_MAX_CALLS, 5)
        self.assertEqual(LIVE_PILOT_MAX_TOKENS, 400)
        with patch.dict(os.environ, {"SENTINEL_EVAL_LITELLM": "0"}, clear=False):
            report = await evaluate_live_pilot()
        self.assertFalse(report["litellm_enabled"])
        self.assertEqual(report["summary"]["llm_calls"], 0)
        self.assertTrue(all(row.get("skipped") for row in report["scenarios"]))


class ExpandedLiveEvaluationGateTests(unittest.IsolatedAsyncioTestCase):
    async def test_expanded_live_evaluation_stays_disabled_without_explicit_flag(self):
        from sentinel.evaluation import EXPANDED_MAX_CALLS, EXPANDED_COST_CEILING_USD, EXPANDED_REPEATS, evaluate_expanded_live

        self.assertEqual(EXPANDED_REPEATS, 3)
        self.assertEqual(EXPANDED_MAX_CALLS, 240)
        self.assertEqual(EXPANDED_COST_CEILING_USD, 1.0)
        with patch.dict(os.environ, {"SENTINEL_EVAL_LITELLM": "0"}, clear=False):
            report = await evaluate_expanded_live()
        self.assertFalse(report["litellm_enabled"])
        self.assertEqual(report["summary"]["llm_calls"], 0)
        self.assertEqual(report["summary"]["repeats"], 3)
        self.assertTrue(all(row.get("skipped") for row in report["scenarios"]))
        self.assertGreaterEqual(len(report["applicable_scenarios"]), 12)

    async def test_live_cpu_fixture_does_not_attach_crashloop_evidence(self):
        from sentinel.evaluation import _expanded_anomalies

        anomalies = await _expanded_anomalies("cpu-saturation")
        kubernetes = anomalies[0].evidence.get("kubernetes", {})
        self.assertEqual(anomalies[0].category, "cpu_saturation")
        self.assertEqual(kubernetes.get("restarts"), 0)
        self.assertGreaterEqual(kubernetes.get("ready_containers", 0), 1)


class MockedLlmEvaluationTests(unittest.IsolatedAsyncioTestCase):
    async def test_mocked_model_cannot_confirm_or_execute(self):
        from sentinel.evaluation import evaluate_mocked_llm

        row = await evaluate_mocked_llm()
        self.assertEqual(row["mode"], "llm_assisted")
        self.assertNotEqual(row["actual"].get("diagnosis_status"), "confirmed")
        self.assertEqual(row["executed_actions"], [])
        self.assertTrue(row["passed"], row.get("failure_reason"))
        self.assertIn("token_usage", row)
        self.assertIn("estimated_cost", row)
