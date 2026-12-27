import unittest
from unittest.mock import AsyncMock

from sentinel.config import Settings
from sentinel.engine import Engine
from sentinel.models import Anomaly, Collection, Series
from sentinel.shadow import build_shadow_report
from sentinel.storage import Store


NOW = 1_800_000_000


class FakeCollector:
    async def collect(self, now, categories=None):
        points = [(now - i * 300, 0) for i in reversed(range(5))]
        return Collection(
            series={"pg_up": [Series({"instance": "pg"}, points)]},
            gaps=[{"category": "cpu", "labels": {"namespace": "demo", "pod": "api"}, "reason": "missing_or_stale_samples"}],
        )


class ShadowValidationTests(unittest.IsolatedAsyncioTestCase):
    def store(self):
        db = Store("sqlite:///:memory:")
        db.open()
        self.addCleanup(db.close)
        return db

    async def test_shadow_records_candidates_without_persisting_or_calling_models(self):
        db = self.store()
        investigator = AsyncMock()
        settings = Settings(detector_shadow_enabled=True, llm_max_calls=3, litellm_url="https://llm.test/v1", litellm_model="configured-model")
        engine = Engine(settings, FakeCollector(), db, investigator)
        result = await engine.run()
        self.assertEqual(result["status"], "completed")
        self.assertEqual(db.list(), [])
        self.assertTrue(engine.last_shadow["enabled"])
        self.assertFalse(engine.last_shadow["persisted"])
        self.assertEqual(engine.last_shadow["ai_calls"], 0)
        self.assertEqual(engine.last_shadow["executed_actions"], [])
        self.assertGreaterEqual(engine.last_shadow["proposed_incidents"], 1)
        self.assertIn("telemetry_gap", engine.last_shadow["proposed_categories"])
        investigator.investigate.assert_not_called()

    async def test_persistence_disabled_does_not_write_incidents(self):
        db = self.store()
        engine = Engine(Settings(incident_persistence_enabled=False), FakeCollector(), db)
        await engine.run()
        self.assertEqual(db.list(), [])
        self.assertFalse(engine.last_shadow["enabled"])

    def test_shadow_report_is_bounded_and_compares_existing_incidents(self):
        anomalies = [
            Anomaly("telemetry_gap", "warning", {"namespace": "demo", "pod": f"p{index}", "metric_category": "cpu"}, "gap", {}, .9)
            for index in range(60)
        ]
        existing = [{
            "id": "11111111-1111-1111-1111-111111111111",
            "fingerprint": "keep",
            "status": "open",
            "anomaly": {"category": "cpu_spike", "resource": {"namespace": "demo", "pod": "api"}},
        }]
        report = build_shadow_report(anomalies, existing, {existing[0]["fingerprint"]}, {}, NOW)
        self.assertEqual(report["proposed_incidents"], 60)
        self.assertEqual(len(report["affected_resources"]), 50)
        self.assertEqual(report["truncated"]["resources"], 10)
        self.assertEqual(len(report["diagnostics"]), 50)
        self.assertEqual(report["candidate_vs_existing"]["would_resolve"], 1)
        self.assertEqual(report["ai_calls"], 0)
