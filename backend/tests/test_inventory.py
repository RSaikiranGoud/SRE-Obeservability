import json
import unittest

from fastapi.testclient import TestClient

from sentinel.config import Settings
from sentinel.inventory import collect, relationships, summarise
from sentinel.main import create_app
from sentinel.models import Collection
from sentinel.prometheus import Prometheus
from sentinel.redaction import Redactor


POD = {
    "metadata": {
        "name": "api",
        "namespace": "demo",
        "uid": "pod-1",
        "labels": {"app": "api", "token": "secret-value"},
        "annotations": {"description": "public"},
        "ownerReferences": [{"kind": "ReplicaSet", "name": "api-abc"}],
    },
    "spec": {"nodeName": "worker-03", "containers": []},
    "status": {
        "phase": "Running",
        "containerStatuses": [{"restartCount": 2}],
    },
}
SERVICE = {
    "metadata": {"name": "api", "namespace": "demo", "labels": {"app": "api"}},
    "spec": {"type": "ClusterIP", "clusterIP": "10.0.0.8", "selector": {"app": "api"}},
    "status": {},
}


class FakeKubernetes:
    def __init__(self, objects):
        self.objects = objects

    async def get(self, path, params=None):
        if path not in self.objects:
            raise OSError("missing")
        return json.dumps(self.objects[path]).encode()


class FakeCollector:
    def __init__(self, client):
        self.client = client

    async def collect(self, now):
        return Collection()


class InventoryTests(unittest.IsolatedAsyncioTestCase):
    def settings(self, **kwargs):
        values = dict(
            database_url="sqlite:///:memory:",
            api_token="local-token",
            kubernetes_url="https://kube.test",
            inventory_query_enabled=True,
            scheduler_enabled=False,
            cluster="aurowise",
        )
        values.update(kwargs)
        return Settings(**values)

    async def test_summarises_relationships_and_redacts_sensitive_labels(self):
        settings = self.settings()
        kube = FakeKubernetes({
            "/api/v1/namespaces/demo/pods": {"items": [POD]},
            "/api/v1/namespaces/demo/services": {"items": [SERVICE]},
        })
        payload = await collect(settings, kube, {"kind": "pods", "namespace": "demo"})
        services = await collect(settings, kube, {"kind": "services", "namespace": "demo"})
        combined = payload["items"] + services["items"]
        self.assertEqual(payload["items"][0]["labels"]["token"], "[REDACTED]")
        related = relationships(combined)
        self.assertEqual(related[0]["node"], "worker-03")
        self.assertEqual(related[0]["workload"]["kind"], "ReplicaSet")
        self.assertEqual(related[0]["services"], ["demo/api"])

    async def test_disabled_unknown_kind_and_unconfigured_fail_closed(self):
        disabled = self.settings(inventory_query_enabled=False)
        with self.assertRaises(PermissionError):
            await collect(disabled, FakeKubernetes({}), {})
        with self.assertRaises(ValueError):
            await collect(self.settings(), FakeKubernetes({}), {"kind": "secrets"})
        with self.assertRaises(Exception):
            await collect(self.settings(kubernetes_url=""), FakeKubernetes({}), {})

    def test_api_uses_existing_client_and_rejects_overrides(self):
        settings = self.settings()
        kube = FakeKubernetes({"/api/v1/nodes": {"items": [{"metadata": {"name": "worker-03"}, "status": {"conditions": [{"type": "Ready", "status": "True"}]}}]}})
        prometheus = Prometheus(settings, transport=None)
        app = create_app(settings, collector=FakeCollector(prometheus), kubernetes=kube)
        client = TestClient(app)
        rejected = client.get("/api/v1/inventory?url=https://evil.test", headers={"Authorization": "Bearer local-token"})
        self.assertEqual(rejected.status_code, 400)
        response = client.get("/api/v1/inventory?kind=nodes", headers={"Authorization": "Bearer local-token"})
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["items"][0]["name"], "worker-03")
        self.assertEqual(body["environment"], "aurowise")
        redacted = summarise("Pod", {"metadata": {"name": "api", "annotations": {"password": "hidden"}}}, Redactor(settings))
        self.assertEqual(redacted["annotations"]["password"], "[REDACTED]")

    async def test_incident_scope_reads_only_relevant_namespace_resources(self):
        settings = self.settings()
        kube = FakeKubernetes({
            "/api/v1/namespaces/demo/pods/api": POD,
            "/api/v1/namespaces/demo/services": {"items": [SERVICE]},
            "/api/v1/nodes/worker-03": {"metadata": {"name": "worker-03"}, "status": {"conditions": [{"type": "Ready", "status": "True"}]}},
            "/apis/apps/v1/namespaces/demo/replicasets/api-abc": {"metadata": {"name": "api-abc", "namespace": "demo"}, "spec": {}, "status": {}},
        })
        payload = await collect(settings, kube, {"scope": "incident", "namespace": "demo", "name": "api"})
        kinds = sorted({item["kind"] for item in payload["items"]})
        self.assertEqual(payload["scope"], "incident")
        self.assertEqual(kinds, ["Node", "Pod", "ReplicaSet", "Service"])
        self.assertEqual(payload["relationships"][0]["pod"], "demo/api")
        self.assertNotIn("Event", kinds)
        with self.assertRaises(ValueError):
            await collect(settings, kube, {"scope": "incident", "namespace": "demo"})

    async def test_paginates_with_continue_tokens_and_fails_closed_on_invalid_tokens(self):
        settings = self.settings()
        pages = {
            "": {"metadata": {"continue": "page-2"}, "items": [POD]},
            "page-2": {"metadata": {}, "items": [{**POD, "metadata": {**POD["metadata"], "name": "api-2", "uid": "pod-2"}}]},
        }

        class PagingKubernetes:
            async def get(self, path, params=None):
                token = (params or {}).get("continue") or ""
                if path != "/api/v1/namespaces/demo/pods" or token not in pages:
                    raise OSError("missing")
                return json.dumps(pages[token]).encode()

        payload = await collect(settings, PagingKubernetes(), {"kind": "pods", "namespace": "demo"})
        self.assertEqual([item["name"] for item in payload["items"]], ["api", "api-2"])
        self.assertEqual(payload["unavailable"], [])

        class BadTokenKubernetes:
            async def get(self, path, params=None):
                return json.dumps({"metadata": {"continue": "bad token"}, "items": [POD]}).encode()

        rejected = await collect(settings, BadTokenKubernetes(), {"kind": "pods", "namespace": "demo"})
        self.assertEqual(rejected["items"], [])
        self.assertEqual(rejected["unavailable"][0]["reason"], "kubernetes_unavailable_or_denied")
