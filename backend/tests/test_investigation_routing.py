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
