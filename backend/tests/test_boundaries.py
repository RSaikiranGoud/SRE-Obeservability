import json
import unittest
from unittest.mock import AsyncMock, patch
import httpx
from sentinel.config import Settings
from sentinel.history import inspect_window
from sentinel.kubernetes import KubernetesEvidence
from sentinel.models import Anomaly, Collection, Series
from sentinel.prometheus import Prometheus, Collector, QueryError


class BoundaryTests(unittest.IsolatedAsyncioTestCase):
    async def test_history_skips_unavailable_30d(self):
        client = AsyncMock()
        client.settings = Settings()
        client.instant.return_value = []
        result = await inspect_window(client, "cpu", "30d", 1800000000)
        self.assertEqual(result["status"], "boundary_data_unavailable")
        client.range.assert_not_called()

    async def test_history_uses_metric_specific_probe(self):
        client = AsyncMock(); client.settings = Settings()
        client.instant.return_value = [Series({}, [(1, 1)])]
        client.range.return_value = [Series({}, [(1, 1), (2, 2)])]
        result = await inspect_window(client, "memory", "24h", 1800000000)
        self.assertEqual(result["status"], "observed")
        self.assertFalse(result["continuous_retention_proven"])
        self.assertIn("container_memory_working_set_bytes", client.instant.call_args.args[0])

    async def test_kubernetes_correlates_without_messages(self):
        adapter = KubernetesEvidence(Settings(kubernetes_url="https://kube.test", collect_log_signals=True))
        event = {"reason": "BackOff", "lastTimestamp": "2027-01-15T08:00:00Z", "count": 2, "message": "SECRET=private-event-text"}
        # NOW = 1800000000 = 2027-01-15T08:00:00Z.
        adapter.get = AsyncMock(side_effect=[json.dumps({"spec": {"containers": [{"name": "app", "image": "demo:v1"}]}, "status": {"containerStatuses": [{"name": "app", "ready": False, "restartCount": 3}]}}).encode(), json.dumps({"items": [event]}).encode(), b"2027-01-15T08:00:00Z timeout SECRET=private-log-text"])
        anomaly = Anomaly("pod_error", "critical", {"namespace": "demo", "pod": "api"}, "x", {})
        result = await adapter.correlate(anomaly, 1800000000)
        self.assertEqual(result["event_counts_last_hour"], {"BackOff": 2})
        self.assertEqual(result["log_signal_counts"]["timeout"], 1)
        self.assertNotIn("private-event-text", json.dumps(result))
        self.assertNotIn("private-log-text", json.dumps(result))

    async def test_kubernetes_failure_is_explicit(self):
        adapter = KubernetesEvidence(Settings(kubernetes_url="https://kube.test"))
        adapter.get = AsyncMock(side_effect=OSError("sensitive-file-path"))
        result = await adapter.correlate(Anomaly("pod_error", "critical", {"namespace": "demo", "pod": "api"}, "x", {}), 1800000000)
        self.assertEqual(result, {"error": "kubernetes_evidence_unavailable"})

    async def test_retry_transient_only(self):
        count = 0
        def handler(req):
            nonlocal count
            count += 1
            return httpx.Response(503 if count == 1 else 200, json={"status": "success", "data": {"resultType": "vector", "result": []}})
        client = Prometheus(Settings(prometheus_url="https://test", query_retries=1), httpx.MockTransport(handler))
        self.addAsyncCleanup(client.close)
        await client.instant("up")
        self.assertEqual(count, 2)

    async def test_no_retry_on_unauthorized(self):
        count = 0
        def handler(req):
            nonlocal count
            count += 1
            return httpx.Response(401)
        client = Prometheus(Settings(prometheus_url="https://test", query_retries=2), httpx.MockTransport(handler))
        self.addAsyncCleanup(client.close)
        with self.assertRaisesRegex(QueryError, "http_401"):
            await client.instant("up")
        self.assertEqual(count, 1)

    async def test_total_cache_budget(self):
        def handler(req):
            return httpx.Response(200, json={"status": "success", "data": {"resultType": "matrix", "result": [{"metric": {}, "values": [[1800000000, "1"]]}]}})
        client = Prometheus(Settings(prometheus_url="https://test", categories=("cpu", "memory"), max_cache_samples=1), httpx.MockTransport(handler))
        self.addAsyncCleanup(client.close)
        result = await Collector(client).collect(1800000000)
        self.assertEqual(len(result.failures), 1)
        self.assertIn("total_cache_budget_exceeded", result.failures.values())
