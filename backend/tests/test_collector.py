import json
import unittest
import httpx
from sentinel.config import Settings
from sentinel.prometheus import Prometheus, Collector, QueryError, QUERIES


def response(points=None, labels=None):
    return {"status": "success", "data": {"resultType": "matrix", "result": [] if points is None else [{"metric": labels or {"pod": "demo"}, "values": points}]}}


class CollectorTests(unittest.IsolatedAsyncioTestCase):
    async def make(self, handler, **kwargs):
        client = Prometheus(Settings(prometheus_url="https://metrics.test", query_retries=0, **kwargs), httpx.MockTransport(handler))
        self.addAsyncCleanup(client.close)
        return client

    async def test_range_chunking_and_sorting(self):
        requests = []
        def handler(req):
            requests.append(req)
            start = float(req.url.params["start"])
            return httpx.Response(200, json=response([[start, "1"], [start, "1"]]))
        client = await self.make(handler)
        rows = await client.range("up", 0, 1200600, 300)
        self.assertEqual(len(requests), 3)
        self.assertEqual(len(rows[0].points), 3)

    async def test_incremental_baseline(self):
        starts = []
        def handler(req):
            starts.append(float(req.url.params["start"]))
            return httpx.Response(200, json=response([[float(req.url.params["end"]), ".1"]]))
        client = await self.make(handler, categories=("cpu",))
        collector = Collector(client)
        await collector.collect(1800000000)
        await collector.collect(1800000300)
        self.assertEqual(starts[0], 1800000000 - 7*86400)
        self.assertEqual(starts[-1], 1800000000 - 600)

    async def test_baseline_and_auxiliary_retention_budgets(self):
        requests = []
        def handler(req):
            requests.append(dict(req.url.params))
            return httpx.Response(200, json=response())
        client = await self.make(handler, categories=("cpu", "memory_cache", "identity"))
        collector = Collector(client)
        await collector.collect(1800000000)
        cpu = [r for r in requests if r["query"] == collector.query("cpu")]
        self.assertEqual({int(r["step"]) for r in cpu}, {300, 1800})
        cache = next(r for r in requests if r["query"] == collector.query("memory_cache"))
        identity = next(r for r in requests if r["query"] == collector.query("identity"))
        self.assertEqual(float(cache["end"])-float(cache["start"]), 3600)
        self.assertEqual(float(identity["end"])-float(identity["start"]), 86400)

    async def test_timeout_records_failure(self):
        def handler(req):
            raise httpx.ReadTimeout("sensitive endpoint", request=req)
        client = await self.make(handler, categories=("cpu",))
        result = await Collector(client).collect(1800000000)
        self.assertEqual(result.failures, {"cpu": "transport_unavailable"})

    async def test_nan_is_gap_not_zero(self):
        client = await self.make(lambda req: httpx.Response(200, json=response([[1800000000, "NaN"]])), categories=("cpu",))
        output = await Collector(client).collect(1800000000)
        self.assertTrue(output.gaps)
        self.assertEqual(output.series["cpu"][0].points, []) if output.series["cpu"] else None

    async def test_body_limit(self):
        client = await self.make(lambda req: httpx.Response(200, content=b"x"*100), max_response_bytes=10)
        with self.assertRaisesRegex(QueryError, "response_byte_budget"):
            await client.instant("up")

    async def test_series_limit(self):
        data = response([[1, "1"]])
        data["data"]["result"] *= 2
        client = await self.make(lambda req: httpx.Response(200, json=data), max_series=1)
        with self.assertRaisesRegex(QueryError, "series_budget"):
            await client.instant("up")

    async def test_sample_limit(self):
        client = await self.make(lambda req: httpx.Response(200, json=response([[1, "1"], [2, "2"]])), max_samples=1)
        with self.assertRaisesRegex(QueryError, "sample_budget"):
            await client.instant("up")

    async def test_auth_and_no_redirect(self):
        seen = []
        def handler(req):
            seen.append(req)
            return httpx.Response(302, headers={"location": "https://other.test"})
        client = await self.make(handler, prometheus_token="private-token")
        with self.assertRaisesRegex(QueryError, "http_302"):
            await client.instant("up")
        self.assertEqual(len(seen), 1)
        self.assertEqual(seen[0].headers["authorization"], "Bearer private-token")

    async def test_partial_response_rejected(self):
        data = response([[1, "1"]]); data["warnings"] = ["partial response"]
        client = await self.make(lambda req: httpx.Response(200, json=data))
        with self.assertRaisesRegex(QueryError, "partial"):
            await client.instant("up")

    async def test_retention_not_assumed(self):
        def handler(req):
            if req.url.path.endswith("query"):
                return httpx.Response(200, json={"status": "success", "data": {"resultType": "vector", "result": []}})
            return httpx.Response(404)
        client = await self.make(handler)
        report = await Collector(client).discover(1800000000)
        self.assertEqual(report["retention"], "unknown")
        self.assertFalse(report["history"]["7d"]["available"])

    async def test_filter_existing_and_bare_selectors(self):
        client = await self.make(lambda req: httpx.Response(200), metric_filter='cluster="lab"')
        collector = Collector(client)
        self.assertEqual(collector.query("targets"), 'up{cluster="lab"}')
        self.assertIn('container!="POD",cluster="lab"}', collector.query("cpu"))
        self.assertNotIn('}{', collector.query("cpu"))

    async def test_counter_queries_use_reset_aware_functions(self):
        self.assertIn("rate(", QUERIES["cpu"])
        self.assertIn("increase(", QUERIES["restarts"])
        self.assertIn('phase="Succeeded"', QUERIES["pod_succeeded"])
        self.assertIn("max by (namespace,deployment)", QUERIES["workload_unavailable"])
        self.assertNotIn("kube-state-metrics", QUERIES["workload_unavailable"])

    async def test_condition_scan_does_not_query_historical_cpu(self):
        queries = []
        def handler(req):
            queries.append(req.url.params.get("query", ""))
            return httpx.Response(200, json=response([[1800000000, "1"]], {"namespace": "demo", "pod": "api"}))
        from sentinel.prometheus import CONDITION_SCAN_CATEGORIES
        client = await self.make(handler)
        await Collector(client).collect(1800000000, categories=CONDITION_SCAN_CATEGORIES)
        self.assertTrue(queries)
        self.assertFalse(any("container_cpu_usage_seconds_total" in query for query in queries))
        self.assertTrue(any("kube_pod_container_status_waiting_reason" in query for query in queries))

    async def test_concurrency_bound(self):
        import asyncio
        active = peak = 0
        async def handler(req):
            nonlocal active, peak
            active += 1; peak = max(peak, active)
            await asyncio.sleep(.01)
            active -= 1
            return httpx.Response(200, json=response())
        client = await self.make(handler, concurrency=2)
        await asyncio.gather(*(client.instant("up") for _ in range(8)))
        self.assertEqual(peak, 2)
