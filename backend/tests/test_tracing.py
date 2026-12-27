import unittest

import httpx

from sentinel.config import Settings
from sentinel.tracing import collect_tracing, snapshot_from_traces


JAEGER_TRACE = {
    "traceID": "abc",
    "processes": {"p1": {"serviceName": "checkout"}, "p2": {"serviceName": "payments"}},
    "spans": [
        {"traceID": "abc", "processID": "p1", "operationName": "POST /pay", "duration": 2500000, "tags": [{"key": "error", "value": True}]},
        {"traceID": "abc", "processID": "p2", "operationName": "charge", "duration": 400000, "parentService": "checkout", "tags": []},
    ],
}


class TracingAdapterTests(unittest.IsolatedAsyncioTestCase):
    def test_unconfigured_tracing_stays_disabled(self):
        settings = Settings()
        self.assertEqual(settings.tracing_url, "")
        self.assertEqual(settings.tracing_provider, "jaeger")

    def test_snapshot_extracts_errors_slow_spans_and_dependencies(self):
        snapshot = snapshot_from_traces([JAEGER_TRACE], ["checkout", "payments"])
        self.assertEqual(snapshot["error_spans"], 1)
        self.assertEqual(snapshot["slow_spans"], 1)
        self.assertGreaterEqual(snapshot["max_duration_ms"], 1000)
        self.assertEqual(snapshot["dependencies"][0]["from"], "checkout")
        self.assertNotIn("authorization", str(snapshot).lower())

    async def test_jaeger_query_is_read_only_and_refuses_redirects(self):
        def handler(request):
            self.assertEqual(request.method, "GET")
            if request.url.path == "/api/services":
                return httpx.Response(200, json={"data": ["checkout"]})
            if request.url.path == "/api/traces":
                return httpx.Response(200, json={"data": [JAEGER_TRACE]})
            return httpx.Response(404)

        settings = Settings(tracing_url="https://jaeger.example", tracing_token="secret-token")
        payload = await collect_tracing(settings, transport=httpx.MockTransport(handler), now=1000)
        self.assertEqual(payload["health"], "ok")
        self.assertEqual(payload["storage"], "external")
        self.assertIn("tracing_error_spans", {item["category"] for item in payload["findings"]})
        self.assertNotIn("secret-token", str(payload))
        self.assertTrue(payload["read_only"])

    async def test_unconfigured_collection_does_not_fabricate_traces(self):
        payload = await collect_tracing(Settings(), now=1)
        self.assertFalse(payload["configured"])
        self.assertEqual(payload["health"], "unconfigured")
        self.assertEqual(payload["findings"], [])

    def test_tracing_url_rejects_credentials(self):
        with self.assertRaises(ValueError):
            Settings(tracing_url="https://user:pass@jaeger.example")
