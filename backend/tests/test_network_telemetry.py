import copy
import json
import unittest
from unittest.mock import AsyncMock, patch
import httpx
from fastapi.testclient import TestClient
from sentinel.config import Settings
from sentinel.detectors import Detector
from sentinel.engine import Engine
from sentinel.investigation import Investigator
from sentinel.kubernetes import KubernetesEvidence
from sentinel.models import Anomaly, Collection, Series
from sentinel.network_inventory import InterfaceInventory, InventoryReader, parse_inventory, exporter_scope_verified
from sentinel.network_telemetry import NetworkTelemetry, gap_anomaly, investigation_groups
from sentinel.storage import Store
from sentinel.main import create_app
from sentinel import __version__

NOW = 1800000000
INSTANCE = "192.168.0.82:9100"
OLD = "cali0123456789a"
ACTIVE = "caliabcdef01234"


def gap(device=OLD, instance=INSTANCE, category="network_traffic"):
    return {"category": category, "labels": {"instance": instance, "device": device}, "reason": "missing_or_stale_samples", "last_sample_at": NOW-3600}


def snapshot(devices=None, **kwargs):
    defaults = dict(instance=INSTANCE, observed_at=NOW, devices={"lo", "eth0", ACTIVE} if devices is None else devices, complete=True, healthy=True, node="k8s-worker03")
    defaults.update(kwargs)
    return InterfaceInventory(**defaults)


def pod():
    return {"metadata": {"name": "exporter-worker03"}, "spec": {"hostNetwork": True, "nodeName": "k8s-worker03", "containers": [{"name": "node-exporter", "args": ["--path.sysfs=/host/sys"], "ports": [{"containerPort": 9100}]}]}, "status": {"phase": "Running", "hostIP": "192.168.0.82", "conditions": [{"type": "Ready", "status": "True"}]}}


EXPOSITION = 'node_network_info{device="lo",address="00:00"} 1\nnode_network_info{device="eth0",ifalias="host\\nlink"} 1\nnode_scrape_collector_success{collector="netclass"} 1\n'


class ClassificationTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.s = Settings()
        self.kube = AsyncMock()
        self.kube.node_lifecycle.return_value = {"available": True, "scope": "node_only", "counts": {"terminated_containers": 1}, "interface_to_pod_link_confirmed": False}

    async def classify(self, collection, inventory=None, incidents=()):
        reader = AsyncMock()
        reader.read.return_value = {INSTANCE: inventory} if inventory is not None else {}
        network = NetworkTelemetry(self.s, reader, self.kube)
        result = await network.classify(collection, list(incidents), lambda: NOW)
        return result

    async def test_historical_calico_removed_after_pod_termination(self):
        collection = Collection(gaps=[gap()])
        retired = await self.classify(collection, snapshot())
        self.assertEqual(collection.gaps, [])
        self.assertEqual(Detector(self.s).detect(collection, NOW), [])
        evidence = next(iter(retired.values()))
        self.assertEqual(evidence["classification"], "retired_resource")
        self.assertFalse(evidence["recovery_claimed"])
        lifecycle = evidence["inventory"]["lifecycle"]
        self.assertEqual(lifecycle["counts"]["terminated_containers"], 1)
        self.assertFalse(lifecycle["interface_to_pod_link_confirmed"])
        self.kube.node_lifecycle.assert_awaited_once()

    async def test_active_calico_with_missing_samples_remains_failure(self):
        collection = Collection(gaps=[gap(ACTIVE)])
        self.assertEqual(await self.classify(collection, snapshot()), {})
        self.assertTrue(collection.gaps[0]["interface_present"])
        self.assertEqual(Detector(self.s).detect(collection, NOW)[0].category, "telemetry_gap")

    async def test_unavailable_exporter_does_not_retire(self):
        collection = Collection(gaps=[gap()], series={"targets": [Series({"instance": INSTANCE}, [(NOW-i*300, 0) for i in reversed(range(4))])]})
        self.assertEqual(await self.classify(collection, snapshot(healthy=False, complete=False)), {})
        self.assertEqual({a.category for a in Detector(self.s).detect(collection, NOW)}, {"targets", "telemetry_gap"})

    async def test_failed_prometheus_scrape_blocks_retirement(self):
        collection = Collection(gaps=[gap()], series={"targets": [Series({"instance": INSTANCE}, [(NOW, 0)])]})
        self.assertEqual(await self.classify(collection, snapshot()), {})

    async def test_physical_interface_loss_is_never_calico_retirement(self):
        for devices in ({"lo", ACTIVE}, {"lo", "eth0", ACTIVE}):
            collection = Collection(gaps=[gap("eth0")])
            self.assertEqual(await self.classify(collection, snapshot(devices)), {})
            self.assertEqual(len(collection.gaps), 1)

    async def test_missing_inventory_keeps_historical_gap(self):
        collection = Collection(gaps=[gap()])
        self.assertEqual(await self.classify(collection), {})
        self.assertEqual(len(collection.gaps), 1)
        self.assertFalse(collection.gaps[0]["inventory"]["complete"])

    async def test_untrusted_or_stale_inventory_never_retires(self):
        for inventory in (snapshot(complete=False), snapshot(error="filtered"), snapshot(observed_at=NOW-601), snapshot(observed_at=NOW+1), snapshot(devices=set()), snapshot(instance="other:9100"), snapshot(source="historical_prometheus_series")):
            collection = Collection(gaps=[gap()])
            self.assertEqual(await self.classify(collection, inventory), {})

    async def test_calico_tunnels_not_treated_as_pod_endpoints(self):
        for device in ("tunl0", "vxlan.calico", "wireguard.cali", "cali", "calinot-a-hash"):
            self.assertEqual(await self.classify(Collection(gaps=[gap(device)]), snapshot()), {})

    async def test_current_other_calico_interfaces_are_not_suppressed(self):
        collection = Collection(gaps=[gap(), gap(ACTIVE)])
        result = await self.classify(collection, snapshot())
        self.assertEqual(len(result), 1)
        self.assertEqual([g["labels"]["device"] for g in collection.gaps], [ACTIVE])

    async def test_inventory_cannot_retire_another_node(self):
        collection = Collection(gaps=[gap(instance="192.168.0.81:9100")])
        self.assertEqual(await self.classify(collection, snapshot()), {})

    async def test_old_incident_is_reevaluated_without_cached_series(self):
        finding = gap_anomaly(gap(), self.s.cluster)
        old = {"status": "open", "anomaly": finding.to_dict()}
        collection = Collection()
        self.assertIn(finding.fingerprint, await self.classify(collection, snapshot(), [old]))

    async def test_lifecycle_unavailable_does_not_invent_pod_link(self):
        self.kube.node_lifecycle.return_value = {"available": False, "scope": "node_only"}
        result = await self.classify(Collection(gaps=[gap()]), snapshot())
        self.assertFalse(next(iter(result.values()))["inventory"]["lifecycle"]["available"])


class InventoryTests(unittest.IsolatedAsyncioTestCase):
    async def read(self, response=EXPOSITION, exporter_pod=None, status=200):
        kube = AsyncMock()
        kube.get.return_value = json.dumps({"items": [exporter_pod or pod()]}).encode()
        requests = []
        def handler(req):
            requests.append(req)
            return httpx.Response(status, text=response)
        reader = InventoryReader(Settings(kubernetes_url="https://kube.test"), kube, httpx.MockTransport(handler))
        result = await reader.read({INSTANCE})
        return result[INSTANCE], requests

    async def test_fresh_host_inventory_not_prometheus_history(self):
        result, requests = await self.read()
        self.assertTrue(result.complete and result.healthy)
        self.assertEqual(result.devices, {"lo", "eth0"})
        self.assertEqual(str(requests[0].url), "http://192.168.0.82:9100/metrics")
        self.assertNotIn("authorization", requests[0].headers)

    async def test_exporter_timeout_or_503_is_unknown_inventory(self):
        result, _ = await self.read(status=503)
        self.assertFalse(result.complete)
        self.assertFalse(result.healthy)

    async def test_exporter_timeout_cannot_retire_an_interface(self):
        kube = AsyncMock(); kube.get.return_value = json.dumps({"items": [pod()]}).encode()
        def handler(request):
            raise httpx.ReadTimeout("unavailable", request=request)
        result = await InventoryReader(Settings(kubernetes_url="https://kube.test"), kube, httpx.MockTransport(handler)).read({INSTANCE})
        self.assertFalse(result[INSTANCE].healthy)
        self.assertFalse(result[INSTANCE].complete)

    async def test_response_budget_failure_cannot_prove_inventory(self):
        kube = AsyncMock(); kube.get.return_value = json.dumps({"items": [pod()]}).encode()
        result = await InventoryReader(Settings(kubernetes_url="https://kube.test", max_response_bytes=10), kube, httpx.MockTransport(lambda req: httpx.Response(200, text=EXPOSITION))).read({INSTANCE})
        self.assertFalse(result[INSTANCE].complete)

    async def test_filtered_netclass_scope_is_not_complete_inventory(self):
        item = pod()
        item["spec"]["containers"][0]["args"].append("--collector.netclass.ignored-devices=cali.*")
        result, requests = await self.read(exporter_pod=item)
        self.assertFalse(result.complete)
        self.assertEqual(result.error, "inventory_scope_unverified")
        self.assertEqual(requests, [])

    async def test_no_host_network_cannot_prove_host_inventory(self):
        item = pod(); item["spec"]["hostNetwork"] = False
        result, _ = await self.read(exporter_pod=item)
        self.assertFalse(result.complete)

    async def test_partial_or_failed_netclass_response_is_unknown(self):
        for text in ("", EXPOSITION.replace('collector="netclass"} 1', 'collector="netclass"} 0'), EXPOSITION.split("node_scrape")[0], EXPOSITION.replace('device="eth0"', 'device="lo"')):
            result, _ = await self.read(response=text)
            self.assertFalse(result.complete)

    async def test_discovery_truncation_is_not_complete(self):
        kube = AsyncMock(); kube.get.return_value = b'{"items":[],"metadata":{"continue":"next"}}'
        result = await InventoryReader(Settings(kubernetes_url="https://kube.test"), kube).read({INSTANCE})
        self.assertFalse(result[INSTANCE].complete)

    async def test_redirect_cannot_forward_credentials_or_prove_inventory(self):
        kube = AsyncMock(); kube.get.return_value = json.dumps({"items": [pod()]}).encode()
        reader = InventoryReader(Settings(kubernetes_url="https://kube.test"), kube, httpx.MockTransport(lambda req: httpx.Response(302, headers={"location": "http://other.test/metrics"})))
        result = await reader.read({INSTANCE})
        self.assertFalse(result[INSTANCE].complete)


class InventoryParserTests(unittest.TestCase):
    def test_valid_escaped_labels(self):
        self.assertEqual(parse_inventory(EXPOSITION), {"lo", "eth0"})

    def test_invalid_data_is_not_an_empty_inventory(self):
        for text in (EXPOSITION.replace('} 1', '} NaN'), EXPOSITION.replace('device="lo"', 'device="bad\\q"'), EXPOSITION.replace('device="lo"', 'device="lo",device="eth1"')):
            with self.assertRaises(ValueError):
                parse_inventory(text)

    def test_disabled_and_filtered_collectors_are_not_trusted(self):
        item = pod(); container = item["spec"]["containers"][0]
        for flags in (["--no-collector.netclass"], ["--collector.disable-defaults"], ["--web.config.file=/secret.yml"], ["--collector.netclass.ignored-devices", "cali.*"]):
            container["args"] = flags
            self.assertFalse(exporter_scope_verified(item, container))


class RetirementStorageTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.store = Store("sqlite:///:memory:"); self.store.open(); self.addCleanup(self.store.close)
        self.finding = gap_anomaly(gap(), "aurowise")
        self.original = {"source": "model", "status": "unverified_advisory", "hypotheses": [{"cause": "Old hypothesis"}]}
        self.store.reconcile([self.finding], {self.finding.fingerprint: self.original}, NOW-600, set())
        self.store.reconcile([self.finding], {}, NOW-300, set())
        self.incident_id = self.store.list()[0]["id"]

    async def retirement(self):
        kube = AsyncMock(); kube.node_lifecycle.return_value = {"available": True, "scope": "node_only"}
        reader = AsyncMock(); reader.read.return_value = {INSTANCE: snapshot()}
        return await NetworkTelemetry(Settings(cluster="aurowise"), reader, kube).classify(Collection(), self.store.list(), lambda: NOW)

    async def test_retire_existing_incident_and_preserve_audit(self):
        before = self.store.get(self.incident_id)
        self.store.reconcile([], {}, NOW, set(), await self.retirement())
        after = self.store.get(self.incident_id)
        self.assertEqual(after["status"], "retired")
        self.assertEqual(after["classification"], "retired_resource")
        self.assertIsNone(after["resolved_at"])
        self.assertEqual(after["first_detected"], before["first_detected"])
        self.assertEqual(after["occurrences"], 2)
        self.assertEqual(after["diagnosis"], self.original)
        self.assertEqual(after["history"][:-1], before["history"])
        self.assertEqual(after["history"][-1]["event"], "retired_resource")
        self.assertEqual(self.store.list(status="open"), [])
        self.assertEqual(self.store.list(status="retired")[0]["id"], self.incident_id)

    async def test_retirement_is_idempotent(self):
        evidence = await self.retirement()
        self.store.reconcile([], {}, NOW, set(), evidence)
        self.store.reconcile([], {}, NOW+300, set(), evidence)
        self.assertEqual([e["event"] for e in self.store.get(self.incident_id)["history"]].count("retired_resource"), 1)

    async def test_missing_data_cannot_retire_or_resolve(self):
        self.store.reconcile([], {}, NOW, set(), {self.finding.fingerprint: {"classification": "retired_resource"}})
        self.assertEqual(self.store.get(self.incident_id)["status"], "open")

    async def test_same_interface_reappearing_with_a_gap_reopens(self):
        self.store.reconcile([], {}, NOW, set(), await self.retirement())
        self.store.reconcile([self.finding], {}, NOW+300, set())
        current = self.store.get(self.incident_id)
        self.assertEqual(current["status"], "open")
        self.assertNotIn("classification", current)
        self.assertEqual(current["history"][-1]["event"], "reopened")
        self.assertIn("retired_resource", [e["event"] for e in current["history"]])


class GroupingTests(unittest.IsolatedAsyncioTestCase):
    async def test_all_eleven_legacy_incidents_retire_with_original_audit(self):
        gaps = [gap("cali"+format(i, "011x")) for i in range(11)]
        store = Store("sqlite:///:memory:"); store.open(); self.addCleanup(store.close)
        findings = [gap_anomaly(g, "aurowise") for g in gaps]
        store.reconcile(findings, {}, NOW-300, set())
        original_ids = {item["id"] for item in store.list()}
        class Collector:
            async def collect(self, now):
                return Collection(gaps=copy.deepcopy(gaps), series={"targets": [Series({"instance": INSTANCE}, [(NOW, 1)])]})
        model = AsyncMock()
        engine = Engine(Settings(cluster="aurowise"), Collector(), store, model)
        engine.network.reader = AsyncMock(); engine.network.reader.read.return_value = {INSTANCE: snapshot()}
        with patch("sentinel.engine.time.time", return_value=NOW):
            result = await engine.run()
        self.assertEqual(result["retired_resources"], 11)
        self.assertEqual(store.list(status="open"), [])
        self.assertEqual({i["id"] for i in store.list(status="retired")}, original_ids)
        for item in store.list():
            self.assertEqual([e["event"] for e in store.get(item["id"])["history"]], ["detected", "retired_resource"])
        model.investigate.assert_not_called()

    async def test_eleven_related_gaps_use_one_investigation(self):
        gaps = [gap("cali"+format(i, "011x")) for i in range(11)]
        class Collector:
            async def collect(self, now):
                return Collection(gaps=copy.deepcopy(gaps), series={"targets": [Series({"instance": INSTANCE}, [(now, 1)])]})
        class Model:
            calls = 0
            async def investigate(self, finding):
                self.calls += 1
                self.finding = finding
                return {"source": "model", "status": "unverified_advisory"}
        model = Model(); store = Store("sqlite:///:memory:"); store.open(); self.addCleanup(store.close)
        engine = Engine(Settings(), Collector(), store, model)
        engine.network.reader = AsyncMock(); engine.network.reader.read.return_value = {}
        result = await engine.run()
        self.assertEqual(result["detected"], 11)
        self.assertEqual(model.calls, 1)
        self.assertEqual(model.finding.evidence["group"]["gap_count"], 11)
        self.assertTrue(all(i["diagnosis"]["investigation_group"]["member_count"] == 11 for i in store.list()))

    async def test_different_nodes_are_not_one_causal_group(self):
        findings = [gap_anomaly(gap(), "aurowise"), gap_anomaly(gap(instance="192.168.0.81:9100"), "aurowise")]
        self.assertEqual(len(investigation_groups(findings)), 2)

    async def test_retired_interfaces_do_not_consume_model_budget(self):
        class Collector:
            async def collect(self, now):
                return Collection(gaps=[gap()], series={"targets": [Series({"instance": INSTANCE}, [(NOW, 1)])]})
        store = Store("sqlite:///:memory:"); store.open(); self.addCleanup(store.close)
        model = AsyncMock()
        engine = Engine(Settings(), Collector(), store, model)
        engine.network.reader = AsyncMock(); engine.network.reader.read.return_value = {INSTANCE: snapshot()}
        with patch("sentinel.engine.time.time", return_value=NOW):
            result = await engine.run()
        self.assertEqual(result["retired_resources"], 1)
        self.assertEqual(engine.anomalies, [])
        model.investigate.assert_not_called()


class RecommendationTests(unittest.IsolatedAsyncioTestCase):
    async def diagnose(self, suggestion):
        answer = {"impact": "Telemetry is incomplete", "hypotheses": [{"cause": "Unknown scrape or resource lifecycle issue", "evidence_refs": ["evidence.group.gap_count"], "confidence": .4}], "alternatives": ["Resource lifecycle"], "investigation_steps": ["Inspect current inventory"], "remediation_recommendations": [suggestion], "uncertainty": "No cause is proven"}
        transport = httpx.MockTransport(lambda req: httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(answer)}}]}))
        finding = Anomaly("telemetry_gap", "warning", {}, "Grouped gaps", {"group": {"gap_count": 11}})
        return await Investigator(Settings(litellm_url="https://llm.test/v1", litellm_model="configured"), transport).investigate(finding)

    async def test_unsupported_exporter_restart_is_rejected(self):
        for suggestion in ("Restart node-exporter", "Run kubectl rollout restart daemonset/node-exporter", "Consider rebooting the node"):
            result = await self.diagnose(suggestion)
            self.assertEqual(result["status"], "unsupported_operational_recommendation")
            self.assertEqual(result["source"], "deterministic")

    async def test_unsupported_network_policy_change_is_rejected(self):
        for suggestion in ("Change the network policy to allow scrapes", "Patch NetworkPolicy", "Disable network-policy enforcement"):
            self.assertEqual((await self.diagnose(suggestion))["status"], "unsupported_operational_recommendation")

    async def test_read_only_evidence_based_recommendation_is_accepted(self):
        result = await self.diagnose("Compare host interface inventory and scrape timestamps before assigning a cause")
        self.assertEqual(result["source"], "model")
        self.assertEqual(result["executed_actions"], [])

    async def test_action_fields_do_not_trust_paraphrased_model_instructions(self):
        result = await self.diagnose("Stop and start the exporter process to fix it")
        self.assertEqual(result["source"], "model")
        self.assertEqual(result["recommendation_policy"], "read_only_telemetry_playbook")
        self.assertNotIn("Stop and start", json.dumps(result))


class LifecycleCorrelationTests(unittest.IsolatedAsyncioTestCase):
    async def test_completed_pod_correlates_only_at_node_level(self):
        kube = KubernetesEvidence(Settings(kubernetes_url="https://kube.test"))
        kube.get = AsyncMock(return_value=json.dumps({"items": [{"spec": {"nodeName": "k8s-worker03"}, "status": {"containerStatuses": [{"state": {"terminated": {"finishedAt": "2027-01-15T07:50:00Z"}}}]}}]}).encode())
        result = await kube.node_lifecycle("k8s-worker03", NOW-3600, NOW)
        self.assertEqual(result["counts"]["terminated_containers"], 1)
        self.assertFalse(result["interface_to_pod_link_confirmed"])


class RetirementApiTests(unittest.TestCase):
    def test_existing_incident_retires_and_is_not_in_open_api_results(self):
        class Collector:
            async def collect(self, now):
                return Collection(gaps=[gap()], series={"targets": [Series({"instance": INSTANCE}, [(NOW, 1)])]})
        settings = Settings(database_url="sqlite:///:memory:", api_token="test-token", prometheus_url="https://metrics.test", scheduler_enabled=False)
        store = Store(settings.database_url)
        app = create_app(settings, collector=Collector(), store=store)
        app.state.engine.network.reader = AsyncMock()
        app.state.engine.network.reader.read.return_value = {INSTANCE: snapshot()}
        with TestClient(app) as client, patch("sentinel.engine.time.time", return_value=NOW):
            finding = gap_anomaly(gap(), settings.cluster)
            store.reconcile([finding], {}, NOW-300, set())
            original_id = store.list()[0]["id"]
            headers = {"Authorization": "Bearer test-token"}
            response = client.post("/api/v1/analysis/run", headers=headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["retired_resources"], 1)
            self.assertEqual(response.json()["detected"], 0)
            self.assertEqual(client.get("/health").json()["version"], __version__)
            self.assertEqual(client.get("/api/v1/incidents?status=open", headers=headers).json()["items"], [])
            retired = client.get("/api/v1/incidents?status=retired", headers=headers).json()["items"]
            self.assertEqual(retired[0]["id"], original_id)
            detail = client.get("/api/v1/incidents/"+original_id, headers=headers).json()
            self.assertEqual([e["event"] for e in detail["history"]], ["detected", "retired_resource"])
            status = client.get("/api/v1/metrics/status", headers=headers).json()
            self.assertEqual(status["retired_resources"][0]["classification"], "retired_resource")
            self.assertEqual(client.get("/api/v1/anomalies", headers=headers).json()["total"], 0)

class MissingLifecycleTests(unittest.IsolatedAsyncioTestCase):
    async def test_deleted_pod_absence_does_not_prove_termination(self):
        kube = KubernetesEvidence(Settings(kubernetes_url="https://kube.test"))
        kube.get = AsyncMock(return_value=b'{"items":[]}')
        result = await kube.node_lifecycle("k8s-worker03", NOW-3600, NOW)
        self.assertEqual(result["counts"]["terminated_containers"], 0)
        self.assertFalse(result["interface_to_pod_link_confirmed"])
