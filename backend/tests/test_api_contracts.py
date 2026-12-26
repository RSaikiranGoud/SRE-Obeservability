"""Record the existing FastAPI response contracts used by frontend adapters."""
import unittest
from fastapi.testclient import TestClient
from sentinel.config import Settings
from sentinel.models import Collection, Series
from sentinel.main import create_app


class FakeCollector:
    async def collect(self, now):
        points = [(now - i * 300, 0) for i in reversed(range(5))]
        return Collection(series={"pg_up": [Series({"instance": "pg"}, points)]})


class ApiContractTests(unittest.TestCase):
    def setUp(self):
        settings = Settings(
            database_url="sqlite:///:memory:",
            api_token="local-token",
            prometheus_url="https://metrics.test",
            scheduler_enabled=False,
        )
        self.client = TestClient(create_app(settings, collector=FakeCollector()))
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)
        self.headers = {"Authorization": "Bearer local-token"}

    def test_health_ready_and_scan_contracts(self):
        health = self.client.get("/health").json()
        self.assertEqual(health, {"status": "alive", "version": "0.2.14", "mode": "read_only"})
        run = self.client.post("/api/v1/analysis/run", headers=self.headers)
        self.assertEqual(run.status_code, 200, run.text)
        body = run.json()
        self.assertEqual(set(body), {"status", "detected", "retired_resources", "failures", "unavailable", "at"})
        self.assertIn(body["status"], {"completed", "degraded"})
        self.assertEqual(self.client.get("/ready").json(), {"status": "ready"})
        metrics = self.client.get("/api/v1/metrics/status", headers=self.headers).json()
        self.assertEqual(
            set(metrics),
            {
                "last_scan",
                "error",
                "failures",
                "gaps",
                "retired_resources",
                "interface_inventories",
                "unavailable",
                "baseline_days_requested",
                "resolution_seconds",
            },
        )

    def test_incident_uuid_lifecycle_and_investigation_provenance(self):
        self.client.post("/api/v1/analysis/run", headers=self.headers)
        anomalies = self.client.get("/api/v1/anomalies", headers=self.headers).json()
        self.assertEqual(set(anomalies), {"items", "total"})
        self.assertEqual(
            set(anomalies["items"][0]),
            {"category", "severity", "resource", "summary", "evidence", "confidence", "uncertainty", "fingerprint"},
        )
        items = self.client.get("/api/v1/incidents", headers=self.headers).json()["items"]
        incident = items[0]
        self.assertRegex(incident["id"], r"^[0-9a-f-]{36}$")
        self.assertEqual(incident["status"], "open")
        self.assertEqual(incident["diagnosis"]["executed_actions"], [])
        self.assertIn("supporting_evidence", incident["diagnosis"]["rca"])
        self.assertEqual(incident["diagnosis"]["rca"]["executed_actions"], [])
        detail = self.client.get("/api/v1/incidents/" + incident["id"], headers=self.headers).json()
        self.assertEqual(detail["id"], incident["id"])
        self.assertEqual(detail["history"][0]["event"], "detected")
        investigation = self.client.get(
            "/api/v1/incidents/" + incident["id"] + "/investigation",
            headers=self.headers,
        ).json()
        self.assertEqual(investigation["incident_id"], incident["id"])
        self.assertEqual(investigation["rca"]["diagnosis_status"], investigation["status"])
        self.assertEqual(investigation["diagnosis"]["executed_actions"], [])

    def test_investigate_rejects_unsupported_model_selection(self):
        self.client.post("/api/v1/analysis/run", headers=self.headers)
        incident = self.client.get("/api/v1/incidents", headers=self.headers).json()["items"][0]
        rejected = self.client.post(
            "/api/v1/incidents/" + incident["id"] + "/investigate",
            headers=self.headers,
            json={"provider": "openai"},
        )
        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(rejected.json()["detail"], "unsupported_investigation_request")

    def test_protected_routes_reject_missing_credentials(self):
        self.assertEqual(self.client.get("/api/v1/incidents").status_code, 401)
        self.assertEqual(self.client.post("/api/v1/analysis/run").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/datasources").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/intelligence/fixtures").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/intelligence").status_code, 401)
        self.assertEqual(self.client.post("/api/v1/datasources/sqlserver/test").status_code, 401)

    def test_datasource_and_fixture_contracts_keep_credentials_server_side(self):
        sources = self.client.get("/api/v1/datasources", headers=self.headers).json()
        self.assertEqual(sources["credentials"], "server_side_only")
        self.assertFalse(sources["customer_stack_required"])
        self.assertFalse(sources["tenant_isolation"])
        self.assertEqual(sources["environment"], "default")
        self.assertEqual([item["id"] for item in sources["items"]][0], "prometheus")
        self.assertNotIn("password", str(sources).lower())
        tested = self.client.post("/api/v1/datasources/sqlserver/test", headers=self.headers, json={})
        self.assertEqual(tested.status_code, 200, tested.text)
        self.assertFalse(tested.json()["fabricated"])
        self.assertEqual(tested.json()["credentials"], "server_side_only")
        rejected = self.client.post("/api/v1/datasources/sqlserver/test", headers=self.headers, json={"sql": "SELECT 1"})
        self.assertEqual(rejected.status_code, 400)
        intelligence = self.client.get("/api/v1/intelligence", headers=self.headers).json()
        self.assertEqual(intelligence["credentials"], "server_side_only")
        self.assertTrue(intelligence["read_only"])
        fixtures = self.client.get("/api/v1/intelligence/fixtures", headers=self.headers).json()
        self.assertEqual(fixtures["mode"], "fixture")
        self.assertTrue(fixtures["items"])
        for item in fixtures["items"]:
            for finding in item["findings"]:
                self.assertTrue(finding["read_only"])
                self.assertEqual(finding["executed_actions"], [])
        models = self.client.get("/api/v1/investigation/models", headers=self.headers).json()
        self.assertFalse(models["cursor_subscription_required"])
        self.assertEqual(models["fallback"], "deterministic")
