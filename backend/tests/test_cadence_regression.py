"""Reproduce the 0.2.7 mixed-resolution telemetry-gap deployment failure."""
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from sentinel.config import Settings
from sentinel.engine import Engine
from sentinel.main import create_app
from sentinel.models import Anomaly
from sentinel.prometheus import QUERIES, Collector, Prometheus
from sentinel.storage import Store


START = 1_800_000_000
PODS = (
    {"namespace": "apps", "pod": "api-0", "container": "api", "uid": "uid-api-0", "container_id": "containerd://api-0"},
    {"namespace": "apps", "pod": "api-1", "container": "api", "uid": "uid-api-1", "container_id": "containerd://api-1"},
    {"namespace": "jobs", "pod": "worker-0", "container": "worker", "uid": "uid-worker-0", "container_id": "containerd://worker-0"},
    {"namespace": "data", "pod": "db-0", "container": "db", "uid": "uid-db-0", "container_id": "containerd://db-0"},
)
QUERY_CATEGORY = {query: name for name, query in QUERIES.items()}


def _points(start, end, step, value):
    values = []
    ts = start
    while ts <= end + 1e-9:
        values.append([ts, value])
        ts += step
    return values


def _matrix(rows):
    return {"status": "success", "data": {"resultType": "matrix", "result": rows}}


class MixedResolutionRegressionTests(unittest.IsolatedAsyncioTestCase):
    def settings(self, **kwargs):
        values = dict(
            prometheus_url="https://metrics.test",
            query_retries=0,
            llm_max_calls=0,
            scheduler_enabled=False,
            api_token="local-token",
            database_url="sqlite:///:memory:",
            max_cache_samples=1_000_000,
        )
        values.update(kwargs)
        return Settings(**values)

    def handler(self, state):
        def handle(req):
            if state["outage"]:
                return httpx.Response(200, json=_matrix([]))
            query = req.url.params.get("query", "")
            category = QUERY_CATEGORY.get(query)
            start = float(req.url.params["start"])
            end = float(req.url.params["end"])
            step = float(req.url.params["step"])
            rows = []
            if category == "identity":
                for pod in PODS:
                    rows.append({"metric": dict(pod), "values": _points(start, end, step, "1")})
            elif category in {"cpu", "memory"}:
                for pod in PODS:
                    rows.append({"metric": {"namespace": pod["namespace"], "pod": pod["pod"], "container": pod["container"]}, "values": _points(start, end, step, "0.2")})
            elif category == "restarts":
                for pod in PODS:
                    rows.append({"metric": {"namespace": pod["namespace"], "pod": pod["pod"], "container": pod["container"]}, "values": _points(start, end, step, "0")})
            elif category == "pod_not_ready":
                for pod in PODS:
                    rows.append({"metric": {"namespace": pod["namespace"], "pod": pod["pod"], "condition": "false"}, "values": _points(start, end, step, "0")})
            elif category == "targets":
                rows.append({"metric": {"instance": "10.0.0.1:9100", "job": "node"}, "values": _points(start, end, step, "1")})
            elif category == "pg_up":
                rows.append({"metric": {"instance": "postgres:9187"}, "values": _points(start, end, step, "1")})
            elif category in {"pod_succeeded", "pod_pending", "pod_error", "oom", "container_creating", "workload_unavailable", "pod_unschedulable", "node_not_ready", "node_pressure", "pvc_failure"}:
                rows = []
            elif category in {"node_cpu", "disk"}:
                labels = {"instance": "10.0.0.1:9100"}
                if category == "disk":
                    labels["mountpoint"] = "/"
                rows.append({"metric": labels, "values": _points(start, end, step, "0.2")})
            elif category in {"network_traffic", "network_errors", "network_packets"}:
                rows.append({"metric": {"instance": "10.0.0.1:9100", "device": "eth0"}, "values": _points(start, end, step, "10")})
            elif category in {"pg_connections", "pg_max_connections", "pg_deadlocks"}:
                rows.append({"metric": {"instance": "postgres:9187"}, "values": _points(start, end, step, "1")})
            elif category:
                rows.append({"metric": {"namespace": "apps", "pod": "api-0", "container": "api"}, "values": _points(start, end, step, "0")})
            return httpx.Response(200, json=_matrix(rows))
        return handle

    async def make_engine(self, store, state, **kwargs):
        settings = self.settings(**kwargs)
        client = Prometheus(settings, httpx.MockTransport(self.handler(state)))
        self.addAsyncCleanup(client.close)
        collector = Collector(client)
        engine = Engine(settings, collector, store)
        return engine, collector

    def gap_incidents(self, store):
        return [item for item in store.list(100000) if item["anomaly"]["category"] == "telemetry_gap" and item["status"] == "open"]

    async def test_production_sequence_does_not_open_false_telemetry_gaps(self):
        store = Store("sqlite:///:memory:")
        store.open()
        self.addCleanup(store.close)
        historical = Anomaly("cpu_spike", "warning", {"namespace": "legacy", "pod": "old", "container": "app", "cluster": "aurowise"}, "Historical spike", {"recent": {"latest": 1}}, .8)
        store.reconcile([historical], {historical.fingerprint: {"source": "deterministic", "status": "historical"}}, START - 10_000, set())
        historical_id = store.list()[0]["id"]
        state = {"outage": False}
        clock = {"now": float(START)}
        engine, collector = await self.make_engine(store, state, lifecycle_epoch=START - 1)

        async def scan(kind, advance):
            clock["now"] += advance
            with patch("sentinel.engine.time.time", lambda: clock["now"]):
                result = await engine.run(kind)
            self.assertIn(result["status"], {"completed", "degraded"}, result)
            self.assertEqual(self.gap_incidents(store), [])
            return result

        await scan("full", 0)
        self.assertEqual(collector.query_steps.get("cpu"), 300)
        self.assertEqual(collector.query_steps.get("pod_not_ready"), 300)
        mixed = collector.cache["pod_not_ready"]
        self.assertTrue(mixed)
        await scan("condition", 60)
        self.assertEqual(collector.query_steps.get("pod_not_ready"), 60)
        self.assertEqual(collector.query_steps.get("identity"), 300)
        recent = next(iter(collector.cache["pod_not_ready"].values()))
        stamps = sorted(recent)
        self.assertTrue(any(b - a == 300 for a, b in zip(stamps, stamps[1:])))
        self.assertTrue(any(b - a == 60 for a, b in zip(stamps, stamps[1:])))
        for _ in range(4):
            await scan("condition", 60)
        await scan("telemetry", 60)
        await scan("trend", 60)
        await scan("full", 300)
        self.assertEqual(store.get(historical_id)["status"], "open")
        self.assertLessEqual(sum(len(points) for entries in collector.cache.values() for points in entries.values()), engine.s.max_cache_samples)

        restarted, restarted_collector = await self.make_engine(store, state, lifecycle_epoch=START - 1)
        engine = restarted
        collector = restarted_collector
        await scan("full", 60)
        await scan("condition", 60)
        self.assertEqual(store.get(historical_id)["id"], historical_id)
        self.assertEqual(store.get(historical_id)["status"], "open")
        self.assertEqual(self.gap_incidents(store), [])

        state["outage"] = True
        clock["now"] += 720
        with patch("sentinel.engine.time.time", lambda: clock["now"]):
            outage = await engine.run("full")
        self.assertIn(outage["status"], {"completed", "degraded"})
        opened = self.gap_incidents(store)
        self.assertTrue(opened)
        self.assertTrue(any(item["anomaly"]["resource"].get("metric_category") in {"identity", "cpu", "targets", "restarts"} for item in opened))

        state["outage"] = False
        await scan_allow_gaps(engine, clock, "full", 300)
        await scan_allow_gaps(engine, clock, "full", 300)
        recovered = [item for item in store.list(100000) if item["id"] in {row["id"] for row in opened}]
        self.assertTrue(all(item["status"] in {"open", "resolved"} for item in recovered))
        self.assertEqual(store.get(historical_id)["status"], "open")

    async def test_cache_budget_and_readiness_remain_enforced(self):
        store = Store("sqlite:///:memory:")
        store.open()
        self.addCleanup(store.close)
        state = {"outage": False}
        settings = self.settings(max_cache_samples=20, categories=("cpu", "identity"))
        client = Prometheus(settings, httpx.MockTransport(self.handler(state)))
        self.addAsyncCleanup(client.close)
        collector = Collector(client)
        result = await collector.collect(START)
        self.assertTrue(result.failures)
        self.assertTrue(any(reason in {"cache_budget_exceeded", "total_cache_budget_exceeded"} for reason in result.failures.values()))

        ready_settings = self.settings()
        ready_client = Prometheus(ready_settings, httpx.MockTransport(self.handler(state)))
        self.addAsyncCleanup(ready_client.close)
        app = create_app(ready_settings, collector=Collector(ready_client), store=store)
        with TestClient(app) as api:
            self.assertEqual(api.get("/ready").status_code, 503)
            headers = {"Authorization": "Bearer local-token"}
            self.assertEqual(api.post("/api/v1/analysis/run", headers=headers).status_code, 200)
            self.assertEqual(api.get("/ready").json(), {"status": "ready"})
            shadow = api.get("/api/v1/detectors/shadow", headers=headers).json()
            self.assertFalse(shadow["enabled"])
            self.assertEqual(api.get("/api/v1/metrics/status", headers=headers).json()["gaps"], [])


async def scan_allow_gaps(engine, clock, kind, advance):
    clock["now"] += advance
    with patch("sentinel.engine.time.time", lambda: clock["now"]):
        return await engine.run(kind)
