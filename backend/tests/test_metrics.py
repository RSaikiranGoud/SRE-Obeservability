import unittest

from fastapi.testclient import TestClient

from sentinel.config import Settings
from sentinel.main import create_app
from sentinel.models import Collection, Series


class FakeCollector:
    cache = {"cpu": []}

    async def collect(self, now):
        points = [(now - i * 300, 1) for i in reversed(range(5))]
        return Collection(series={"pg_up": [Series({"instance": "pg"}, points)]})


class MetricsTests(unittest.TestCase):
    def test_metrics_are_public_and_omit_secrets(self):
        settings = Settings(
            database_url="sqlite:///:memory:",
            api_token="local-token",
            prometheus_url="https://metrics.test",
            scheduler_enabled=False,
            sqlserver_password="secret-password",
        )
        client = TestClient(create_app(settings, collector=FakeCollector()))
        client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        response = client.get("/metrics")
        self.assertEqual(response.status_code, 200)
        body = response.text
        self.assertIn("sentinel_scan_success", body)
        self.assertIn("sentinel_database_up 1", body)
        self.assertIn('sentinel_datasource_configured{source="postgresql"}', body)
        self.assertNotIn("secret-password", body)
        self.assertNotIn("local-token", body)
