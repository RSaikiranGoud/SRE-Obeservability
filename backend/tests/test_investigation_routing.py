import json
import unittest
import httpx
from sentinel.config import Settings
from sentinel.investigation import Investigator
from sentinel.models import Anomaly
from sentinel.rca import attach_report


def memory_anomaly():
    return Anomaly(
        "memory_growth",
        "warning",
        {"namespace": "demo", "pod": "api", "container": "api"},
        "Persistent memory growth; a leak is a hypothesis requiring allocation and workload evidence.",
        {"recent": {"latest": 500000000, "samples": 12}, "leak_confirmed": False, "context": {"scenario": "memory", "metrics": {}, "unavailable": [], "findings": []}},
        0.65,
    )


def crashloop_anomaly():
    return Anomaly(
        "pod_error",
        "critical",
        {"namespace": "cert-manager", "pod": "crashloop-demo", "container": "crashloop-demo"},
        "Container is repeatedly restarting",
        {"kubernetes": {"container_selection": "matched", "container": {"name": "crashloop-demo", "command": ["sh", "-c", "exit 1"], "args": [], "startup": {"explicit_exit_1": True}, "waiting": {"reason": "CrashLoopBackOff"}, "previous_termination": {"reason": "Error", "exit_code": 1}, "restart_count": 8}, "events": [], "failure_signals": {}}},
    )


class InvestigationRoutingTests(unittest.IsolatedAsyncioTestCase):
    def settings(self, **kwargs):
        return Settings(litellm_url="https://llm.test/v1", litellm_model="configured-model", litellm_key="test-private-key", **kwargs)

    def transport(self, answer, status=200, finish="stop"):
        def handler(request):
            if status != 200:
                return httpx.Response(status, json={"error": "rate_limited"})
            return httpx.Response(200, json={"choices": [{"finish_reason": finish, "message": {"content": json.dumps(answer)}}]})
        return httpx.MockTransport(handler)

    async def test_observational_restart_wording_does_not_discard_memory_hypothesis(self):
        answer = {"impact": "Memory grew above baseline.", "hypotheses": [{"cause": "Working set increased over the observation window", "evidence_refs": ["evidence.recent.latest"], "confidence": 0.6}], "alternatives": ["Cache growth"], "investigation_steps": ["Check current pod status and restart counts"], "remediation_recommendations": ["Monitor memory utilisation"], "uncertainty": "A leak is not confirmed"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(memory_anomaly())
        self.assertEqual(result["source"], "model")
        self.assertEqual(result["hypotheses"][0]["cause"], "Working set increased over the observation window")
        self.assertEqual(result["executed_actions"], [])
        self.assertNotIn("Check current pod status and restart counts", json.dumps(result.get("investigation_steps")))

    async def test_operational_restart_recommendation_still_falls_back(self):
        answer = {"impact": "Memory grew above baseline.", "hypotheses": [{"cause": "Working set increased over the observation window", "evidence_refs": ["evidence.recent.latest"], "confidence": 0.6}], "alternatives": [], "investigation_steps": ["Restart the pod to clear memory"], "remediation_recommendations": ["Restart the exporter"], "uncertainty": "Unknown"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(memory_anomaly())
        self.assertEqual(result["source"], "deterministic")
        self.assertEqual(result["status"], "unsupported_operational_recommendation")
        self.assertNotIn("Restart the pod", json.dumps(result))

    async def test_confirmed_crashloop_skips_the_model(self):
        called = []

        def handler(request):
            called.append(True)
            return httpx.Response(500)

        result = await Investigator(self.settings(), httpx.MockTransport(handler)).investigate(crashloop_anomaly())
        self.assertEqual(called, [])
        self.assertEqual(result["source"], "deterministic")
        self.assertEqual(result["routing"], "deterministic_confirmed")

    async def test_telemetry_gap_records_missing_telemetry_routing(self):
        answer = {"impact": "Telemetry is incomplete", "hypotheses": [{"cause": "Unknown scrape or resource lifecycle issue", "evidence_refs": ["evidence.group.gap_count"], "confidence": 0.4}], "alternatives": ["Resource lifecycle"], "investigation_steps": ["Inspect current inventory"], "remediation_recommendations": ["Compare host interface inventory and scrape timestamps before assigning a cause"], "uncertainty": "No cause is proven"}
        finding = Anomaly("telemetry_gap", "warning", {}, "Grouped gaps", {"group": {"gap_count": 11}})
        result = await Investigator(self.settings(), self.transport(answer)).investigate(finding)
        self.assertEqual(result["routing"], "missing_critical_telemetry")
        report = attach_report(finding, result, 1)
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")
        self.assertEqual(result["executed_actions"], [])

    async def test_contradictory_normal_baseline_claim_is_not_promoted(self):
        anomaly = Anomaly("network_errors", "warning", {"instance": "k8s-worker03", "device": "eth0"}, "Network errors exceed 1% with meaningful packet traffic.", {"recent": {"median": 5, "latest": 5}, "baseline": {"median": 5, "p99": 5}, "context": {"scenario": "network", "metrics": {}, "unavailable": [], "findings": []}})
        answer = {"impact": "Network errors observed", "hypotheses": [{"cause": "Network errors remain consistent with normal baseline operations, showing no abnormal spikes.", "evidence_refs": ["evidence.recent.median", "evidence.baseline.median"], "confidence": 0.8}], "alternatives": [], "investigation_steps": ["Compare interface counters"], "remediation_recommendations": ["Review the interface with the network owner"], "uncertainty": "No path test was performed"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(anomaly)
        report = attach_report(anomaly, result, 1)
        self.assertNotEqual(report["rca"]["diagnosis_status"], "probable")
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")

    async def test_rate_limit_retries_once_then_falls_back(self):
        calls = {"count": 0}
        answer = {"impact": "Memory grew", "hypotheses": [{"cause": "Working set increased", "evidence_refs": ["evidence.recent.latest"], "confidence": 0.6}], "alternatives": [], "investigation_steps": ["Compare allocation evidence"], "remediation_recommendations": ["Review retention after owner confirmation"], "uncertainty": "A leak is not confirmed"}

        def handler(request):
            calls["count"] += 1
            if calls["count"] == 1:
                return httpx.Response(429, json={"error": "rate_limited"})
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(answer)}}]})

        result = await Investigator(self.settings(), httpx.MockTransport(handler)).investigate(memory_anomaly())
        self.assertEqual(calls["count"], 2)
        self.assertEqual(result["source"], "model")
        report = attach_report(memory_anomaly(), result, 1)
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")


class EvidenceGroundingTests(unittest.IsolatedAsyncioTestCase):
    def settings(self):
        return Settings(litellm_url="https://llm.test/v1", litellm_model="configured-model", litellm_key="test-private-key")

    def transport(self, answer):
        return httpx.MockTransport(lambda request: httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(answer)}}]}))

    def storage_anomaly(self):
        return Anomaly(
            "pvc_failure",
            "critical",
            {"namespace": "cert-manager", "pod": "crashloop-demo", "pvc": "data"},
            "Scenario observation: pvc_failure",
            {"context": {"scenario": "storage", "graph": {"nodes": [{"resource": {"kind": "Pod", "name": "crashloop-demo"}, "facts": {"node": "k8s-worker03", "csi_driver": "driver.longhorn.io"}}], "unavailable": [{"resource": {"kind": "Node", "name": "k8s-worker03"}, "reason": "not_found"}]}, "metrics": {"csi_longhorn_health": {"available": False, "reason": "no_validated_volume_metric_mapping"}, "latency_error_metrics": {"available": False, "reason": "no_validated_workload_latency_or_error_mapping"}}, "unavailable": [{"resource": {"kind": "Node", "name": "k8s-worker03"}, "reason": "not_found"}], "findings": []}},
        )

    async def test_not_found_node_does_not_support_removed_or_cordoned_cause(self):
        answer = {"impact": "Storage path unclear", "hypotheses": [{"cause": "The worker node hosting the pod has been removed, cordoned, or experienced a cluster registration issue.", "evidence_refs": ["evidence.context.graph.unavailable.0.reason", "evidence.context.graph.unavailable.0.resource.name", "evidence.context.graph.nodes.0.facts.node"], "confidence": 0.85}], "alternatives": [], "investigation_steps": ["Inspect claim binding and mount events"], "remediation_recommendations": ["Have the storage owner diagnose the recorded condition"], "uncertainty": "Node read returned not_found"}
        anomaly = self.storage_anomaly()
        result = await Investigator(self.settings(), self.transport(answer)).investigate(anomaly)
        report = attach_report(anomaly, result, 1)
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")
        self.assertNotIn("cordoned", report["rca"]["most_likely_root_cause"].lower())
        self.assertNotIn("removed", report["rca"]["most_likely_root_cause"].lower())
        self.assertEqual(result["executed_actions"], [])

    async def test_csi_driver_identity_does_not_support_connectivity_failure(self):
        answer = {"impact": "Storage path unclear", "hypotheses": [{"cause": "Longhorn CSI storage provisioner connectivity or volume attachment is hindered due to missing or disconnected node states.", "evidence_refs": ["evidence.context.graph.nodes.0.facts.csi_driver", "evidence.context.graph.unavailable.0.reason"], "confidence": 0.7}], "alternatives": [], "investigation_steps": ["Inspect claim binding and mount events"], "remediation_recommendations": ["Have the storage owner diagnose the recorded condition"], "uncertainty": "No volume health metric is mapped"}
        anomaly = self.storage_anomaly()
        result = await Investigator(self.settings(), self.transport(answer)).investigate(anomaly)
        report = attach_report(anomaly, result, 1)
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")
        self.assertNotIn("connectivity", report["rca"]["most_likely_root_cause"].lower())

    async def test_cpu_saturation_symptom_restatement_stays_insufficient(self):
        anomaly = Anomaly("cpu_saturation", "critical", {"namespace": "demo", "pod": "api"}, "CPU has remained close to available capacity for at least ten minutes.", {"recent": {"median": 2.0, "latest": 2.0}, "capacity": 2, "context": {"scenario": "cpu", "metrics": {"cpu": {"available": True, "peak": 2}}, "unavailable": [], "findings": []}})
        answer = {"impact": "CPU is saturated", "hypotheses": [{"cause": "The workload is fully utilizing its allocated CPU capacity.", "evidence_refs": ["evidence.recent.median", "evidence.capacity", "evidence.context.metrics.cpu.peak"], "confidence": 0.8}], "alternatives": [], "investigation_steps": ["Compare throttling and node headroom"], "remediation_recommendations": ["Review capacity after owner confirmation"], "uncertainty": "Initiating cause is unknown"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(anomaly)
        report = attach_report(anomaly, result, 1)
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")
        self.assertEqual(report["rca"]["root_cause_confidence"], 0.3)

    async def test_rejected_unsupported_claim_preserves_deterministic_insufficient_rca(self):
        anomaly = self.storage_anomaly()
        answer = {"impact": "Storage path unclear", "hypotheses": [{"cause": "The worker node has been removed or cordoned.", "evidence_refs": ["evidence.context.graph.unavailable.0.reason"], "confidence": 0.9}], "alternatives": [], "investigation_steps": ["Inspect claim binding"], "remediation_recommendations": ["Have the storage owner diagnose the recorded condition"], "uncertainty": "Node read returned not_found"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(anomaly)
        report = attach_report(anomaly, result, 1)
        self.assertEqual(result["source"], "deterministic")
        self.assertEqual(result["status"], "unsupported_causal_claim")
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")
        self.assertEqual(report["rca"]["executed_actions"], [])

    async def test_invented_resource_identity_is_rejected(self):
        anomaly = self.storage_anomaly()
        answer = {"impact": "Storage path unclear", "hypotheses": [{"cause": "The pod is scheduled on missing node k8s-worker99.", "evidence_refs": ["evidence.context.graph.nodes.0.facts.node"], "confidence": 0.8}], "alternatives": [], "investigation_steps": ["Inspect claim binding"], "remediation_recommendations": ["Have the storage owner diagnose the recorded condition"], "uncertainty": "Node identity is incomplete"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(anomaly)
        report = attach_report(anomaly, result, 1)
        self.assertEqual(result["status"], "unsupported_causal_claim")
        self.assertNotIn("k8s-worker99", report["rca"]["most_likely_root_cause"])
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")

    async def test_confirmed_leak_without_allocation_evidence_is_rejected(self):
        answer = {"impact": "Memory grew", "hypotheses": [{"cause": "The application has a confirmed memory leak.", "evidence_refs": ["evidence.recent.latest"], "confidence": 0.9}], "alternatives": [], "investigation_steps": ["Compare allocation evidence"], "remediation_recommendations": ["Review retention after owner confirmation"], "uncertainty": "Allocation profile is absent"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(memory_anomaly())
        report = attach_report(memory_anomaly(), result, 1)
        self.assertEqual(result["status"], "unsupported_causal_claim")
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")
        self.assertNotIn("confirmed memory leak", report["rca"]["most_likely_root_cause"].lower())

    async def test_unconfirmed_leak_wording_is_not_treated_as_a_confirmed_leak(self):
        answer = {"impact": "Memory grew", "hypotheses": [{"cause": "Progressive memory growth or an unconfirmed memory leak pattern over time.", "evidence_refs": ["evidence.recent.latest"], "confidence": 0.7}], "alternatives": [], "investigation_steps": ["Compare allocation evidence"], "remediation_recommendations": ["Review retention after owner confirmation"], "uncertainty": "A leak is not confirmed"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(memory_anomaly())
        report = attach_report(memory_anomaly(), result, 1)
        self.assertEqual(result["source"], "model")
        self.assertEqual(report["rca"]["diagnosis_status"], "insufficient_evidence")
        self.assertNotEqual(result["status"], "unsupported_causal_claim")

    async def test_unconfirmed_crashloop_exit_mechanism_can_remain_probable(self):
        anomaly = Anomaly(
            "pod_error",
            "critical",
            {"namespace": "cert-manager", "pod": "crashloop-demo", "container": "crashloop-demo"},
            "Container is repeatedly restarting",
            {"kubernetes": {"container_selection": "matched", "container": {"name": "crashloop-demo", "command": ["app"], "args": [], "waiting": {"reason": "CrashLoopBackOff"}, "previous_termination": {"reason": "Error", "exit_code": 1}, "restart_count": 8}, "events": [], "failure_signals": {}}},
        )
        answer = {"impact": "Container exits", "hypotheses": [{"cause": "The previous container exited with code 1.", "evidence_refs": ["evidence.kubernetes.container.previous_termination.exit_code"], "confidence": 0.7}], "alternatives": ["Application error"], "investigation_steps": ["Inspect sanitized application evidence"], "remediation_recommendations": ["Inspect application error handling"], "uncertainty": "The initiating application failure is not established"}
        result = await Investigator(self.settings(), self.transport(answer)).investigate(anomaly)
        report = attach_report(anomaly, result, 1)
        self.assertEqual(result["source"], "model")
        self.assertEqual(report["rca"]["diagnosis_status"], "probable")
        self.assertIn("exit", report["rca"]["most_likely_root_cause"].lower())
        self.assertNotEqual(report["rca"]["diagnosis_status"], "confirmed")
