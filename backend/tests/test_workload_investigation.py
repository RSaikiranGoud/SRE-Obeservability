import copy
import json
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch
import httpx
from sentinel.config import Settings
from sentinel.engine import Engine
from sentinel.investigation import Investigator, safe_evidence
from sentinel.kubernetes import KubernetesEvidence
from sentinel.models import Anomaly, Collection, Series
from sentinel.redaction import Redactor
from sentinel.storage import Store
from sentinel.workload_investigation import explicit_exit_one, assess_failure, failure_metrics

NOW = 1800000000
NS, POD, CONTAINER = "cert-manager", "crashloop-demo", "crashloop-demo"
COMMAND = ["sh", "-c", "echo 'Intentional crash test'; exit 1"]


def iso(at):
    return datetime.fromtimestamp(at, timezone.utc).isoformat().replace("+00:00", "Z")


def pod_fixture(command=None, reason="Error", code=1, waiting="CrashLoopBackOff"):
    return {"apiVersion": "v1", "kind": "Pod", "metadata": {"name": POD, "namespace": NS, "uid": "demo-pod-uid", "creationTimestamp": iso(NOW-7200), "labels": {"app": "demo"}},
            "spec": {"nodeName": "k8s-worker03", "serviceAccountName": "default", "containers": [{"name": CONTAINER, "image": "busybox:1.36.1", "command": COMMAND if command is None else command, "args": [], "resources": {"requests": {"cpu": "10m", "memory": "16Mi"}, "limits": {"memory": "128Mi"}}}]},
            "status": {"phase": "Running", "containerStatuses": [{"name": CONTAINER, "ready": False, "restartCount": 8, "state": {"waiting": {"reason": waiting, "message": "back-off restarting failed container"}}, "lastState": {"terminated": {"reason": reason, "exitCode": code, "startedAt": iso(NOW-62), "finishedAt": iso(NOW-60)}}}]}}


def event(reason="Killing", message="Container crashloop-demo failed liveness probe, will be restarted.", uid="demo-pod-uid", container=CONTAINER, at=NOW-60):
    return {"reason": reason, "message": message, "count": 2, "lastTimestamp": iso(at), "involvedObject": {"kind": "Pod", "name": POD, "uid": uid, "fieldPath": "spec.containers{"+container+"}"}}


class FixtureKubernetes(KubernetesEvidence):
    def __init__(self, settings=None, pod=None, events=None, logs="Intentional crash test", objects=None):
        super().__init__(settings or Settings(kubernetes_url="https://kube.test"))
        self.pod = copy.deepcopy(pod if pod is not None else pod_fixture())
        self.events, self.logs = copy.deepcopy(events or []), logs
        self.objects, self.calls = objects or {}, []
        self.deny_events = self.deny_logs = False

    async def get(self, path, params=None):
        self.calls.append(("GET", path, copy.deepcopy(params)))
        if path.endswith("/log"):
            if self.deny_logs:
                response = httpx.Response(403, request=httpx.Request("GET", "https://kube.test"+path)); response.raise_for_status()
            return self.logs.encode()
        if path.endswith("/events"):
            if self.deny_events:
                raise OSError("not available")
            return json.dumps({"items": self.events}).encode()
        if path == f"/api/v1/namespaces/{NS}/pods/{POD}":
            return json.dumps(self.pod).encode()
        if path in self.objects:
            return json.dumps(self.objects[path]).encode()
        if path.endswith(("/pods", "/services", "/replicasets", "/endpointslices", "/ingresses", "/httproutes", "/networkpolicies")):
            return b'{"items":[]}'
        response = httpx.Response(404, request=httpx.Request("GET", "https://kube.test"+path)); response.raise_for_status()


def finding(category="pod_error"):
    return Anomaly(category, "critical", {"namespace": NS, "pod": POD, "container": CONTAINER, "cluster": "aurowise"}, "Container is repeatedly restarting", {})


def collected():
    labels = {"namespace": NS, "pod": POD, "container": CONTAINER}
    points = [(NOW-i*300, 1) for i in reversed(range(5))]
    return Collection(series={"pod_error": [Series({**labels, "reason": "CrashLoopBackOff"}, points)], "restarts": [Series(labels, [(t, 8) for t,_ in points])], "cpu": [Series(labels, [(t,.01) for t,_ in points])], "memory": [Series(labels, [(t,4*1024**2) for t,_ in points])], "identity": [Series({**labels, "uid": "demo-pod-uid"}, [(NOW, 1)])]})


class CommandTests(unittest.TestCase):
    def test_actual_shell_exit_and_split_args(self):
        self.assertTrue(explicit_exit_one(COMMAND, []))
        self.assertTrue(explicit_exit_one(["sh", "-c"], [COMMAND[2]]))

    def test_quoted_or_conditional_exit_is_not_claimed(self):
        for script in ("echo 'exit 1'", "echo ';' exit 1", "echo #comment; exit 1", "false && exit 1", "true || exit 1", "if false; then exit 1; fi", "echo ok | exit 1", "echo $(exit 1)", "echo `exit 1`", "echo ok; exit 0", "echo 'Intentional crash test'; sleep 3600"):
            self.assertFalse(explicit_exit_one(["sh", "-c", script], []), script)

    def test_image_default_entrypoint_and_exit_binary_are_unknown(self):
        self.assertFalse(explicit_exit_one([], ["sh", "-c", "exit 1"]))
        self.assertFalse(explicit_exit_one(["exit", "1"], []))


class WorkloadEvidenceTests(unittest.IsolatedAsyncioTestCase):
    async def context(self, kube):
        return await kube.correlate(finding(), NOW)

    async def test_explicit_exit_beats_unrelated_probe_speculation(self):
        fixture = pod_fixture()
        fixture["spec"]["containers"][0]["livenessProbe"] = {"exec": {"command": ["true"]}}
        kube = FixtureKubernetes(pod=fixture, events=[event()])
        context = await self.context(kube)
        root = assess_failure(context)
        self.assertEqual(root["category"], "intentional_exit")
        self.assertTrue(root["confirmed"])
        self.assertIn("deliberately terminating with exit code 1", root["explanation"])
        self.assertNotIn("probe", root["recommendation"])
        self.assertEqual(context["container"]["image"], "busybox:1.36.1")
        self.assertFalse(context["container"]["ready"])
        self.assertEqual(context["container"]["restart_count"], 8)

    async def test_oom_reason_is_authoritative_even_with_exit_command(self):
        context = await self.context(FixtureKubernetes(pod=pod_fixture(reason="OOMKilled", code=137)))
        self.assertEqual(assess_failure(context)["category"], "oom_kill")

    async def test_137_alone_is_not_confirmed_oom(self):
        context = await self.context(FixtureKubernetes(pod=pod_fixture(command=["app"], code=137)))
        self.assertEqual(assess_failure(context)["category"], "application_exit")
        self.assertFalse(assess_failure(context)["confirmed"])

    async def test_liveness_killing_event_requires_correct_container_uid_and_time(self):
        fixture = pod_fixture(command=["app"], code=137)
        fixture["spec"]["containers"][0]["livenessProbe"] = {"httpGet": {"path": "/health", "port": 8000}}
        context = await self.context(FixtureKubernetes(pod=fixture, events=[event()]))
        self.assertEqual(assess_failure(context)["category"], "failed_probe")
        for bad in (event(uid="previous-pod"), event(container="sidecar"), event(at=NOW-1800)):
            context = await self.context(FixtureKubernetes(pod=fixture, events=[bad]))
            self.assertNotEqual(assess_failure(context)["category"], "failed_probe")

    async def test_readiness_failure_does_not_explain_restart(self):
        fixture = pod_fixture(command=["app"])
        fixture["spec"]["containers"][0]["readinessProbe"] = {"httpGet": {"path": "/ready", "port": 8000}}
        context = await self.context(FixtureKubernetes(pod=fixture, events=[event("Unhealthy", "Readiness probe failed: connection refused")]))
        self.assertEqual(assess_failure(context)["category"], "application_exit")

    async def test_unscoped_event_text_does_not_reach_model(self):
        noisy = event("Killing", "misleading-unscoped-event", uid="")
        context = await self.context(FixtureKubernetes(pod=pod_fixture(command=["app"]), events=[noisy]))
        anomaly = finding(); anomaly.evidence["kubernetes"] = context
        self.assertNotIn("misleading-unscoped-event", json.dumps(safe_evidence(anomaly)))
        self.assertNotEqual(assess_failure(context)["category"], "failed_probe")

    async def test_image_and_missing_configuration_are_distinguished(self):
        for waiting, message, expected in (("ImagePullBackOff", "back-off pulling image", "image_error"), ("CreateContainerConfigError", 'secret "required-secret" not found', "missing_configuration")):
            fixture = pod_fixture(command=["app"], waiting=waiting)
            fixture["status"]["containerStatuses"][0]["state"]["waiting"]["message"] = message
            context = await self.context(FixtureKubernetes(pod=fixture))
            self.assertEqual(assess_failure(context)["category"], expected)

    async def test_previous_logs_disabled_and_namespace_gate(self):
        for settings in (Settings(kubernetes_url="https://kube.test"), Settings(kubernetes_url="https://kube.test", collect_previous_logs=True, previous_log_namespaces=("other",))):
            kube = FixtureKubernetes(settings=settings)
            context = await self.context(kube)
            self.assertFalse(any(path.endswith("/log") for _,path,_ in kube.calls))
            self.assertNotEqual(context["previous_logs"]["status"], "collected")

    async def test_opt_in_previous_logs_and_rbac_denial(self):
        settings = Settings(kubernetes_url="https://kube.test", collect_previous_logs=True, previous_log_namespaces=(NS,))
        kube = FixtureKubernetes(settings=settings, logs="connection refused PASSWORD=never-share")
        context = await self.context(kube)
        request = next(params for _,path,params in kube.calls if path.endswith("/log"))
        self.assertEqual(request["previous"], "true")
        self.assertEqual(request["container"], CONTAINER)
        self.assertNotIn("never-share", json.dumps(context))
        self.assertEqual(context["previous_logs"]["status"], "collected")
        kube.deny_logs = True
        context = await self.context(kube)
        self.assertEqual(context["previous_logs"]["status"], "rbac_denied")

    async def test_dependency_logs_remain_provisional(self):
        settings = Settings(kubernetes_url="https://kube.test", collect_previous_logs=True, previous_log_namespaces=(NS,))
        context = await self.context(FixtureKubernetes(settings=settings, pod=pod_fixture(command=["app"]), logs="connection refused"))
        root = assess_failure(context)
        self.assertEqual(root["category"], "dependency_failure")
        self.assertFalse(root["confirmed"])

    async def test_event_failure_does_not_hide_command_evidence(self):
        kube = FixtureKubernetes(); kube.deny_events = True
        context = await self.context(kube)
        self.assertEqual(context["events_error"], "events_unavailable")
        self.assertEqual(assess_failure(context)["category"], "intentional_exit")

    async def test_multiple_containers_do_not_guess_target(self):
        fixture = pod_fixture()
        fixture["spec"]["containers"].append({"name": "sidecar", "image": "other"})
        anomaly = finding(); anomaly.resource.pop("container")
        context = await FixtureKubernetes(pod=fixture).correlate(anomaly, NOW)
        self.assertEqual(context["container_selection"], "ambiguous_or_missing")
        self.assertNotIn("container", context)

    async def test_metrics_aligned_to_failure_and_identity(self):
        context = await self.context(FixtureKubernetes())
        metrics = failure_metrics(collected(), finding().resource, context, NOW)
        self.assertTrue(metrics["available"])
        self.assertTrue(metrics["pod_identity_verified"])
        data = collected(); data.series["identity"][0].labels["uid"] = "old-uid"
        self.assertEqual(failure_metrics(data, finding().resource, context, NOW)["reason"], "pod_uid_mismatch")


class SecurityTests(unittest.TestCase):
    def test_credentials_urls_and_opaque_values_are_redacted(self):
        settings = Settings(api_token="dedicated-sentinel-token", litellm_key="my-private-model-key")
        redact = Redactor(settings, {"env": [{"name": "DB_PASSWORD", "value": "env-password-value"}]})
        raw = "token=hidden-token password=hidden-pass Authorization: Bearer abc.def.ghi https://user:secret@host/path env-password-value dedicated-sentinel-token"
        clean = redact.text(raw)
        for secret in ("hidden-token", "hidden-pass", "abc.def.ghi", "user:secret", "env-password-value", "dedicated-sentinel-token"):
            self.assertNotIn(secret, clean)
        self.assertEqual(redact.argv(["app", "--password", "short", "--api-key=api-secret"]), ["app", "--password", "[REDACTED]", "--api-key=[REDACTED]"])


class EndToEndWorkloadTests(unittest.IsolatedAsyncioTestCase):
    async def test_detection_to_persisted_rca_for_mandatory_demo(self):
        class Collector:
            async def collect(self, now):
                return collected()
        settings = Settings(kubernetes_url="https://kube.test", llm_max_calls=0)
        db = Store("sqlite:///:memory:"); db.open(); self.addCleanup(db.close)
        model = AsyncMock()
        engine = Engine(settings, Collector(), db, model)
        engine.kubernetes = FixtureKubernetes(settings=settings)
        with patch("sentinel.engine.time.time", return_value=NOW):
            result = await engine.run()
        self.assertEqual(result["status"], "completed")
        self.assertEqual(result["detected"], 2)
        for incident in db.list():
            diagnosis = incident["diagnosis"]
            self.assertEqual(diagnosis["root_cause"]["category"], "intentional_exit")
            self.assertEqual(diagnosis["rca"]["diagnosis_status"], "confirmed")
            self.assertIn("exit 1", diagnosis["rca"]["most_likely_root_cause"])
            self.assertEqual(diagnosis["remediation_recommendations"], ["Remove the deliberate failure from the workload command or remove the test workload after validation."])
            self.assertTrue(db.investigation(incident["id"])["evidence"]["failure_metrics"]["available"])
            self.assertTrue(diagnosis["rca"]["supporting_evidence"])
            self.assertTrue(any(m.get("operation") == "previous_logs" for m in diagnosis["rca"]["missing_evidence"]))
            self.assertEqual(diagnosis["executed_actions"], [])
        model.investigate.assert_not_called()
        pod_reads = [path for _,path,_ in engine.kubernetes.calls if path == f"/api/v1/namespaces/{NS}/pods/{POD}"]
        self.assertLessEqual(len(pod_reads), 2)
        self.assertFalse(any("/secrets" in path or "/exec" in path or path.endswith("/log") for _,path,_ in engine.kubernetes.calls))

    async def test_redacted_structured_facts_only_reach_model(self):
        fixture = pod_fixture(command=["app", "--password", "sensitive-argument"])
        fixture["spec"]["containers"][0]["env"] = [{"name": "API_TOKEN", "value": "private-env-token"}]
        kube = FixtureKubernetes(pod=fixture, events=[event("Failed", "password=hidden-event-secret")])
        anomaly = finding(); anomaly.evidence["kubernetes"] = await kube.correlate(anomaly, NOW)
        payload = json.dumps(safe_evidence(anomaly))
        for secret in ("sensitive-argument", "private-env-token", "hidden-event-secret"):
            self.assertNotIn(secret, payload)
        seen = []
        answer = {"impact": "Container exits", "hypotheses": [{"cause": "Application error", "confidence": .6, "evidence_refs": ["evidence.kubernetes.container.previous_termination.exit_code"]}], "alternatives": [], "investigation_steps": ["Inspect sanitized application evidence"], "remediation_recommendations": ["Increase memory limits and change liveness probe"], "uncertainty": "Unknown"}
        def handler(req):
            seen.append(req.content.decode())
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(answer)}}]})
        result = await Investigator(Settings(litellm_url="https://llm.test/v1", litellm_model="configured"), httpx.MockTransport(handler)).investigate(anomaly)
        self.assertEqual(result["status"], "unsupported_operational_recommendation")
        self.assertNotIn("Increase memory", json.dumps(result))
        self.assertNotIn("sensitive-argument", seen[0])
