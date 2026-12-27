import asyncio
import math
import os
import unittest
import httpx
from sentinel.config import Settings
from sentinel.detectors import Detector
from sentinel.models import Collection, Series
from sentinel.prometheus import Collector, Prometheus, compact_points, incremental_compact

NOW = 1800000000
RESOLUTION = 300
BASELINE = 1800
SERIES = 183
LABELS = {"namespace": "demo", "pod": "api-1", "container": "api"}
EXTENDED_REGRESSION = os.environ.get("SENTINEL_EXTENDED_REGRESSION") == "1"
EXTENDED_SKIP = "extended cache-compaction regression; set SENTINEL_EXTENDED_REGRESSION=1"


def matrix(series_count, start, end, step, value="0.1"):
    result = []
    for index in range(series_count):
        values = []
        ts = start
        while ts <= end + 1e-9:
            values.append([ts, value])
            ts += step
        result.append({"metric": {"namespace": "demo", "pod": f"p{index}", "container": "api"}, "values": values})
    return {"status": "success", "data": {"resultType": "matrix", "result": result}}


class CompactPointsTests(unittest.TestCase):
    def test_recent_keeps_300s_and_historical_compacts_to_baseline(self):
        cutoff = NOW - 7 * 86400
        points = {NOW - i * RESOLUTION: float(i) for i in range(0, 7 * 288 + 1)}
        compacted = compact_points(points, NOW, cutoff, RESOLUTION, BASELINE, True)
        recent = [ts for ts in compacted if ts >= NOW - 86400]
        historical = [ts for ts in compacted if ts < NOW - 86400]
        self.assertTrue(recent)
        self.assertTrue(all((NOW - ts) % RESOLUTION == 0 for ts in recent))
        self.assertGreaterEqual(min(recent), NOW - 86400)
        self.assertTrue(historical)
        self.assertTrue(all(ts % BASELINE == 0 for ts in historical))
        self.assertLess(max(historical), NOW - 86400)
        self.assertEqual(compacted, compact_points(compacted, NOW, cutoff, RESOLUTION, BASELINE, True))
        advanced = dict(compacted)
        advanced[NOW + RESOLUTION] = 9.0
        self.assertEqual(
            incremental_compact(advanced, NOW + RESOLUTION, NOW + RESOLUTION - 7 * 86400, NOW, RESOLUTION, BASELINE, True),
            compact_points(advanced, NOW + RESOLUTION, NOW + RESOLUTION - 7 * 86400, RESOLUTION, BASELINE, True),
        )

    def test_retention_boundary_duplicates_and_sparse_gaps(self):
        cutoff = NOW - 7 * 86400
        points = {
            cutoff - RESOLUTION: 1.0,
            cutoff: 2.0,
            cutoff + 120: 3.0,
            NOW - 86400: 4.0,
            NOW - 86400 + 40: 5.0,
            NOW: 6.0,
            NOW + RESOLUTION: 7.0,
            NOW - 3 * RESOLUTION: math.nan,
        }
        compacted = compact_points(points, NOW, cutoff, RESOLUTION, BASELINE, True)
        self.assertNotIn(cutoff - RESOLUTION, compacted)
        self.assertNotIn(NOW + RESOLUTION, compacted)
        self.assertEqual(compacted[cutoff], 2.0)
        self.assertEqual(compacted[NOW - 86400], 4.0)
        self.assertEqual(compacted[NOW], 6.0)
        self.assertNotIn(NOW - 3 * RESOLUTION, compacted)
        sparse = compact_points({cutoff: 1.0, NOW: 2.0}, NOW, cutoff, RESOLUTION, BASELINE, True)
        self.assertEqual(sorted(sparse), [cutoff, NOW])

    def test_non_historical_only_evicts_and_aligns(self):
        cutoff = NOW - 3600
        compacted = compact_points({cutoff - 300: 1.0, cutoff: 2.0, NOW: 3.0}, NOW, cutoff, RESOLUTION, BASELINE, False)
        self.assertEqual(compacted, {cutoff: 2.0, NOW: 3.0})


class CollectorCompactionTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        # IsolatedAsyncioTestCase enables asyncio debug, which logs every mock
        # fetch that exceeds 100ms. Keep coverage; drop the slow-callback noise.
        asyncio.get_running_loop().slow_callback_duration = 60

    async def make(self, handler, **kwargs):
        settings = Settings(prometheus_url="https://metrics.test", query_retries=0, categories=("cpu", "memory"), **kwargs)
        client = Prometheus(settings, httpx.MockTransport(handler))
        self.addAsyncCleanup(client.close)
        return client

    def cache_samples(self, collector):
        return {category: sum(len(points) for points in collector.cache.get(category, {}).values()) for category in collector.cache}

    async def test_incremental_mixed_resolution_fetch_after_stale_success(self):
        steps = []

        def handler(req):
            steps.append(int(float(req.url.params["step"])))
            start = float(req.url.params["start"])
            end = float(req.url.params["end"])
            step = float(req.url.params["step"])
            return httpx.Response(200, json=matrix(1, start, end, step))

        client = await self.make(handler)
        collector = Collector(client)
        collector.last_success["cpu"] = NOW - 2 * 86400
        collector.last_success["memory"] = NOW - 2 * 86400
        await collector.collect(NOW)
        self.assertEqual(set(steps), {300, 1800})

    @unittest.skipUnless(EXTENDED_REGRESSION, EXTENDED_SKIP)
    async def test_fourteen_day_incremental_scans_respect_budgets(self):
        def handler(req):
            start = float(req.url.params["start"])
            end = float(req.url.params["end"])
            step = float(req.url.params["step"])
            return httpx.Response(200, json=matrix(SERIES, start, end, step))

        client = await self.make(handler, max_cache_samples=1000000)
        collector = Collector(client)
        start = NOW
        scans = 14 * 288
        peak_category = 0
        peak_total = 0
        for index in range(scans + 1):
            now = start + index * RESOLUTION
            result = await collector.collect(now)
            self.assertEqual(result.failures, {})
            if index % 288 == 0 or index == scans:
                counts = self.cache_samples(collector)
                peak_category = max(peak_category, max(counts.values(), default=0))
                peak_total = max(peak_total, sum(counts.values()))
                self.assertLessEqual(max(counts.values(), default=0), client.settings.max_samples)
                self.assertLessEqual(sum(counts.values()), client.settings.max_cache_samples)
                for rows in collector.cache.values():
                    self.assertEqual(len(rows), SERIES)
                    for points in rows.values():
                        recent = [ts for ts in points if ts >= now - 86400]
                        historical = [ts for ts in points if ts < now - 86400]
                        self.assertTrue(all(ts % RESOLUTION == 0 for ts in recent))
                        cutoff = now - 7 * 86400
                        self.assertTrue(all(ts >= cutoff and ts % BASELINE == 0 for ts in historical))
        final = self.cache_samples(collector)
        self.assertLessEqual(peak_category, 183 * 600)
        self.assertLess(peak_category, 250000)
        self.assertLess(peak_total, 500000)
        self.test_fourteen_day_metrics = {
            "scans": scans + 1,
            "series_per_category": SERIES,
            "final_samples": final,
            "peak_category_samples": peak_category,
            "peak_total_samples": peak_total,
        }
        print("CACHE_COMPACTION_14D", self.test_fourteen_day_metrics)

    @unittest.skipUnless(EXTENDED_REGRESSION, EXTENDED_SKIP)
    async def test_original_79_hour_failure_scenario_stays_within_budget(self):
        def handler(req):
            start = float(req.url.params["start"])
            end = float(req.url.params["end"])
            step = float(req.url.params["step"])
            return httpx.Response(200, json=matrix(SERIES, start, end, step))

        densified = SERIES * (576 + 240 * (80 / 24))
        self.assertGreater(densified, 250000)

        client = await self.make(handler, max_cache_samples=1000000)
        collector = Collector(client)
        failure_at = NOW + 80 * 3600
        scans = int((failure_at - NOW) / RESOLUTION)
        for index in range(scans + 1):
            result = await collector.collect(NOW + index * RESOLUTION)
            self.assertEqual(result.failures, {})
        counts = self.cache_samples(collector)
        self.assertLessEqual(max(counts.values()), 250000)
        self.assertLessEqual(sum(counts.values()), 1000000)
        print("CACHE_COMPACTION_79H", {"uncompacted_cpu_or_memory_samples": round(densified), "compacted_samples": counts})

    async def test_recovery_from_already_densified_over_budget_cache(self):
        def handler(req):
            start = float(req.url.params["start"])
            end = float(req.url.params["end"])
            step = float(req.url.params["step"])
            return httpx.Response(200, json=matrix(SERIES, start, end, step))

        client = await self.make(handler, max_cache_samples=1000000)
        collector = Collector(client)
        densified = {}
        for index in range(SERIES):
            key = (("container", "api"), ("namespace", "demo"), ("pod", f"p{index}"))
            densified[key] = {NOW - i * RESOLUTION: 0.1 for i in range(0, 7 * 288 + 1)}
        collector.cache["cpu"] = densified
        collector.cache["memory"] = {key: dict(points) for key, points in densified.items()}
        collector.last_success["cpu"] = NOW - RESOLUTION
        collector.last_success["memory"] = NOW - RESOLUTION
        before = sum(len(points) for points in densified.values())
        self.assertGreater(before, 250000)
        result = await collector.collect(NOW)
        self.assertEqual(result.failures, {})
        after = self.cache_samples(collector)
        self.assertLessEqual(after["cpu"], 250000)
        self.assertLessEqual(after["memory"], 250000)
        self.assertLess(after["cpu"], before)
        print("CACHE_COMPACTION_RECOVERY", {"before_samples_per_category": before, "after": after})

    async def test_compacted_baseline_preserves_cpu_spike_and_periodic_suppression(self):
        def mixed(fn):
            cutoff = NOW - 7 * 86400
            points = {}
            ts = cutoff
            while ts < NOW - 86400:
                points[ts] = fn(int((NOW - ts) / RESOLUTION))
                ts += BASELINE
            ts = NOW - 86400
            while ts <= NOW:
                points[ts] = fn(int((NOW - ts) / RESOLUTION))
                ts += RESOLUTION
            return Series(LABELS, sorted(points.items()))

        spike = {"cpu": [mixed(lambda i: 2 if i <= 3 else .1)]}
        periodic = {"cpu": [mixed(lambda i: 2 if i % 288 < 12 else .1)]}
        found = {a.category for a in Detector(Settings()).detect(Collection(series=spike), NOW)}
        suppressed = {a.category for a in Detector(Settings()).detect(Collection(series=periodic), NOW)}
        self.assertIn("cpu_spike", found)
        self.assertNotIn("cpu_spike", suppressed)
