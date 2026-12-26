import unittest

from fastapi.testclient import TestClient

from sentinel.clusters import incident_in_scope, registry
from sentinel.config import Settings
from sentinel.main import create_app
from sentinel.models import Anomaly, Collection, Series
from sentinel.storage import Store


class FakeCollector:
    async def collect(self, now):
        points = [(now - i * 300, 1) for i in reversed(range(5))]
        return Collection(series={"pg_up": [Series({"instance": "pg"}, points)]})


class ClusterScopeTests(unittest.TestCase):
    def test_registry_lists_local_cluster_and_does_not_claim_tenancy(self):
        settings = Settings(cluster="prod-a", environment="prod", cluster_registry='[{"id":"prod-b","environment":"prod"}]')
        payload = registry(settings)
        self.assertEqual(payload["current"], "prod-a")
        self.assertFalse(payload["tenant_isolation"])
        self.assertFalse(payload["cross_cluster_collection"])
        self.assertEqual([item["id"] for item in payload["items"]], ["prod-a", "prod-b"])
        self.assertEqual(payload["items"][1]["collector"], "unconfigured")

    def test_foreign_cluster_incidents_are_out_of_scope(self):
        settings = Settings(cluster="prod-a", environment="prod")
        local = {"anomaly": Anomaly("pod_error", "critical", {"cluster": "prod-a", "environment": "prod", "pod": "api"}, "x", {}).to_dict()}
        foreign = {"anomaly": Anomaly("pod_error", "critical", {"cluster": "prod-b", "environment": "prod", "pod": "api"}, "x", {}).to_dict()}
        self.assertTrue(incident_in_scope(local, settings))
        self.assertFalse(incident_in_scope(foreign, settings))

    def test_api_rejects_unknown_cluster_and_hides_uncollected_cluster(self):
        settings = Settings(
            database_url="sqlite:///:memory:",
            api_token="local-token",
            prometheus_url="https://metrics.test",
            scheduler_enabled=False,
            cluster="prod-a",
            environment="prod",
            cluster_registry='[{"id":"prod-b","environment":"prod"}]',
        )
        store = Store(settings.database_url)
        client = TestClient(create_app(settings, collector=FakeCollector(), store=store))
        client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        headers = {"Authorization": "Bearer local-token"}
        listed = client.get("/api/v1/clusters", headers=headers)
        self.assertEqual(listed.status_code, 200, listed.text)
        self.assertFalse(listed.json()["tenant_isolation"])
        unknown = client.get("/api/v1/incidents?cluster=other", headers=headers)
        self.assertEqual(unknown.status_code, 400)
        remote = client.get("/api/v1/incidents?cluster=prod-b", headers=headers)
        self.assertEqual(remote.status_code, 200)
        self.assertEqual(remote.json()["items"], [])
        self.assertEqual(remote.json()["scope"]["reason"], "cluster_not_collected_by_this_instance")

    def test_incident_list_pages_beyond_first_store_batch(self):
        settings = Settings(
            database_url="sqlite:///:memory:",
            api_token="local-token",
            prometheus_url="https://metrics.test",
            scheduler_enabled=False,
            cluster="prod-a",
            environment="prod",
        )
        store = Store(settings.database_url)
        client = TestClient(create_app(settings, collector=FakeCollector(), store=store))
        client.__enter__()
        self.addCleanup(client.__exit__, None, None, None)
        with store.transaction():
            cursor = store.connection.cursor()
            for index in range(501):
                incident = {
                    "id": f"00000000-0000-0000-0000-{index:012d}",
                    "fingerprint": f"fp-{index}",
                    "status": "open",
                    "last_detected": float(index),
                    "anomaly": {"resource": {"cluster": "prod-a", "environment": "prod", "pod": f"api-{index}"}},
                }
                store.save(cursor, incident)
        headers = {"Authorization": "Bearer local-token"}
        first = client.get("/api/v1/incidents?limit=500&offset=0&status=open", headers=headers)
        second = client.get("/api/v1/incidents?limit=500&offset=500&status=open", headers=headers)
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 200, second.text)
        self.assertEqual(len(first.json()["items"]), 500)
        self.assertEqual(len(second.json()["items"]), 1)
