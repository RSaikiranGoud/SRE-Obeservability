import unittest
from datetime import datetime, timezone

import httpx
from fastapi.testclient import TestClient

from sentinel.alertmanager import Alertmanager, normalise_alerts
from sentinel.config import Settings
from sentinel.main import create_app
from sentinel.models import Collection
from sentinel.prometheus import Prometheus


ALERT = {
    "fingerprint": "abc123",
    "labels": {
        "alertname": "KubePodCrashLooping",
        "severity": "critical",
        "namespace": "demo",
        "pod": "api",
        "token": "should-not-leak",
    },
    "annotations": {"summary": "Pod is crash looping"},
    "startsAt": "2026-12-01T10:00:00Z",
    "endsAt": "0001-01-01T00:00:00Z",
    "status": {"state": "active", "silencedBy": [], "inhibitedBy": []},
}


class AlertmanagerAdapterTests(unittest.TestCase):
    def settings(self):
        return Settings(cluster="aurowise", api_token="local-token")

    def test_normalises_firing_alert_and_redacts_sensitive_labels(self):
        items = normalise_alerts([ALERT], self.settings(), now=datetime(2026, 12, 1, 11, tzinfo=timezone.utc))
        self.assertEqual(items[0]["severity"], "Critical")
        self.assertEqual(items[0]["state"], "Firing")
        self.assertEqual(items[0]["resource"], "demo/api")
        self.assertEqual(items[0]["labels"]["token"], "[REDACTED]")
        self.assertEqual(items[0]["environment"], "aurowise")

    def test_silenced_inhibited_and_resolved_states(self):
        silenced = {**ALERT, "status": {"state": "suppressed", "silencedBy": ["s1"], "inhibitedBy": []}}
        inhibited = {**ALERT, "fingerprint": "inh", "status": {"state": "suppressed", "silencedBy": [], "inhibitedBy": ["i1"]}}
        resolved = {**ALERT, "fingerprint": "res", "endsAt": "2026-12-01T10:30:00Z"}
        now = datetime(2026, 12, 1, 11, tzinfo=timezone.utc)
        states = [item["state"] for item in normalise_alerts([silenced, inhibited, resolved], self.settings(), now=now)]
        self.assertEqual(states, ["Silenced", "Inhibited", "Resolved"])

    def test_correlates_incident_only_when_resource_labels_match(self):
        incidents = [{"id": "3fa85f64-5717-4562-b3fc-2c963f66afa6", "anomaly": {"resource": {"namespace": "demo", "pod": "api"}}}]
        matched = normalise_alerts([ALERT], self.settings(), incidents)
        unmatched = normalise_alerts([{**ALERT, "labels": {**ALERT["labels"], "pod": "other"}}], self.settings(), incidents)
        self.assertEqual(matched[0]["incidentId"], "3fa85f64-5717-4562-b3fc-2c963f66afa6")
        self.assertEqual(unmatched[0]["incidentId"], "")


class FakeCollector:
    def __init__(self, client):
        self.client = client

    async def collect(self, now):
        return Collection()


class AlertmanagerApiTests(unittest.TestCase):
    def settings(self, **kwargs):
        values = dict(
            database_url="sqlite:///:memory:",
            api_token="local-token",
            alertmanager_url="https://alerts.test",
            alertmanager_query_enabled=True,
            scheduler_enabled=False,
            cluster="aurowise",
        )
        values.update(kwargs)
        return Settings(**values)

    def client(self, settings, handler):
        prometheus = Prometheus(settings, transport=httpx.MockTransport(lambda request: httpx.Response(500)))
        alertmanager = Alertmanager(settings, transport=httpx.MockTransport(handler))
        app = create_app(settings, collector=FakeCollector(prometheus), alertmanager=alertmanager)
        client = TestClient(app)
        client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        return client

    def test_disabled_flag_fails_closed(self):
        client = self.client(self.settings(alertmanager_query_enabled=False), lambda request: httpx.Response(200, json=[ALERT]))
        response = client.get("/api/v1/alerts", headers={"Authorization": "Bearer local-token"})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["detail"], "live_api_disabled")

    def test_unconfigured_and_unavailable_fail_closed(self):
        missing = self.client(self.settings(alertmanager_url=""), lambda request: httpx.Response(200, json=[ALERT]))
        self.assertEqual(missing.get("/api/v1/alerts", headers={"Authorization": "Bearer local-token"}).status_code, 503)
        down = self.client(self.settings(), lambda request: httpx.Response(503))
        unavailable = down.get("/api/v1/alerts", headers={"Authorization": "Bearer local-token"})
        self.assertEqual(unavailable.status_code, 503)
        self.assertEqual(unavailable.json()["detail"], "alertmanager_unavailable")

    def test_mocked_alerts_are_normalised_and_query_overrides_are_rejected(self):
        seen = []

        def handler(request):
            seen.append(str(request.url))
            return httpx.Response(200, json=[ALERT])

        client = self.client(self.settings(), handler)
        rejected = client.get("/api/v1/alerts?url=https://evil.test", headers={"Authorization": "Bearer local-token"})
        self.assertEqual(rejected.status_code, 400)
        response = client.get("/api/v1/alerts", headers={"Authorization": "Bearer local-token"})
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["items"][0]["name"], "KubePodCrashLooping")
        self.assertEqual(body["items"][0]["labels"]["token"], "[REDACTED]")
        self.assertTrue(any("alerts.test/api/v2/alerts" in url for url in seen))
        self.assertFalse(any("evil.test" in url for url in seen))
