import unittest
import httpx
from fastapi.testclient import TestClient

from sentinel.config import Settings
from sentinel.main import create_app
from sentinel.models import Collection
from sentinel.prometheus import Prometheus
from sentinel.telemetry_query import CATALOGUE, validate_request


class FakeCollector:
    def __init__(self, client):
        self.client = client

    async def collect(self, now):
        return Collection()


def matrix_response():
    return {
        "status": "success",
        "data": {
            "resultType": "matrix",
            "result": [{"metric": {"instance": "node-a"}, "values": [[1700000000, "12.5"], [1700000030, "13.0"]]}],
        },
    }


class TelemetryQueryTests(unittest.TestCase):
    def settings(self, **kwargs):
        values = dict(
            database_url="sqlite:///:memory:",
            api_token="local-token",
            prometheus_url="https://metrics.test",
            thanos_url="https://thanos.test",
            telemetry_query_enabled=True,
            scheduler_enabled=False,
            cluster="aurowise",
        )
        values.update(kwargs)
        return Settings(**values)

    def client(self, settings, handler):
        prometheus = Prometheus(settings, transport=httpx.MockTransport(handler))
        app = create_app(settings, collector=FakeCollector(prometheus))
        client = TestClient(app)
        client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        self.addCleanup(lambda: None)
        return client

    def test_catalogue_hides_promql_and_credentials(self):
        settings = self.settings()
        client = self.client(settings, lambda request: httpx.Response(200, json=matrix_response()))
        payload = client.get("/api/v1/telemetry/catalogue", headers={"Authorization": "Bearer local-token"}).json()
        encoded = str(payload)
        self.assertNotIn("node_cpu_seconds_total", encoded)
        self.assertNotIn("https://metrics.test", encoded)
        self.assertTrue(payload["enabled"])
        self.assertEqual(payload["environment"], "aurowise")
        query_ids = {item["id"] for item in payload["queries"]}
        self.assertTrue({"node-cpu", "node-memory", "node-disk", "node-network", "pod-restarts", "workload-unavailable"} <= query_ids)
        self.assertEqual(payload["panel_map"]["cpu-trend"], "node-cpu")
        self.assertEqual(payload["panel_map"]["restarts-table"], "pod-restarts")
        self.assertEqual(
            CATALOGUE["workload-unavailable"]["query"],
            "sum(kube_deployment_status_replicas_unavailable)",
        )

    def test_range_query_uses_server_catalogue(self):
        seen = []

        def handler(request):
            seen.append(str(request.url))
            return httpx.Response(200, json=matrix_response())

        client = self.client(self.settings(), handler)
        response = client.get(
            "/api/v1/telemetry/query?id=cpu&source=prometheus&mode=range&start=1700000000&end=1700003600&step=30",
            headers={"Authorization": "Bearer local-token"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["data"]["result"][0]["metric"]["instance"], "node-a")
        self.assertTrue(any("metrics.test" in url and "query_range" in url for url in seen))

    def test_client_promql_and_foreign_environment_are_rejected(self):
        settings = self.settings()
        with self.assertRaises(ValueError):
            validate_request(settings, {"id": "cpu", "query": "up"})
        with self.assertRaises(ValueError):
            validate_request(settings, {"id": "cpu", "environment": "prod-eu-01", "start": "1700000000", "end": "1700003600", "step": "30"})
        client = self.client(settings, lambda request: httpx.Response(200, json=matrix_response()))
        rejected = client.get(
            "/api/v1/telemetry/query?id=cpu&query=up&start=1700000000&end=1700003600&step=30",
            headers={"Authorization": "Bearer local-token"},
        )
        self.assertEqual(rejected.status_code, 400)

    def test_disabled_flag_and_unconfigured_thanos_fail_closed(self):
        disabled = self.client(self.settings(telemetry_query_enabled=False), lambda request: httpx.Response(500))
        response = disabled.get(
            "/api/v1/telemetry/query?id=cpu&start=1700000000&end=1700003600&step=30",
            headers={"Authorization": "Bearer local-token"},
        )
        self.assertEqual(response.status_code, 503)
        missing = self.client(self.settings(thanos_url=""), lambda request: httpx.Response(200, json=matrix_response()))
        thanos = missing.get(
            "/api/v1/telemetry/query?id=cpu&source=thanos&start=1700000000&end=1700003600&step=30",
            headers={"Authorization": "Bearer local-token"},
        )
        self.assertEqual(thanos.status_code, 400)

    def test_empty_result_is_labelled_empty(self):
        def handler(request):
            return httpx.Response(200, json={"status": "success", "data": {"resultType": "matrix", "result": []}})

        client = self.client(self.settings(), handler)
        response = client.get(
            "/api/v1/telemetry/query?id=cpu&start=1700000000&end=1700003600&step=30",
            headers={"Authorization": "Bearer local-token"},
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["status"], "empty")
