import copy
import json
import unittest
from unittest.mock import AsyncMock, patch
import httpx
from fastapi.testclient import TestClient
from sentinel.config import Settings
from sentinel.engine import Engine
from sentinel.investigation import Investigator, fallback
from sentinel.main import create_app
from sentinel.models import Anomaly, Collection, Series
from sentinel.rca import attach_report
from sentinel.resource_discovery import Discovery
from sentinel.scenario_collectors import ScenarioCollectors
from sentinel.storage import Store
from test_workload_investigation import NOW, NS, POD, CONTAINER, FixtureKubernetes, pod_fixture, finding, collected, event, iso


def obj(kind, name, spec=None, status=None, namespace=NS, uid=None, owners=None):
    meta = {"name": name, "namespace": namespace, "uid": uid or name+"-uid"}
    if owners:
        meta["ownerReferences"] = owners
    return {"kind": kind, "metadata": meta, "spec": spec or {}, "status": status or {}}


def owner(kind, name):
    return {"kind": kind, "name": name, "uid": name+"-uid", "controller": True}


def service(name="app", endpoints=None):
    return {f"/api/v1/namespaces/{NS}/services/{name}": obj("Service", name, {"selector": {"app": "demo"}, "ports": [{"port": 80, "targetPort": 8080}]}), f"/apis/discovery.k8s.io/v1/namespaces/{NS}/endpointslices": {"items": endpoints or []}}


def make_anomaly(category, resource):
    return Anomaly(category, "critical", {"cluster": "aurowise", **resource}, "Scenario observation: "+category, {})


class DiscoveryTests(unittest.IsolatedAsyncioTestCase):
    async def test_owned_crashloop_is_specific_rollout_cause_and_revision_history(self):
        pod = pod_fixture(); pod["metadata"]["ownerReferences"] = [owner("ReplicaSet", "app-new")]
        deployment = obj("Deployment", "app", {"replicas": 2, "selector": {"matchLabels": {"app": "demo"}}}, {"availableReplicas": 0, "conditions": [{"type": "Progressing", "status": "False", "reason": "ProgressDeadlineExceeded"}]})
        revisions = []
        for name, revision, image in (("app-old", "1", "busybox:1.35"), ("app-new", "2", "busybox:1.36.1")):
            replica = obj("ReplicaSet", name, {"template": {"spec": {"containers": [{"name": CONTAINER, "image": image, "command": ["app"]}]}}}, owners=[owner("Deployment", "app")])
            replica["metadata"]["annotations"] = {"deployment.kubernetes.io/revision": revision}
            revisions.append(replica)
        objects = {f"/apis/apps/v1/namespaces/{NS}/deployments/app": deployment, f"/apis/apps/v1/namespaces/{NS}/replicasets/app-new": revisions[1], f"/apis/apps/v1/namespaces/{NS}/replicasets": {"items": revisions}, f"/api/v1/namespaces/{NS}/pods": {"items": [pod]}}
        kube = FixtureKubernetes(pod=pod, objects=objects)
        anomaly = make_anomaly("workload_unavailable", {"namespace": NS, "deployment": "app"})
        anomaly.evidence["context"] = await ScenarioCollectors(kube.s, kube).collect(anomaly, collected(), NOW)
        report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
        self.assertIn("exit 1", report["most_likely_root_cause"])
        self.assertTrue(anomaly.evidence["context"]["rollout_history"]["available"])
        self.assertFalse(anomaly.evidence["context"]["rollout_history"]["causal_rollout_change_confirmed"])

    async def test_gateway_route_and_named_target_port_mapping(self):
        pod = pod_fixture(command=["app"])
        pod["spec"]["containers"][0]["ports"] = [{"name": "http", "containerPort": 8080}]
        backend = obj("Service", "app", {"selector": {"app": "demo"}, "ports": [{"port": 80, "targetPort": "wrong-name"}]})
        route = obj("HTTPRoute", "route", {"parentRefs": [{"name": "gateway"}], "rules": [{"backendRefs": [{"name": "app", "port": 80}]}]}, {"parents": [{"conditions": [{"type": "ResolvedRefs", "status": "False", "reason": "BackendNotFound"}]}]})
        objects = {f"/apis/gateway.networking.k8s.io/v1/namespaces/{NS}/httproutes/route": route, f"/apis/gateway.networking.k8s.io/v1/namespaces/{NS}/gateways/gateway": obj("Gateway", "gateway", {"listeners": [{"name": "http", "port": 80, "protocol": "HTTP"}]}), f"/api/v1/namespaces/{NS}/services/app": backend, f"/api/v1/namespaces/{NS}/pods": {"items": [pod]}}
        kube = FixtureKubernetes(objects=objects)
        anomaly = make_anomaly("ingress_failure", {"namespace": NS, "httproute": "route"})
        package = await ScenarioCollectors(kube.s, kube).collect(anomaly, Collection(), NOW)
        self.assertTrue({"HTTPRoute", "Gateway", "Service", "Pod"} <= {n["resource"]["kind"] for n in package["graph"]["nodes"]})
        self.assertIn("named_target_port_unresolved", {f["category"] for f in package["findings"]})
        self.assertIn("route_reference_unresolved", {f["category"] for f in package["findings"]})

    async def test_pod_replicaset_deployment_graph_and_config_references(self):
        pod = pod_fixture(command=["app"])
        pod["metadata"]["ownerReferences"] = [owner("ReplicaSet", "app-rs")]
        pod["spec"]["containers"][0]["env"] = [{"name": "PASSWORD", "value": "must-never-leak"}, {"name": "CONFIG", "valueFrom": {"secretKeyRef": {"name": "app-secret", "key": "password"}}}]
        objects = {f"/apis/apps/v1/namespaces/{NS}/replicasets/app-rs": obj("ReplicaSet", "app-rs", owners=[owner("Deployment", "app")]), f"/apis/apps/v1/namespaces/{NS}/deployments/app": obj("Deployment", "app"), "/api/v1/nodes/k8s-worker03": obj("Node", "k8s-worker03", namespace="")}
        kube = FixtureKubernetes(pod=pod, objects=objects)
        graph = await Discovery(kube.s, kube, NOW).discover({"namespace": NS, "pod": POD}, "crashloop")
        self.assertTrue({"Pod", "ReplicaSet", "Deployment", "Node"} <= {n["resource"]["kind"] for n in graph["nodes"]})
        self.assertEqual(sum(e["relation"] == "owned_by" for e in graph["edges"]), 2)
        self.assertNotIn("must-never-leak", json.dumps(graph))
        self.assertIn('"contents_retrieved": false', json.dumps(graph))
        self.assertFalse(any("/secrets" in path or "/configmaps/" in path for _,path,_ in kube.calls))

    async def test_job_cronjob_statefulset_and_daemonset_ownership(self):
        for kind in ("StatefulSet", "DaemonSet", "Job"):
            pod = pod_fixture(); pod["metadata"]["ownerReferences"] = [owner(kind, "owner")]
            plural = {"StatefulSet": "statefulsets", "DaemonSet": "daemonsets", "Job": "jobs"}[kind]
            group = "batch" if kind == "Job" else "apps"
            objects = {f"/apis/{group}/v1/namespaces/{NS}/{plural}/owner": obj(kind, "owner", owners=[owner("CronJob", "cron")] if kind == "Job" else None), f"/apis/batch/v1/namespaces/{NS}/cronjobs/cron": obj("CronJob", "cron")}
            kube = FixtureKubernetes(pod=pod, objects=objects)
            graph = await Discovery(kube.s, kube, NOW).discover({"namespace": NS, "pod": POD}, "crashloop")
            self.assertIn(kind, {n["resource"]["kind"] for n in graph["nodes"]})
            if kind == "Job":
                self.assertIn("CronJob", {n["resource"]["kind"] for n in graph["nodes"]})

    async def test_standalone_pod_does_not_require_service_or_ingress(self):
        kube = FixtureKubernetes()
        graph = await Discovery(kube.s, kube, NOW).discover({"namespace": NS, "pod": POD}, "crashloop")
        self.assertFalse(graph["absence_is_failure"])
        self.assertFalse(any("/services" in path or "/ingresses" in path for _,path,_ in kube.calls))

    async def test_owner_uid_mismatch_not_accepted(self):
        pod = pod_fixture(); pod["metadata"]["ownerReferences"] = [owner("ReplicaSet", "old")]
        kube = FixtureKubernetes(pod=pod, objects={f"/apis/apps/v1/namespaces/{NS}/replicasets/old": obj("ReplicaSet", "old", uid="new-uid")})
        graph = await Discovery(kube.s, kube, NOW).discover({"namespace": NS, "pod": POD}, "crashloop")
        self.assertFalse(any(e["relation"] == "owned_by" for e in graph["edges"]))

    async def test_service_endpoints_and_port_evidence(self):
        endpoint = obj("EndpointSlice", "app-1"); endpoint["endpoints"] = [{"addresses": ["10.1.1.2"], "conditions": {"ready": False}}]
        endpoint["metadata"]["labels"] = {"kubernetes.io/service-name": "app"}
        kube = FixtureKubernetes(objects=service(endpoints=[endpoint]))
        anomaly = make_anomaly("service_failure", {"namespace": NS, "service": "app"})
        package = await ScenarioCollectors(kube.s, kube).collect(anomaly, Collection(), NOW)
        self.assertEqual(package["findings"][0]["category"], "no_ready_endpoints")
        anomaly.evidence["context"] = package
        report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
        self.assertEqual(report["diagnosis_status"], "confirmed")
        self.assertTrue(report["supporting_evidence"])
        self.assertFalse(report["connectivity_tests_performed"])

    async def test_truncated_endpoints_cannot_prove_backend_absence(self):
        objects = service(); objects[f"/apis/discovery.k8s.io/v1/namespaces/{NS}/endpointslices"] = {"metadata": {"continue": "next"}, "items": []}
        kube = FixtureKubernetes(objects=objects)
        package = await ScenarioCollectors(kube.s, kube).collect(make_anomaly("service_failure", {"namespace": NS, "service": "app"}), Collection(), NOW)
        self.assertEqual(package["findings"], [])
        self.assertTrue(any(u["reason"] == "truncated_list" for u in package["unavailable"]))

    async def test_ingress_missing_backend_is_authoritative_object_evidence(self):
        route = obj("Ingress", "edge", {"rules": [{"http": {"paths": [{"backend": {"service": {"name": "absent", "port": {"number": 80}}}}]}}]})
        kube = FixtureKubernetes(objects={f"/apis/networking.k8s.io/v1/namespaces/{NS}/ingresses/edge": route})
        package = await ScenarioCollectors(kube.s, kube).collect(make_anomaly("ingress_failure", {"namespace": NS, "ingress": "edge"}), Collection(), NOW)
        self.assertEqual(package["findings"][0]["category"], "route_backend_missing")

    async def test_pvc_pv_storageclass_graph_and_mount_failure(self):
        pod = pod_fixture(command=["app"])
        pod["spec"]["volumes"] = [{"persistentVolumeClaim": {"claimName": "data"}}]
        objects = {f"/api/v1/namespaces/{NS}/persistentvolumeclaims/data": obj("PersistentVolumeClaim", "data", {"volumeName": "pv-data", "storageClassName": "longhorn"}, {"phase": "Bound"}), "/api/v1/persistentvolumes/pv-data": obj("PersistentVolume", "pv-data", {"csi": {"driver": "driver.longhorn.io"}}, {"phase": "Bound"}, namespace=""), "/apis/storage.k8s.io/v1/storageclasses/longhorn": obj("StorageClass", "longhorn", namespace="")}
        kube = FixtureKubernetes(pod=pod, objects=objects, events=[event("FailedMount", "MountVolume.SetUp failed for volume data")])
        package = await ScenarioCollectors(kube.s, kube).collect(make_anomaly("pvc_failure", {"namespace": NS, "pod": POD, "container": CONTAINER}), Collection(), NOW)
        self.assertTrue({"Pod", "PersistentVolumeClaim", "PersistentVolume", "StorageClass"} <= {n["resource"]["kind"] for n in package["graph"]["nodes"]})
        self.assertEqual(package["findings"][0]["category"], "volume_mount_failure")

    async def test_context_cache_and_request_cap(self):
        kube = FixtureKubernetes()
        settings = Settings(kubernetes_url="https://kube.test", investigation_max_requests=1)
        cache = {}
        first = Discovery(settings, kube, NOW, cache)
        await first.discover({"namespace": NS, "pod": POD}, "crashloop")
        self.assertEqual(first.requests, 1)
        self.assertTrue(any(u["reason"] == "evidence_request_budget_exceeded" for u in first.unavailable))
        second = Discovery(settings, kube, NOW, cache)
        await second.fetch("Pod", NS, POD)
        self.assertEqual(second.requests, 0)
        with self.assertRaises(ValueError):
            await second.fetch("Secret", NS, "private")
        later = Discovery(settings, kube, NOW+30, cache)
        cached = await later.fetch("Pod", NS, POD)
        later.add("Pod", cached, NS)
        self.assertEqual(later.nodes[0]["observed_at"], NOW)


class ScenarioMatrixTests(unittest.IsolatedAsyncioTestCase):
    async def test_cpu_and_memory_detection_rca_uncertainty_and_recovery(self):
        labels = {"namespace": NS, "pod": POD, "container": CONTAINER}
        class Collector:
            healthy = False
            async def collect(self, now):
                cpu = [(now-i*300, .1 if self.healthy or i > 3 else 2) for i in reversed(range(2017))]
                memory = [(now-i*300, 260e6 if self.healthy else 500e6-min(i, 12)*20e6) for i in reversed(range(2017))]
                return Collection(series={"cpu": [Series(labels, cpu)], "memory": [Series(labels, memory)]})
        source = Collector()
        settings = Settings(kubernetes_url="https://kube.test", llm_max_calls=0)
        store = Store("sqlite:///:memory:"); store.open(); self.addCleanup(store.close)
        engine = Engine(settings, source, store)
        engine.kubernetes = FixtureKubernetes(settings=settings, pod=pod_fixture(command=["app"]))
        with patch("sentinel.engine.time.time", return_value=NOW):
            result = await engine.run()
        self.assertEqual(result["detected"], 2)
        self.assertEqual({i["anomaly"]["category"] for i in store.list()}, {"cpu_spike", "memory_growth"})
        for item in store.list():
            self.assertEqual(item["diagnosis"]["rca"]["diagnosis_status"], "insufficient_evidence")
            self.assertEqual(store.investigation(item["id"])["revision"], 1)
            self.assertTrue(item["diagnosis"]["rca"]["verification_steps"])
        source.healthy = True
        for at in (NOW+300, NOW+600):
            with patch("sentinel.engine.time.time", return_value=at):
                await engine.run()
        self.assertTrue(all(i["status"] == "resolved" for i in store.list()))

    async def test_pending_node_pressure_and_rollout_conditions(self):
        cases = [
            ("pod_pending", {"namespace": NS, "pod": POD}, "Pod", "PodScheduled", "False", "Unschedulable", "0/6 nodes are available: insufficient cpu", "insufficient_resources"),
            ("node_not_ready", {"node": "k8s-worker03"}, "Node", "Ready", "False", "KubeletNotReady", "runtime unavailable", "node_condition"),
            ("node_pressure", {"node": "k8s-worker03"}, "Node", "MemoryPressure", "True", "KubeletHasInsufficientMemory", "memory pressure", "node_condition"),
            ("workload_unavailable", {"namespace": NS, "deployment": "app"}, "Deployment", "Progressing", "False", "ProgressDeadlineExceeded", "ReplicaSet has timed out progressing", "rollout_deadline")]
        for category, resource, kind, condition, state, reason, message, expected in cases:
            item = pod_fixture(command=["app"]) if kind == "Pod" else obj(kind, resource.get("node", resource.get("deployment")), {"replicas": 3})
            item["status"]["conditions"] = [{"type": condition, "status": state, "reason": reason, "message": message}]
            path = "/api/v1/nodes/k8s-worker03" if kind == "Node" else f"/apis/apps/v1/namespaces/{NS}/deployments/app"
            kube = FixtureKubernetes(pod=item if kind == "Pod" else None, objects={path: item})
            anomaly = make_anomaly(category, resource)
            anomaly.evidence["context"] = await ScenarioCollectors(kube.s, kube).collect(anomaly, Collection(), NOW)
            report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
            self.assertEqual(report["diagnosis_status"], "confirmed", category)
            self.assertIn(expected, {f["category"] for f in anomaly.evidence["context"]["findings"]})
            self.assertTrue(report["supporting_evidence"], category)

    async def test_database_dependency_service_from_explicit_dns_reference(self):
        pod = pod_fixture(command=["app"])
        pod["spec"]["containers"][0]["env"] = [{"name": "DATABASE_URL", "value": "postgresql://app:never-share@db.postgresql.svc:5432/sentinel"}]
        objects = {"/api/v1/namespaces/postgresql/services/db": obj("Service", "db", {"selector": {"app": "db"}}, namespace="postgresql"), "/apis/discovery.k8s.io/v1/namespaces/postgresql/endpointslices": {"items": []}}
        kube = FixtureKubernetes(pod=pod, objects=objects)
        package = await ScenarioCollectors(kube.s, kube).collect(make_anomaly("dependency_failure", {"namespace": NS, "pod": POD, "container": CONTAINER}), Collection(), NOW)
        self.assertTrue(any(e["relation"] == "configured_dependency" for e in package["graph"]["edges"]))
        self.assertNotIn("never-share", json.dumps(package))
        self.assertFalse(package["metrics"]["pg_connections"]["available"])

    async def test_node_disk_capacity_records_unmapped_volume_metrics_without_confirming_cause(self):
        labels = {"instance": "k8s-worker03", "mountpoint": "/"}
        collection = Collection(series={"disk": [Series(labels, [(NOW - i * 300, 0.8) for i in reversed(range(5))]) ]})
        anomaly = make_anomaly("disk_capacity", labels)
        anomaly.evidence["context"] = await ScenarioCollectors(Settings(), FixtureKubernetes()).collect(anomaly, collection, NOW)
        report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
        self.assertEqual(report["diagnosis_status"], "insufficient_evidence")
        self.assertFalse(report["confirmed"])
        self.assertEqual(report["root_cause_confidence"], 0.3)
        self.assertTrue(any(item.get("reason") == "no_validated_volume_metric_mapping" for item in report["missing_evidence"]))
        self.assertNotIn("latency confirmed", json.dumps(report).lower())

    async def test_missing_telemetry_and_insufficient_evidence_are_not_confirmed_failures(self):
        anomaly = make_anomaly("telemetry_gap", {"instance": "192.168.0.82:9100", "device": "eth0"})
        anomaly.evidence["context"] = await ScenarioCollectors(Settings(), FixtureKubernetes()).collect(anomaly, Collection(), NOW)
        report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
        self.assertEqual(report["diagnosis_status"], "insufficient_evidence")
        self.assertFalse(report["confirmed"])
        anomaly.evidence["group"] = {"gap_count": 11}
        model = {"hypotheses": [{"cause": "Exporter failure", "confidence": .99, "evidence_refs": ["evidence.group.gap_count"]}]}
        self.assertEqual(attach_report(anomaly, model, NOW)["rca"]["diagnosis_status"], "insufficient_evidence")

    async def test_loki_logs_are_opt_in_redacted_and_time_bounded(self):
        settings = Settings(loki_url="https://loki.test", collect_application_logs=True, application_log_namespaces=(NS,))
        seen = []
        def handler(req):
            seen.append(req)
            return httpx.Response(200, json={"status": "success", "data": {"result": [{"values": [[str(NOW*10**9), "connection refused TOKEN=private-log-token"]]}]}})
        collectors = ScenarioCollectors(settings, FixtureKubernetes(settings=settings), httpx.MockTransport(handler))
        from sentinel.redaction import Redactor
        logs = await collectors.logs({"namespace": NS, "pod": POD}, NOW, Redactor(settings))
        self.assertEqual(logs["status"], "collected")
        self.assertNotIn("private-log-token", json.dumps(logs))
        self.assertEqual(seen[0].url.params["limit"], "50")
        self.assertEqual((await ScenarioCollectors(Settings(), FixtureKubernetes()).logs({"namespace": NS,"pod":POD}, NOW, Redactor(Settings())))["status"], "disabled_or_namespace_not_allowed")

    async def test_optional_metric_absence_is_explicit(self):
        kube = FixtureKubernetes()
        collectors = ScenarioCollectors(kube.s, kube)
        collectors.metrics_client = AsyncMock(); collectors.metrics_client.range.return_value = []
        metrics = await collectors.optional_metrics({"namespace": NS, "pod": POD}, {"nodes": []}, "cpu", NOW)
        self.assertFalse(metrics["latency_p95"]["available"])
        collectors.metrics_client.range.return_value = [Series({}, [(NOW, .2)])]
        metrics = await collectors.optional_metrics({"namespace": NS, "pod": POD}, {"nodes": []}, "cpu", NOW)
        self.assertTrue(metrics["latency_p95"]["available"])

    async def test_controller_logs_require_explicit_identity_and_log_scope(self):
        settings = Settings(kubernetes_url="https://kube.test", collect_application_logs=True, application_log_namespaces=("traefik",), ingress_controller_namespace="traefik", ingress_controller_selector="app=traefik")
        kube = FixtureKubernetes(settings=settings)
        async def get(path, params=None):
            if path.endswith("/pods"):
                return json.dumps({"items": [{"metadata": {"name": "controller"}, "spec": {"containers": [{"name": "traefik", "env": [{"name": "PASSWORD", "value": "controller-private-value"}]}]}}]}).encode()
            return b"upstream timeout password=controller-private-value"
        kube.get = get
        collectors = ScenarioCollectors(settings, kube)
        logs = await collectors.controller_logs(NOW)
        self.assertEqual(logs["status"], "collected")
        self.assertNotIn("controller-private-value", json.dumps(logs))
        collectors.metrics_client = AsyncMock(); collectors.metrics_client.range.return_value = [Series({}, [(NOW, 2)])]
        metrics = await collectors.optional_metrics({}, {"nodes": []}, "network", NOW)
        self.assertEqual(metrics["controller_request_rate"]["scope"], "controller_namespace_aggregate_not_route_specific")


class RevisionAndApiTests(unittest.TestCase):
    def test_additive_migration_preserves_preexisting_v011_records(self):
        import sqlite3
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory(prefix="sentinel-migration-") as directory:
            path = Path(directory)/"legacy.db"
            legacy = {"id": "original-id", "fingerprint": "original-fingerprint", "status": "retired", "first_detected": NOW-1000, "last_detected": NOW-900, "diagnosis": {"source": "deterministic", "status": "legacy"}}
            with sqlite3.connect(path) as connection:
                connection.execute("CREATE TABLE sentinel_incidents (id TEXT PRIMARY KEY,fingerprint TEXT UNIQUE NOT NULL,status TEXT NOT NULL,last_detected DOUBLE PRECISION NOT NULL,payload TEXT NOT NULL)")
                connection.execute("CREATE TABLE sentinel_audit (id TEXT PRIMARY KEY,incident_id TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL,event TEXT NOT NULL,payload TEXT NOT NULL)")
                connection.execute("INSERT INTO sentinel_incidents VALUES (?,?,?,?,?)", (legacy["id"], legacy["fingerprint"], legacy["status"], legacy["last_detected"], json.dumps(legacy)))
                connection.execute("INSERT INTO sentinel_audit VALUES (?,?,?,?,?)", ("original-audit", legacy["id"], NOW-900, "retired_resource", "{}"))
            connection.close()
            for _ in range(2):
                store = Store("sqlite:///"+str(path)); store.open()
                try:
                    record = store.get(legacy["id"])
                    self.assertEqual({k:record[k] for k in legacy}, legacy)
                    self.assertEqual(record["history"][0]["event"], "retired_resource")
                    self.assertEqual(store.investigation(legacy["id"])["status"], "not_investigated")
                finally:
                    store.close()
    def test_backward_compatible_open_and_revision_supersession(self):
        store = Store("sqlite:///:memory:"); store.open(); self.addCleanup(store.close)
        anomaly = make_anomaly("telemetry_gap", {"instance": "node", "metric_category": "cpu"})
        store.reconcile([anomaly], {}, NOW, set())
        item = store.list()[0]
        self.assertEqual(store.investigation(item["id"])["status"], "not_investigated")
        diagnosis = attach_report(anomaly, fallback(anomaly, "test"), NOW)
        store.reinvestigate(item["id"], diagnosis, anomaly.evidence, NOW+1)
        store.reinvestigate(item["id"], diagnosis, anomaly.evidence, NOW+2)
        record = store.investigation(item["id"])
        self.assertEqual(record["revision"], 2)
        self.assertEqual(record["revisions"][1]["status"], "superseded")
        self.assertEqual(record["supersedes"], record["revisions"][1]["id"])
        self.assertEqual([e["event"] for e in store.get(item["id"])["history"]], ["detected", "investigated", "investigated"])
        self.assertEqual(store.list()[0]["status"], "open")

    def test_authenticated_investigation_api_and_actual_rca(self):
        class Collector:
            async def collect(self, now):
                return collected()
        settings = Settings(database_url="sqlite:///:memory:", kubernetes_url="https://kube.test", api_token="token", scheduler_enabled=False)
        app = create_app(settings, collector=Collector())
        app.state.engine.kubernetes = FixtureKubernetes(settings=settings)
        with TestClient(app) as client, patch("sentinel.engine.time.time", return_value=NOW):
            headers = {"Authorization": "Bearer token"}
            self.assertEqual(client.post("/api/v1/incidents/unknown/investigate").status_code, 401)
            self.assertEqual(client.post("/api/v1/analysis/run", headers=headers).status_code, 200)
            item = client.get("/api/v1/incidents", headers=headers).json()["items"][0]
            first = client.get("/api/v1/incidents/"+item["id"]+"/investigation", headers=headers).json()
            self.assertEqual(first["rca"]["diagnosis_status"], "confirmed")
            self.assertEqual(first["rca"]["scenario"], "crashloop")
            models = client.get("/api/v1/investigation/models", headers=headers)
            self.assertEqual(models.status_code, 200)
            self.assertIn("models", models.json())
            again = client.post("/api/v1/incidents/"+item["id"]+"/investigate", headers=headers, json={"provider": "deterministic"})
            self.assertEqual(again.status_code, 200)
            self.assertEqual(again.json()["revision"], 2)
            self.assertEqual(again.json()["diagnosis"].get("executed_actions"), [])
            self.assertIn("duration_ms", again.json()["diagnosis"])
            self.assertIn("exit 1", again.json()["rca"]["most_likely_root_cause"])
            self.assertEqual(client.get("/api/v1/incidents/absent/investigation", headers=headers).status_code, 404)
            self.assertEqual(client.post("/api/v1/incidents/"+item["id"]+"/investigate", headers=headers).status_code, 429)

    def test_rca_rbac_grants_only_required_reads(self):
        from pathlib import Path
        import re
        text = (Path(__file__).resolve().parents[1]/"deploy"/"v0.2.0"/"rca-read-rbac.yaml").read_text()
        for verbs in re.findall(r"verbs:\s*\[([^]]*)\]", text):
            self.assertTrue(set(re.findall(r'"([^"]+)"', verbs)) <= {"get", "list"})
        for forbidden in ('"secrets"', "pods/exec", "cluster-admin", '"*"', "pods/log"):
            self.assertNotIn(forbidden, text)


class SecondPassTests(unittest.IsolatedAsyncioTestCase):
    async def test_bounded_approved_second_pass_and_call_budget(self):
        class Collector:
            async def collect(self, now):
                return Collection(series={"pg_up": [Series({"instance": "db"}, [(NOW-i*300, 0) for i in reversed(range(4))])]})
        class Model:
            calls = 0
            async def investigate(self, anomaly):
                self.calls += 1
                return {"source": "model", "status": "unverified_advisory", "evidence_requests": ["service_backends"], "hypotheses": [], "alternatives": [], "investigation_steps": [], "remediation_recommendations": [], "uncertainty": "Insufficient evidence"}
        for limit in (1, 2):
            db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
            model = Model(); engine = Engine(Settings(llm_max_calls=limit), Collector(), db, model)
            with patch("sentinel.engine.time.time", return_value=NOW):
                result = await engine.run()
            self.assertEqual(result["status"], "completed")
            self.assertEqual(model.calls, limit)
            self.assertEqual(db.list()[0]["diagnosis"]["rca"]["diagnosis_status"], "insufficient_evidence")

    async def test_arbitrary_operation_is_never_executed(self):
        kube = FixtureKubernetes()
        package = await ScenarioCollectors(kube.s, kube).collect(finding(), collected(), NOW, requested=["exec rm -rf /"])
        self.assertEqual(package["unavailable"][0]["reason"], "unapproved_evidence_operation")
        self.assertEqual(kube.calls, [])

    async def test_unmatched_node_selector_is_confirmed_for_pending_pods(self):
        pod = pod_fixture(command=["app"])
        pod["spec"]["nodeSelector"] = {"sentinel.aurowise.com/no-such-node": "true"}
        pod["status"]["phase"] = "Pending"
        pod["status"]["conditions"] = [{"type": "PodScheduled", "status": "False", "reason": "Unschedulable", "message": "0/6 nodes are available: 6 node(s) didn't match Pod's node affinity/selector."}]
        kube = FixtureKubernetes(pod=pod)
        anomaly = make_anomaly("pod_pending", {"namespace": NS, "pod": POD})
        anomaly.evidence["context"] = await ScenarioCollectors(kube.s, kube).collect(anomaly, Collection(), NOW)
        report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
        self.assertEqual(report["diagnosis_status"], "confirmed")
        self.assertIn("unmatched_scheduling_constraint", {f["category"] for f in anomaly.evidence["context"]["findings"]})
        self.assertIn("node selector", report["most_likely_root_cause"].lower())

    async def test_image_pull_is_preferred_over_rollout_deadline(self):
        pod = pod_fixture(command=["app"], waiting="ImagePullBackOff")
        pod["metadata"]["ownerReferences"] = [owner("ReplicaSet", "app-new")]
        pod["status"]["containerStatuses"][0]["state"]["waiting"] = {"reason": "ImagePullBackOff", "message": "Back-off pulling image"}
        deployment = obj("Deployment", "app", {"replicas": 1, "selector": {"matchLabels": {"app": "demo"}}}, {"availableReplicas": 0, "conditions": [{"type": "Progressing", "status": "False", "reason": "ProgressDeadlineExceeded", "message": "timed out"}]})
        replica = obj("ReplicaSet", "app-new", owners=[owner("Deployment", "app")])
        objects = {
            f"/apis/apps/v1/namespaces/{NS}/deployments/app": deployment,
            f"/apis/apps/v1/namespaces/{NS}/replicasets/app-new": replica,
            f"/api/v1/namespaces/{NS}/pods": {"items": [pod]},
            f"/api/v1/namespaces/{NS}/pods/{POD}": pod,
        }
        kube = FixtureKubernetes(pod=pod, objects=objects)
        anomaly = make_anomaly("workload_unavailable", {"namespace": NS, "deployment": "app"})
        anomaly.evidence["context"] = await ScenarioCollectors(kube.s, kube).collect(anomaly, collected(), NOW)
        report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
        self.assertEqual(report["diagnosis_status"], "confirmed")
        self.assertIn("image", report["most_likely_root_cause"].lower())
        self.assertNotIn("progress deadline", report["most_likely_root_cause"].lower())

    async def test_failed_readiness_is_named_from_pod_ready_condition(self):
        pod = pod_fixture(command=["app"])
        pod["spec"]["containers"][0]["readinessProbe"] = {"httpGet": {"path": "/ready", "port": 8080}}
        pod["status"]["conditions"] = [{"type": "Ready", "status": "False", "reason": "ContainersNotReady"}]
        pod["status"]["containerStatuses"][0]["ready"] = False
        pod["status"]["containerStatuses"][0]["state"] = {"running": {"startedAt": "2026-01-01T00:00:00Z"}}
        pod["status"]["containerStatuses"][0]["restartCount"] = 0
        kube = FixtureKubernetes(pod=pod)
        anomaly = make_anomaly("pod_not_ready", {"namespace": NS, "pod": POD, "container": CONTAINER})
        anomaly.evidence["context"] = await ScenarioCollectors(kube.s, kube).collect(anomaly, Collection(), NOW)
        report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
        self.assertIn("failed_readiness_probe", {f["category"] for f in anomaly.evidence["context"]["findings"]})
        self.assertIn("readiness", report["most_likely_root_cause"].lower())

    async def test_missing_dependency_requires_configured_reference_and_empty_endpoints(self):
        pod = pod_fixture(command=["sh", "-c", "wget -T 2 -q -O - http://missing-dependency:8080/; exit 1"])
        objects = {
            f"/api/v1/namespaces/{NS}/services/missing-dependency": obj("Service", "missing-dependency", {"selector": {"app": "missing-dependency-backend"}, "ports": [{"port": 8080}]}),
            f"/apis/discovery.k8s.io/v1/namespaces/{NS}/endpointslices": {"items": []},
        }
        kube = FixtureKubernetes(pod=pod, objects=objects)
        anomaly = make_anomaly("pod_error", {"namespace": NS, "pod": POD, "container": CONTAINER})
        anomaly.evidence["kubernetes"] = await kube.failure_context(anomaly, NOW)
        anomaly.evidence["context"] = await ScenarioCollectors(kube.s, kube).collect(anomaly, collected(), NOW)
        report = attach_report(anomaly, fallback(anomaly, "test"), NOW)["rca"]
        self.assertIn("no_ready_endpoints", {f["category"] for f in anomaly.evidence["context"]["findings"]})
        self.assertIn("endpoint", report["most_likely_root_cause"].lower())
        lone = make_anomaly("pod_error", {"namespace": NS, "pod": POD, "container": CONTAINER})
        lone.evidence["kubernetes"] = await FixtureKubernetes(pod=pod_fixture(command=["app"])).failure_context(lone, NOW)
        lone_report = attach_report(lone, fallback(lone, "test"), NOW)["rca"]
        self.assertNotEqual(lone_report.get("underlying_cause"), report.get("underlying_cause"))
        self.assertNotIn("no_ready_endpoints", lone_report["most_likely_root_cause"].lower())

    async def test_investigation_timeout_is_explicit(self):
        import asyncio
        kube = FixtureKubernetes()
        async def slow(*args, **kwargs):
            await asyncio.sleep(.1)
        kube.get = slow
        package = await ScenarioCollectors(Settings(kubernetes_url="https://kube.test", investigation_timeout=.01), kube).collect(finding(), collected(), NOW)
        self.assertTrue(any(u["reason"] == "investigation_timeout" for u in package["unavailable"]))
