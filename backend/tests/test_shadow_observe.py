"""Automated shadow observation of the production scan sequence."""
import unittest
from unittest.mock import patch

import httpx

from sentinel.config import Settings
from sentinel.engine import Engine
from sentinel.prometheus import Collector, Prometheus
from sentinel.storage import Store
from tests.test_cadence_regression import START, MixedResolutionRegressionTests


class ShadowObservationTests(unittest.IsolatedAsyncioTestCase):
    async def test_shadow_sequence_does_not_persist_or_open_gap_storm(self):
        helper = MixedResolutionRegressionTests()
        store = Store("sqlite:///:memory:")
        store.open()
        self.addCleanup(store.close)
        state = {"outage": False}
        settings = helper.settings(detector_shadow_enabled=True, incident_persistence_enabled=False)
        client = Prometheus(settings, httpx.MockTransport(helper.handler(state)))
        self.addAsyncCleanup(client.close)
        engine = Engine(settings, Collector(client), store)
        clock = {"now": float(START)}

        async def scan(kind, advance):
            clock["now"] += advance
            with patch("sentinel.engine.time.time", lambda: clock["now"]):
                result = await engine.run(kind)
            self.assertIn(result["status"], {"completed", "degraded"})
            self.assertEqual(store.list(), [])
            self.assertTrue(engine.last_shadow["enabled"])
            self.assertFalse(engine.last_shadow["persisted"])
            self.assertEqual(engine.last_shadow["ai_calls"], 0)
            gaps = [item for item in engine.anomalies if item.category == "telemetry_gap"]
            self.assertEqual(gaps, [])

        await scan("full", 0)
        await scan("condition", 60)
        for _ in range(3):
            await scan("condition", 60)
        await scan("telemetry", 60)
        await scan("trend", 60)
        await scan("full", 300)
        self.assertEqual(engine.last_shadow["candidate_vs_existing"]["existing_open"], 0)
