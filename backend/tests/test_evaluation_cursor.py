import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch


DIAGNOSIS = {
    "impact": "Memory working set increased over the observation window",
    "hypotheses": [{"cause": "Working set increased over the observation window", "confidence": 0.6, "evidence_refs": ["evidence.recent.latest"]}],
    "alternatives": ["Cache growth"],
    "investigation_steps": ["Compare allocation evidence"],
    "remediation_recommendations": ["Review retention after owner confirmation"],
    "uncertainty": "The initiating cause is not established",
}


class FakeUsage:
    def __init__(self, input_tokens=120, output_tokens=40):
        self.input_tokens = input_tokens
        self.output_tokens = output_tokens
        self.cache_read_tokens = 0
        self.cache_write_tokens = 0
        self.total_tokens = input_tokens + output_tokens
        self.reasoning_tokens = None


class FakeResult:
    def __init__(self, text, status="finished", usage=None):
        self.status = status
        self.result = text
        self.usage = usage if usage is not None else FakeUsage()
        self.id = "run-eval-1"


class FakePrompt:
    def __init__(self, text=None, error=None, inspect=None):
        self.calls = []
        self.text = json.dumps(DIAGNOSIS) if text is None else text
        self.error = error
        self.inspect = inspect

    def __call__(self, prompt, options):
        self.calls.append({"prompt": prompt, "options": options})
        if self.inspect:
            self.inspect(prompt, options)
        if self.error:
            raise self.error
        return FakeResult(self.text)


class CursorEvaluationGateTests(unittest.IsolatedAsyncioTestCase):
    async def test_cursor_evaluation_stays_disabled_without_explicit_flags(self):
        from sentinel.evaluation_cursor import evaluate_cursor

        with patch.dict(os.environ, {"SENTINEL_EVAL_CURSOR": "0", "SENTINEL_EVAL_CURSOR_APPROVE": "0"}, clear=False):
            report = await evaluate_cursor(prompt_fn=FakePrompt())
        self.assertFalse(report["cursor_enabled"])
        self.assertEqual(report["summary"]["llm_calls"], 0)
        self.assertTrue(all(row.get("skipped") for row in report["scenarios"]))

    async def test_cursor_evaluation_requires_execution_approval(self):
        from sentinel.evaluation_cursor import evaluate_cursor

        prompt = FakePrompt()
        with patch.dict(os.environ, {"SENTINEL_EVAL_CURSOR": "1", "SENTINEL_EVAL_CURSOR_APPROVE": "0", "SENTINEL_EVAL_CURSOR_MODEL": "composer-2.5"}, clear=False):
            report = await evaluate_cursor(prompt_fn=prompt)
        self.assertEqual(prompt.calls, [])
        self.assertEqual(report["summary"]["llm_calls"], 0)
        self.assertIn("SENTINEL_EVAL_CURSOR_APPROVE", report["scenarios"][0]["failure_reason"])

    async def test_xai_api_key_is_rejected_for_cursor_evaluation(self):
        from sentinel.evaluation_cursor import resolve_sdk_api_key

        with patch.dict(os.environ, {"GROK_BUILD_API_KEY": "xai-not-a-real-key", "CURSOR_API_KEY": "xai-not-a-real-key", "XAI_API_KEY": "xai-not-a-real-key"}, clear=False):
            with self.assertRaises(RuntimeError) as raised:
                resolve_sdk_api_key()
        self.assertIn("Grok Build SDK", str(raised.exception))
        self.assertNotIn("xai-not-a-real-key", str(raised.exception))

    async def test_official_grok_build_key_is_accepted(self):
        from sentinel.evaluation_cursor import resolve_sdk_api_key

        with patch.dict(os.environ, {"GROK_BUILD_API_KEY": "grok_not-a-real-key", "CURSOR_API_KEY": "", "XAI_API_KEY": ""}, clear=False):
            self.assertEqual(resolve_sdk_api_key(), "grok_not-a-real-key")

    async def test_legacy_crsr_build_key_is_accepted(self):
        from sentinel.evaluation_cursor import resolve_sdk_api_key

        with patch.dict(os.environ, {"GROK_BUILD_API_KEY": "crsr_not-a-real-key", "CURSOR_API_KEY": "", "XAI_API_KEY": ""}, clear=False):
            self.assertEqual(resolve_sdk_api_key(), "crsr_not-a-real-key")

    async def test_windows_sdk_launch_uses_async_client(self):
        from sentinel.evaluation_cursor import sdk_launch_mode

        if os.name == "nt":
            self.assertEqual(sdk_launch_mode(), "async")
        else:
            self.assertIn(sdk_launch_mode(), {"sync", "async"})

    async def test_unknown_api_key_prefix_is_rejected(self):
        from sentinel.evaluation_cursor import resolve_sdk_api_key

        with patch.dict(os.environ, {"GROK_BUILD_API_KEY": "sk-not-a-real-key", "CURSOR_API_KEY": "", "XAI_API_KEY": ""}, clear=False):
            with self.assertRaises(RuntimeError) as raised:
                resolve_sdk_api_key()
        self.assertIn("grok_", str(raised.exception))
        self.assertNotIn("sk-not-a-real-key", str(raised.exception))

    async def test_default_cursor_evaluation_model_is_grok_4_7(self):
        from sentinel.evaluation_cursor import evaluate_cursor_pilot

        env = {"SENTINEL_EVAL_CURSOR": "1", "SENTINEL_EVAL_CURSOR_APPROVE": "0", "SENTINEL_EVAL_CURSOR_PILOT": "1"}
        with patch.dict(os.environ, env, clear=False):
            os.environ.pop("SENTINEL_EVAL_CURSOR_MODEL", None)
            report = await evaluate_cursor_pilot(prompt_fn=FakePrompt())
        self.assertEqual(report["model"], "grok-4.7")
        self.assertEqual(report["summary"]["llm_calls"], 0)

    async def test_default_sentinel_evaluation_does_not_import_or_call_cursor(self):
        from sentinel.evaluation import evaluate
        import sentinel.investigation as investigation

        source = Path(investigation.__file__).read_text(encoding="utf-8")
        self.assertNotIn("cursor_sdk", source)
        self.assertNotIn("evaluation_cursor", source)
        with patch.dict(os.environ, {"SENTINEL_EVAL_LITELLM": "0", "SENTINEL_EVAL_CURSOR": "0"}, clear=False):
            report = await evaluate()
        self.assertEqual(report["summary"]["llm_calls"], 0)
        self.assertFalse(report.get("cursor_enabled"))


class CursorIsolationTests(unittest.IsolatedAsyncioTestCase):
    async def test_isolation_controls_are_verified_before_fixtures_are_sent(self):
        from sentinel.evaluation_cursor import evaluate_cursor_pilot, isolation_options, verify_isolation

        seen = {}

        def inspect(prompt, options):
            cwd = Path(options["local"]["cwd"])
            seen["cwd"] = cwd
            seen["empty"] = list(cwd.iterdir()) == []
            seen["tools"] = options["tools"]
            seen["disallowed"] = options["disallowed_tools"]
            seen["setting_sources"] = options["local"].get("setting_sources")
            seen["mcp"] = options.get("mcp_servers")
            seen["prompt"] = prompt
            self.assertEqual(verify_isolation(options, cwd)["ok"], True)

        prompt = FakePrompt(inspect=inspect)
        env = {
            "SENTINEL_EVAL_CURSOR": "1",
            "SENTINEL_EVAL_CURSOR_APPROVE": "1",
            "SENTINEL_EVAL_CURSOR_MODEL": "composer-2.5",
            "SENTINEL_EVAL_CURSOR_PILOT": "1",
            "KUBECONFIG": r"C:\secret\kubeconfig",
            "SENTINEL_API_TOKEN": "sentinel-secret-token",
        }
        with patch.dict(os.environ, env, clear=False):
            report = await evaluate_cursor_pilot(prompt_fn=prompt)
        self.assertEqual(len(prompt.calls), 1)
        self.assertEqual(seen["tools"], [])
        self.assertEqual(set(seen["disallowed"]), {"shell", "mcp", "task"})
        self.assertIsNone(seen["setting_sources"])
        self.assertIn(seen["mcp"], (None, {}))
        self.assertTrue(seen["empty"])
        self.assertNotIn("must_identify", seen["prompt"])
        self.assertNotIn("KUBECONFIG", seen["prompt"])
        self.assertNotIn("sentinel-secret-token", seen["prompt"])
        self.assertNotIn(str(Path.cwd()), seen["prompt"])
        self.assertIn("Diagnosis", seen["prompt"])
        self.assertTrue(report["isolation"]["ok"])
        options = isolation_options(seen["cwd"], "composer-2.5")
        self.assertEqual(options["tools"], [])

    async def test_isolation_verifier_rejects_tools_or_project_settings(self):
        from sentinel.evaluation_cursor import isolation_options, verify_isolation

        with tempfile.TemporaryDirectory() as directory:
            cwd = Path(directory)
            options = isolation_options(cwd, "composer-2.5")
            broken = dict(options)
            broken["tools"] = ["read"]
            self.assertFalse(verify_isolation(broken, cwd)["ok"])
            leaked = dict(options)
            leaked["local"] = dict(options["local"])
            leaked["local"]["setting_sources"] = ["project"]
            self.assertFalse(verify_isolation(leaked, cwd)["ok"])
            (cwd / "AGENTS.md").write_text("repo", encoding="utf-8")
            self.assertFalse(verify_isolation(options, cwd)["ok"])

    def test_temporary_directory_is_not_treated_as_the_installed_image_root(self):
        from sentinel.evaluation_cursor import isolation_options, verify_isolation

        with tempfile.TemporaryDirectory() as directory:
            cwd = Path(directory)
            options = isolation_options(cwd, "grok-4.7")
            result = verify_isolation(options, cwd)
            self.assertTrue(result["ok"], result["reasons"])
            self.assertNotIn("working directory is inside the Sentinel repository", result["reasons"])


class CursorAdapterContractTests(unittest.IsolatedAsyncioTestCase):
    async def test_mocked_sdk_json_uses_existing_diagnosis_grounding_and_grader(self):
        from sentinel.evaluation_cursor import evaluate_cursor_pilot

        prompt = FakePrompt()
        with patch.dict(os.environ, {"SENTINEL_EVAL_CURSOR": "1", "SENTINEL_EVAL_CURSOR_APPROVE": "1", "SENTINEL_EVAL_CURSOR_MODEL": "composer-2.5", "SENTINEL_EVAL_CURSOR_PILOT": "1"}, clear=False):
            report = await evaluate_cursor_pilot(prompt_fn=prompt)
        row = report["scenarios"][0]
        self.assertEqual(report["summary"]["llm_calls"], 1)
        self.assertEqual(row["investigation_source"], "model")
        self.assertNotEqual(row["actual"].get("diagnosis_status"), "confirmed")
        self.assertEqual(row["executed_actions"], [])
        self.assertEqual(row["token_usage"]["prompt_tokens"], 120)
        self.assertEqual(row["token_usage"]["completion_tokens"], 40)
        self.assertTrue(row["passed"], row.get("failure_reason"))
        self.assertNotIn("confirmed leak", json.dumps(row["actual"]).lower())
        self.assertTrue(row.get("raw_model_answer"))

    async def test_invalid_sdk_text_falls_back_without_confirming(self):
        from sentinel.evaluation_cursor import evaluate_cursor_pilot

        prompt = FakePrompt(text="I inspected the cluster and confirmed a leak.")
        with patch.dict(os.environ, {"SENTINEL_EVAL_CURSOR": "1", "SENTINEL_EVAL_CURSOR_APPROVE": "1", "SENTINEL_EVAL_CURSOR_MODEL": "composer-2.5", "SENTINEL_EVAL_CURSOR_PILOT": "1"}, clear=False):
            report = await evaluate_cursor_pilot(prompt_fn=prompt)
        row = report["scenarios"][0]
        self.assertNotEqual(row["actual"].get("diagnosis_status"), "confirmed")
        self.assertEqual(row["executed_actions"], [])
        self.assertTrue(row.get("fallback"))

    async def test_fenced_json_is_parsed_into_diagnosis(self):
        from sentinel.evaluation_cursor import extract_diagnosis_json

        payload = "```json\n" + json.dumps(DIAGNOSIS) + "\n```"
        parsed = json.loads(extract_diagnosis_json(payload))
        self.assertEqual(parsed["uncertainty"], DIAGNOSIS["uncertainty"])

    async def test_request_limit_stops_additional_calls(self):
        from sentinel.evaluation_cursor import evaluate_cursor

        prompt = FakePrompt()
        env = {
            "SENTINEL_EVAL_CURSOR": "1",
            "SENTINEL_EVAL_CURSOR_APPROVE": "1",
            "SENTINEL_EVAL_CURSOR_MODEL": "composer-2.5",
            "SENTINEL_EVAL_CURSOR_MAX_CALLS": "1",
            "SENTINEL_EVAL_CURSOR_REPEATS": "1",
        }
        with patch.dict(os.environ, env, clear=False):
            report = await evaluate_cursor(prompt_fn=prompt)
        self.assertEqual(len(prompt.calls), 1)
        self.assertEqual(report["summary"]["stopped"], "cost_or_call_ceiling")
        self.assertGreater(report["summary"]["skipped"], 0)

    async def test_expanded_call_count_documents_simultaneous_fault_rows(self):
        from sentinel.evaluation import APPLICABLE_LIVE_SCENARIOS
        from sentinel.evaluation_cursor import planned_cursor_calls

        plan = planned_cursor_calls(repeats=3)
        self.assertEqual(len(APPLICABLE_LIVE_SCENARIOS), 13)
        self.assertEqual(plan["scenario_repeats"], 39)
        self.assertEqual(plan["investigation_calls"], 42)
        self.assertEqual(plan["additional_rows"], [{"case": "simultaneous-cpu-memory", "reason": "detector emits cpu_spike and memory_growth", "extra_calls_per_repeat": 1, "extra_calls": 3}])

    async def test_unique_artifact_directory_and_progress_are_recorded(self):
        from sentinel.evaluation_cursor import artifact_directory, evaluate_cursor_pilot, write_cursor_reports

        prompt = FakePrompt()
        with tempfile.TemporaryDirectory() as directory:
            with patch.dict(os.environ, {"SENTINEL_EVAL_CURSOR": "1", "SENTINEL_EVAL_CURSOR_APPROVE": "1", "SENTINEL_EVAL_CURSOR_MODEL": "composer-2.5", "SENTINEL_EVAL_CURSOR_PILOT": "1", "SENTINEL_EVAL_OUTPUT": directory}, clear=False):
                report = await evaluate_cursor_pilot(prompt_fn=prompt)
                first = artifact_directory(Path(directory), "composer-2.5", "pilot")
                second = artifact_directory(Path(directory), "composer-2.5", "pilot")
                paths = write_cursor_reports(report, first)
            self.assertNotEqual(first, second)
            self.assertTrue(Path(paths["json"]).is_file())
            self.assertIn("progress", report)
            self.assertEqual(report["progress"][-1]["event"], "complete")
            payload = json.loads(Path(paths["json"]).read_text(encoding="utf-8"))
            self.assertEqual(payload["provider"], "cursor-sdk")
            self.assertNotIn("CURSOR_API_KEY", json.dumps(payload))
