import json
import unittest

import httpx
from fastapi.testclient import TestClient

from sentinel.config import Settings
from sentinel.copilot_tools import plan_tools as planned
from sentinel.jira import api_base, configured, preview_ticket, test_connection
from sentinel.main import create_app
from sentinel.models import Collection, Series
from sentinel.storage import Store


class FakeCollector:
    async def collect(self, now):
        points = [(now - i * 300, 0) for i in reversed(range(5))]
        return Collection(series={"pg_up": [Series({"instance": "pg"}, points)]})


class CopilotJiraTests(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(
            database_url="sqlite:///:memory:",
            api_token="local-token",
            prometheus_url="https://metrics.test",
            scheduler_enabled=False,
            telemetry_query_enabled=False,
        )
        self.store = Store(self.settings.database_url)
        self.client = TestClient(create_app(self.settings, collector=FakeCollector(), store=self.store))
        self.client.__enter__()
        self.addCleanup(self.client.__exit__, None, None, None)
        self.headers = {"Authorization": "Bearer local-token", "X-Sentinel-User": "operator-1", "X-Sentinel-Role": "Operator"}

    def test_planner_selects_bounded_tools(self):
        tools = planned("Which pods have restarted recently?")
        self.assertIn("pod_restarts", tools)
        self.assertNotIn("shell", tools)

    def test_jira_unconfigured_and_preview_requires_incident_evidence(self):
        self.assertFalse(configured(self.settings))
        status = self.client.get("/api/v1/integrations/jira", headers=self.headers).json()
        self.assertEqual(status["status"], "not_configured")
        self.assertNotIn("token", json.dumps(status).lower())
        created = self.client.post("/api/v1/copilot/conversations", headers=self.headers, json={"title": "Estate"})
        self.assertEqual(created.status_code, 200, created.text)
        conversation_id = created.json()["id"]
        answer = self.client.post(
            f"/api/v1/copilot/conversations/{conversation_id}/messages",
            headers=self.headers,
            json={"question": "Show active incidents and anomalies.", "provider": "deterministic"},
        )
        self.assertEqual(answer.status_code, 200, answer.text)
        payload = answer.json()["answer"]
        self.assertEqual(payload["status"], "DETERMINISTIC")
        self.assertEqual(payload["executed_actions"], [])
        self.assertIn("open incidents", " ".join(payload["observed_facts"]).lower())

    def test_selected_unavailable_model_is_not_substituted(self):
        created = self.client.post("/api/v1/copilot/conversations", headers=self.headers, json={}).json()
        answer = self.client.post(
            f"/api/v1/copilot/conversations/{created['id']}/messages",
            headers=self.headers,
            json={"question": "Summarise the current Kubernetes estate health.", "provider": "grok", "model": "grok-4.7"},
        )
        self.assertEqual(answer.status_code, 200, answer.text)
        payload = answer.json()["answer"]
        self.assertEqual(payload["status"], "MODEL UNAVAILABLE")
        self.assertEqual(payload["provider"], "grok")
        self.assertEqual(payload["model_name"], "grok-4.7")

    def test_conversation_ownership_and_jira_confirmation(self):
        created = self.client.post("/api/v1/copilot/conversations", headers=self.headers, json={"title": "Mine"}).json()
        other = {"Authorization": "Bearer local-token", "X-Sentinel-User": "viewer-2", "X-Sentinel-Role": "Viewer"}
        denied = self.client.get(f"/api/v1/copilot/conversations/{created['id']}", headers=other)
        self.assertEqual(denied.status_code, 404)
        missing = self.client.post(
            "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/jira/create",
            headers=self.headers,
            json={"confirm": True},
        )
        self.assertIn(missing.status_code, {404, 503})
        unconfirmed = self.client.post(
            "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/jira/create",
            headers=self.headers,
            json={"confirm": False},
        )
        self.assertEqual(unconfirmed.status_code, 400)

    def test_jira_connection_test_fails_closed_without_credentials(self):
        result = test_connection(self.settings)
        self.assertFalse(result["ok"])
        self.assertEqual(result["status"], "not_configured")

    def test_scoped_token_routes_through_atlassian_api_gateway(self):
        settings = Settings(
            jira_url="https://lednexora.atlassian.net",
            jira_email="operator@example.test",
            jira_token="scoped-token",
            jira_cloud_id="dbac9222-049a-4c2d-abe5-55ca02a1ea21",
            jira_project="AS",
            jira_issue_type="Task",
        )
        seen = []

        def handler(request):
            seen.append(str(request.url))
            path = request.url.path
            if path.endswith("/myself"):
                return httpx.Response(200, json={"displayName": "Sentinel Operator"})
            if path.endswith("/project/search"):
                return httpx.Response(200, json={"values": [{"id": "10100", "key": "AS", "name": "Aurowise-Sentinal"}]})
            if path.endswith("/issuetypes"):
                return httpx.Response(200, json={"issueTypes": [{"id": "10001", "name": "Task"}]})
            if path.endswith("/mypermissions"):
                return httpx.Response(200, json={"permissions": {"BROWSE_PROJECTS": {"havePermission": True}, "CREATE_ISSUES": {"havePermission": True}}})
            return httpx.Response(404, json={"error": "unexpected"})

        transport = httpx.MockTransport(handler)
        self.assertEqual(api_base(settings, transport), "https://api.atlassian.com/ex/jira/dbac9222-049a-4c2d-abe5-55ca02a1ea21")
        result = test_connection(settings, transport)
        self.assertTrue(result["ok"])
        self.assertEqual(result["api_routing"], "scoped_token")
        self.assertTrue(result["project_found"])
        self.assertTrue(result["issue_type_found"])
        self.assertTrue(result["permissions"]["CREATE_ISSUES"])
        self.assertTrue(all("api.atlassian.com/ex/jira/dbac9222-049a-4c2d-abe5-55ca02a1ea21" in url for url in seen))
        self.assertFalse(any("lednexora.atlassian.net/rest/" in url for url in seen))
        self.assertNotIn("scoped-token", json.dumps(result))

    def test_preview_uses_incident_fields(self):
        preview = preview_ticket(
            self.settings,
            {"id": "3fa85f64-5717-4562-b3fc-2c963f66afa6", "status": "open", "anomaly": {"summary": "Kafka lag", "severity": "critical", "category": "kafka_missing_consumers", "resource": {"group": "orders"}}},
            {"rca": {"most_likely_root_cause": "missing consumers", "diagnosis_status": "confirmed", "confidence": 0.86, "recommended_actions": ["Inspect consumer group"]} },
        )
        self.assertIn("3fa85f64-5717-4562-b3fc-2c963f66afa6", preview["description"])
        self.assertIn("Executive summary", preview["description"])
        self.assertEqual(preview["description_adf"]["type"], "doc")
        self.assertTrue(any(item.get("type") == "heading" for item in preview["description_adf"]["content"]))
        self.assertTrue(preview["requires_confirmation"])
        self.assertTrue(preview["editable"])
        self.assertFalse(preview["auto_create"])

    def test_catalogue_keeps_deterministic_and_configured_models_visible(self):
        models = self.client.get("/api/v1/copilot/models", headers=self.headers).json()
        ids = [item["id"] for item in models["models"]]
        self.assertEqual(ids[0], "deterministic")
        self.assertIn("grok-4.7", ids)
        grok = next(item for item in models["models"] if item["id"] == "grok-4.7")
        self.assertFalse(grok["available"])
        self.assertFalse(grok["selectable"])
        deterministic = next(item for item in models["models"] if item["id"] == "deterministic")
        self.assertTrue(deterministic["available"])
