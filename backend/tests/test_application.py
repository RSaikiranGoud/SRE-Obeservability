import asyncio
import json
import os
import time
import unittest
from unittest.mock import patch
import httpx
from fastapi.testclient import TestClient
from sentinel.config import Settings
from sentinel.models import Anomaly, Collection, Series
from sentinel.storage import Store
from sentinel.investigation import Investigator
from sentinel.engine import Engine
from sentinel.main import create_app
from sentinel.prometheus import Prometheus, Collector


def anomaly():
    return Anomaly("memory_growth", "warning", {"namespace": "demo", "pod": "api", "secret-label": "do-not-share"}, "Memory growing", {"recent": {"latest": 200, "samples": 12}}, .65)


class StorageTests(unittest.TestCase):
    def setUp(self):
        self.store = Store("sqlite:///:memory:")
        self.store.open()
        self.addCleanup(self.store.close)

    def test_dedup_recovery_reopen_audit(self):
        a = anomaly()
        self.store.reconcile([a], {a.fingerprint: {"source": "deterministic"}}, 1, set())
        self.store.reconcile([a], {}, 2, set())
        items = self.store.list()
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["occurrences"], 2)
        self.store.reconcile([], {}, 3, {a.fingerprint})
        self.assertEqual(self.store.list()[0]["status"], "open")
        self.store.reconcile([], {}, 4, set())
        self.store.reconcile([], {}, 5, {a.fingerprint})
        self.assertEqual(self.store.list()[0]["status"], "open")
        self.store.reconcile([], {}, 6, {a.fingerprint})
        self.assertEqual(self.store.list()[0]["status"], "resolved")
        self.store.reconcile([a], {}, 7, set())
        record = self.store.get(items[0]["id"])
        self.assertEqual(record["status"], "open")
        self.assertEqual([e["event"] for e in record["history"]], ["detected", "observed", "resolved", "reopened"])


class InvestigationTests(unittest.IsolatedAsyncioTestCase):
    def settings(self, **kwargs):
        return Settings(litellm_url="https://llm.test/v1", litellm_model="configured-model", litellm_key="test-private-key", **kwargs)

    async def test_outage_preserves_diagnosis(self):
        result = await Investigator(self.settings(), httpx.MockTransport(lambda req: httpx.Response(503))).investigate(anomaly())
        self.assertEqual(result["source"], "deterministic")
        self.assertTrue(result["remediation_recommendations"])
        self.assertEqual(result["executed_actions"], [])

    async def test_valid_structured_diagnosis_and_redaction(self):
        seen = []
        answer = {"impact": "Memory pressure may affect availability.", "hypotheses": [{"cause": "Unbounded allocation is possible.", "evidence_refs": ["evidence.recent.latest"], "confidence": .6}], "alternatives": ["Cache growth"], "investigation_steps": ["Inspect allocation profile"], "remediation_recommendations": ["Review retention after confirming allocations"], "uncertainty": "Allocation profile not supplied"}
        def handler(req):
            seen.append(req.content.decode())
            request = json.loads(req.content)
            self.assertNotIn("temperature", request)
            self.assertEqual(request["max_tokens"], 1200)
            self.assertIn("evidence.recent.latest", request["messages"][0]["content"])
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(answer)}}]})
        result = await Investigator(self.settings(), httpx.MockTransport(handler)).investigate(anomaly())
        self.assertEqual(result["source"], "model")
        self.assertNotIn("do-not-share", seen[0])
        self.assertNotIn("test-private-key", seen[0])

    async def test_invented_evidence_rejected(self):
        answer = {"impact": "x", "hypotheses": [{"cause": "x", "evidence_refs": ["logs.made_up"], "confidence": .9}], "alternatives": [], "investigation_steps": [], "remediation_recommendations": [], "uncertainty": "x"}
        result = await Investigator(self.settings(), httpx.MockTransport(lambda req: httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(answer)}}]}))).investigate(anomaly())
        self.assertEqual(result["status"], "unsupported_evidence_reference")

    async def test_input_budget(self):
        result = await Investigator(self.settings(llm_input_bytes=2)).investigate(anomaly())
        self.assertEqual(result["status"], "input_budget_exceeded")


class FakeCollector:
    async def collect(self, now):
        points = [(now - i*300, 0) for i in reversed(range(5))]
        return Collection(series={"pg_up": [Series({"instance": "pg"}, points)]})


class ApiTests(unittest.TestCase):
    def test_authenticated_scan_and_incident(self):
        s = Settings(database_url="sqlite:///:memory:", api_token="local-token", prometheus_url="https://metrics.test", scheduler_enabled=False)
        with TestClient(create_app(s, collector=FakeCollector())) as client:
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertEqual(client.get("/ready").status_code, 503)
            self.assertEqual(client.post("/api/v1/analysis/run").status_code, 401)
            headers = {"Authorization": "Bearer local-token"}
            response = client.post("/api/v1/analysis/run", headers=headers)
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.json()["detected"], 1)
            self.assertEqual(client.get("/ready").status_code, 200)
            items = client.get("/api/v1/incidents", headers=headers).json()["items"]
            self.assertEqual(len(items), 1)
            self.assertTrue(items[0]["diagnosis"]["investigation_steps"])
            detail = client.get("/api/v1/incidents/"+items[0]["id"], headers=headers).json()
            self.assertEqual(detail["history"][0]["event"], "detected")
            self.assertEqual(client.get("/api/v1/incidents/missing", headers=headers).status_code, 404)
            self.assertEqual(client.get("/api/v1/incidents?limit=10000", headers=headers).status_code, 422)
            self.assertEqual(client.get("/api/v1/anomalies", headers=headers).json()["total"], 1)

    def test_missing_auth_fails_closed(self):
        with TestClient(create_app(Settings(database_url="sqlite:///:memory:", scheduler_enabled=False), collector=FakeCollector())) as client:
            self.assertEqual(client.post("/api/v1/analysis/run").status_code, 503)

    def test_database_failure_not_ready(self):
        with TestClient(create_app(Settings(scheduler_enabled=False), collector=FakeCollector())) as client:
            self.assertEqual(client.get("/health").status_code, 200)
            self.assertEqual(client.get("/ready").status_code, 503)


class EngineTests(unittest.IsolatedAsyncioTestCase):
    async def test_model_failure_refresh_is_rate_limited(self):
        class RecoveringInvestigator:
            calls = 0
            async def investigate(self, finding):
                self.calls += 1
                return {"source": "deterministic" if self.calls == 1 else "model", "status": "model_unavailable_or_invalid" if self.calls == 1 else "unverified_advisory"}
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        investigator = RecoveringInvestigator()
        engine = Engine(Settings(litellm_url="https://llm.test", litellm_model="configured"), FakeCollector(), db, investigator)
        with patch("sentinel.engine.time.time", return_value=1800000000):
            await engine.run()
        with patch("sentinel.engine.time.time", return_value=1800000300):
            await engine.run()
        self.assertEqual(investigator.calls, 1)
        with patch("sentinel.engine.time.time", return_value=1800003601):
            await engine.run()
        self.assertEqual(investigator.calls, 2)
        self.assertEqual(db.list()[0]["diagnosis"]["source"], "model")

    async def test_budget_deferred_investigation_runs_next_scan(self):
        class TwoCollector:
            async def collect(self, now):
                return Collection(series={"pg_up": [Series({"instance": i}, [(now-j*300, 0) for j in reversed(range(5))]) for i in ("a", "b")]})
        class Model:
            calls = 0
            async def investigate(self, finding):
                self.calls += 1
                return {"source": "model", "status": "unverified_advisory"}
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        model = Model()
        engine = Engine(Settings(litellm_url="https://llm.test", litellm_model="configured", llm_max_calls=1), TwoCollector(), db, model)
        await engine.run()
        self.assertEqual(model.calls, 1)
        await engine.run()
        self.assertEqual(model.calls, 2)
        self.assertTrue(all(i["diagnosis"]["source"] == "model" for i in db.list()))

    async def test_scaled_away_pod_is_not_missing_telemetry(self):
        class RetiredCollector:
            async def collect(self, now):
                return Collection(series={"identity": [Series({"namespace": "demo", "pod": "current"}, [(now, 1)])]}, gaps=[{"category": "cpu", "labels": {"namespace": "demo", "pod": "retired"}, "reason": "stale"}])
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        engine = Engine(Settings(), RetiredCollector(), db)
        result = await engine.run()
        self.assertEqual(result["detected"], 0)

    async def test_repeatable_seven_day_pipeline(self):
        requests = []
        def handler(req):
            start, end = float(req.url.params["start"]), float(req.url.params["end"])
            step = float(req.url.params["step"])
            now = int(time.time() // 300 * 300)
            memory = "working_set_bytes" in req.url.params["query"]
            points = []
            t = start
            while t <= end + 1e-9:
                i = int(round((now - t) / 300))
                value = 500e6-min(i, 12)*20e6 if memory else 2 if i <= 3 else .1
                points.append([t, str(value)])
                t += step
            requests.append(req)
            return httpx.Response(200, json={"status": "success", "data": {"resultType": "matrix", "result": [{"metric": {"namespace": "demo", "pod": "api", "container": "api"}, "values": points}]}})
        s = Settings(prometheus_url="https://metrics.test", categories=("cpu", "memory"))
        client = Prometheus(s, httpx.MockTransport(handler)); self.addAsyncCleanup(client.close)
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        engine = Engine(s, Collector(client), db)
        first = await engine.run()
        self.assertEqual(first["status"], "completed")
        self.assertEqual({i["anomaly"]["category"] for i in db.list()}, {"cpu_spike", "memory_growth"})
        self.assertTrue(all(500 <= i["anomaly"]["evidence"]["baseline"]["samples"] <= 700 for i in db.list()))
        self.assertTrue(all(i["diagnosis"]["remediation_recommendations"] for i in db.list()))
        await engine.run()
        self.assertEqual(len(db.list()), 2)
        self.assertTrue(all(i["occurrences"] == 2 for i in db.list()))
        self.assertLess(float(requests[-1].url.params["end"]) - float(requests[-1].url.params["start"]), 3600)

    async def test_llm_budget_and_recovery_guard(self):
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        engine = Engine(Settings(llm_max_calls=0), FakeCollector(), db)
        result = await engine.run()
        self.assertEqual(result["detected"], 1)
        self.assertEqual(db.list()[0]["diagnosis"]["status"], "scan_model_budget_exceeded")
        self.assertEqual(engine.recoverable(db.list(), Collection(failures={"pg_up": "timeout"}), time.time()), set())
        self.assertEqual(engine.recoverable(db.list(), Collection(), time.time()), set())

    async def test_overlap_rejected(self):
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        engine = Engine(Settings(), FakeCollector(), db)
        async with engine.lock:
            self.assertEqual(await engine.run(), {"status": "already_running"})

    async def test_condition_scan_keeps_platform_anomalies(self):
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        engine = Engine(Settings(incident_persistence_enabled=True, detector_shadow_enabled=False), FakeCollector(), db)
        finding = Anomaly(
            "kafka_missing_consumers",
            "critical",
            {"cluster": "default", "environment": "default", "instance": "kafka", "metric_category": "kafka_missing_consumers"},
            "Topics are present and no consumer groups are available.",
            {"partition_count": 51, "consumers_available": 0},
            0.85,
        )

        async def fake_platform(*_args, **_kwargs):
            return {
                "sqlserver": {"configured": False},
                "postgresql": {"configured": False},
                "kafka": {"configured": True, "health": "ok", "findings": [{"category": finding.category}]},
                "elasticsearch": {"configured": False},
                "tracing": {"configured": False},
                "anomalies": [finding],
                "read_only": True,
            }

        with patch("sentinel.engine.collect_platform", fake_platform):
            await engine.run("full")
            self.assertIn("kafka_missing_consumers", [item.category for item in engine.anomalies])
            await engine.run("condition")
            self.assertIn("kafka_missing_consumers", [item.category for item in engine.anomalies])
            self.assertEqual(engine.last_platform["kafka"]["configured"], True)

    async def test_scheduler_runs_and_cancels(self):
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        engine = Engine(Settings(scan_interval=1, condition_scan_interval=1, telemetry_scan_interval=1), FakeCollector(), db)
        task = asyncio.create_task(engine.schedule())
        try:
            await asyncio.sleep(2.2)
            self.assertGreaterEqual(db.list()[0]["occurrences"], 2)
        finally:
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task


class ConfigTests(unittest.TestCase):
    def test_url_credentials_rejected(self):
        with self.assertRaises(ValueError):
            Settings(prometheus_url="https://user:pass@metrics.test")

    def test_thresholds_and_auth(self):
        for values in ({"resolution": 0}, {"concurrency": 0}, {"prometheus_token": "x", "prometheus_username": "y"}, {"cpu_saturation": 2}):
            with self.assertRaises(ValueError):
                Settings(**values)


@unittest.skipUnless(os.getenv("SENTINEL_TEST_POSTGRES_URL"), "requires dedicated disposable PostgreSQL database")
class PostgresTests(unittest.TestCase):
    def test_postgres_storage(self):
        store = Store(os.environ["SENTINEL_TEST_POSTGRES_URL"])
        store.open()
        try:
            self.assertTrue(store.ping())
            item = anomaly()
            store.reconcile([item], {}, time.time(), set())
            self.assertTrue(store.list())
        finally:
            store.close()
