"""Scenario selection and bounded read-only second-pass operations."""
import asyncio
import json
import time
import re
import httpx
from .resource_discovery import Discovery
from .redaction import Redactor
from .rca import scenario_for
from .models import Anomaly
from .workload_investigation import assess_failure, failure_metrics

APPROVED_OPERATIONS = frozenset({"pod_status", "events", "previous_logs", "node_state", "storage_state", "service_backends", "rollout_state", "application_logs", "controller_logs"})


class ScenarioCollectors:
    def __init__(self, settings, kubernetes, transport=None):
        self.s, self.kube, self.transport = settings, kubernetes, transport
        self.cache = {}
        self.metrics_client = None

    async def controller_logs(self, now):
        ns = self.s.ingress_controller_namespace
        if not self.s.collect_application_logs or ns not in self.s.application_log_namespaces or not self.s.ingress_controller_selector:
            return {"status": "controller_identity_or_log_access_unavailable"}
        try:
            data = json.loads(await self.kube.get("/api/v1/namespaces/"+ns+"/pods", {"labelSelector": self.s.ingress_controller_selector, "limit": 2}))
            pods = data.get("items", [])
            if len(pods) != 1 or data.get("metadata", {}).get("continue"):
                return {"status": "controller_selection_ambiguous"}
            pod = pods[0]
            containers = pod.get("spec", {}).get("containers", [])
            if len(containers) != 1:
                return {"status": "controller_container_ambiguous"}
            from urllib.parse import quote
            raw = await self.kube.get("/api/v1/namespaces/"+quote(ns, safe="")+"/pods/"+quote(pod["metadata"]["name"], safe="")+"/log", {"container": containers[0]["name"], "tailLines": 50, "limitBytes": 8192, "sinceSeconds": 900, "timestamps": "true"})
            return {"status": "collected", "observed_at": now, "excerpt": Redactor(self.s, containers[0]).text(raw.decode(errors="replace"), 4000), "scope": "configured_controller_only"}
        except (OSError, ValueError, KeyError, TypeError, httpx.HTTPError):
            return {"status": "controller_logs_unavailable_or_denied"}

    async def logs(self, resource, now, redact):
        ns, pod = resource.get("namespace"), resource.get("pod")
        if not self.s.collect_application_logs or ns not in self.s.application_log_namespaces:
            return {"status": "disabled_or_namespace_not_allowed"}
        if not self.s.loki_url or not ns or not pod:
            return {"status": "loki_or_resource_not_configured"}
        from .loki import Loki, LokiError
        try:
            result = await Loki(self.s, transport=self.transport).query_incident(resource, now, require_enabled=False)
        except LokiError as exc:
            reason = str(exc)
            if reason in {"log_response_budget_exceeded", "loki_query_failed"}:
                return {"status": reason}
            return {"status": "logs_unavailable"}
        except (OSError, ValueError, TypeError, httpx.HTTPError):
            return {"status": "logs_unavailable"}
        excerpt = redact.text(result.get("excerpt") or "", 4000)
        return {
            "status": "collected",
            "source": "loki",
            "untrusted": True,
            "observed_at": now,
            "start": result.get("start"),
            "end": result.get("end"),
            "excerpt": excerpt,
            "signals": self.kube.log_signals(excerpt),
            "limited": bool(result.get("limited")),
        }

    async def collect(self, anomaly, collection, now, requested=()):
        for key, entry in list(self.cache.items()):
            if not 0 <= now-entry[0] < min(self.s.scan_interval, 60):
                self.cache.pop(key, None)
        if any(operation not in APPROVED_OPERATIONS for operation in requested) or len(requested) > 2:
            return {"scenario": scenario_for(anomaly), "observed_at": now, "unavailable": [{"reason": "unapproved_evidence_operation"}], "findings": []}
        scene = scenario_for(anomaly)
        package = {"scenario": scene, "observed_at": now, "findings": [], "unavailable": [], "second_pass_operations": list(requested)}
        if scene == "telemetry" or (not anomaly.resource.get("namespace") and not anomaly.resource.get("node")):
            package["graph"] = {"nodes": [], "edges": [], "status": "not_applicable_or_resource_unmapped", "connectivity_tests": {"performed": False}}
            package["unavailable"].append({"operation": "relationships", "reason": "resource_unmapped_or_telemetry_only"})
            # Node or host telemetry can still carry scene metrics and explicit
            # unmapped diagnostics even when Kubernetes relationships are absent.
            if scene != "telemetry":
                package["metrics"] = self.metrics(collection, anomaly.resource, now, scene)
            return package
        discovery = Discovery(self.s, self.kube, now, self.cache)
        expected_uid = anomaly.evidence.get("kubernetes", {}).get("pod_uid")
        if expected_uid:
            for key, entry in list(self.cache.items()):
                if key[0].endswith("/pods/"+str(anomaly.resource.get("pod"))) and entry[1].get("metadata", {}).get("uid") != expected_uid:
                    self.cache.pop(key, None)
        try:
            async with asyncio.timeout(self.s.investigation_timeout):
                graph = await discovery.discover(anomaly.resource, scene, requested)
                package["graph"] = graph
                package["unavailable"].extend(graph["unavailable"])
                package["findings"] = self.correlate(graph, scene)
                revisions = [n for n in graph.get("nodes", []) if n["resource"]["kind"] == "ReplicaSet" and n["facts"].get("revision")]
                package["rollout_history"] = {"available": len(revisions) > 1, "source": "retained_replicaset_templates", "observations": [{"resource": n["resource"], "revision": n["facts"]["revision"], "created_at": n["facts"].get("created_at"), "containers": n["facts"].get("template_containers", [])} for n in revisions], "config_object_contents_history_available": False, "causal_rollout_change_confirmed": False}
                package["metrics"] = self.metrics(collection, anomaly.resource, now, scene)
                if self.metrics_client and scene in {"cpu", "memory", "storage", "network"}:
                    package["optional_metrics"] = await self.optional_metrics(anomaly.resource, graph, scene, now)
                if anomaly.resource.get("pod") and (scene in {"storage", "node", "deployment", "dependency"} or any(op in requested for op in ("pod_status", "events", "previous_logs"))):
                    state = await self.kube.failure_context(anomaly, now)
                    package["container_state"] = state
                    if state.get("failure_signals", {}).get("volume_mount_failure"):
                        package["findings"].insert(0, {"category": "volume_mount_failure", "confirmed": True, "confidence": .9, "statement": "A current, Pod-UID-matched Kubernetes event records a volume mount failure.", "recommendation": "Inspect the referenced claim/PV state, storage class and storage-controller events with the volume owner before proposing any storage change.", "evidence_refs": ["evidence.context.container_state.failure_signals.volume_mount_failure"]})
                if scene == "deployment":
                    package["related_failures"] = []
                    for key, raw in discovery.raw.items():
                        if key[0] != "Pod" or len(package["related_failures"]) >= 2:
                            continue
                        statuses = raw.get("status", {}).get("containerStatuses", [])
                        failed = next((c for c in statuses if c.get("state", {}).get("waiting") or c.get("restartCount", 0) >= 3), None)
                        if not failed:
                            continue
                        resource = {"namespace": key[1], "pod": key[2], "container": failed["name"]}
                        related = Anomaly("pod_error", anomaly.severity, resource, "Owned Pod failure", {})
                        state = await self.kube.failure_context(related, now)
                        assessment = assess_failure(state)
                        index = len(package["related_failures"])
                        package["related_failures"].append({"resource": {"kind": "Pod", "namespace": key[1], "name": key[2]}, "observed_at": now, "context": state, "metrics": failure_metrics(collection, resource, state, now)})
                        if assessment["confirmed"]:
                            refs = [ref.replace("evidence.kubernetes", f"evidence.context.related_failures.{index}.context") for ref in assessment["evidence_refs"]]
                            package["findings"].insert(0, {"category": assessment["category"], "confirmed": True, "confidence": assessment["confidence"], "statement": assessment["explanation"], "recommendation": assessment["recommendation"], "evidence_refs": refs})
                if scene in {"dependency", "deployment", "crashloop", "memory"} or "application_logs" in requested:
                    package["application_logs"] = await self.logs(anomaly.resource, now, discovery.redact)
                    if package["application_logs"]["status"] != "collected":
                        package["unavailable"].append({"operation": "application_logs", "reason": package["application_logs"]["status"]})
                if scene == "network":
                    package["unavailable"].append({"operation": "connectivity_test", "reason": "not_performed"})
                    package["controller_logs"] = await self.controller_logs(now)
                if "previous_logs" in requested:
                    package["previous_logs_request"] = {"allowed": self.s.collect_previous_logs and anomaly.resource.get("namespace") in self.s.previous_log_namespaces, "note": "RBAC must also authorize the GET; no permission escalation is attempted."}
        except TimeoutError:
            package["unavailable"].append({"operation": "investigation", "reason": "investigation_timeout"})
            package.setdefault("graph", discovery.package("partial_timeout"))
        return package

    async def optional_metrics(self, resource, graph, scene, now):
        from .prometheus import QueryError
        queries = {}
        if scene == "cpu" and resource.get("namespace") and resource.get("pod"):
            match = 'namespace='+json.dumps(resource["namespace"])+',pod='+json.dumps(resource["pod"])
            queries = {"latency_p95": 'histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket{'+match+'}[5m])))', "http_5xx_rate": 'sum(rate(http_requests_total{'+match+',status=~"5.."}[5m]))'}
        elif scene == "storage":
            volumes = [n["resource"]["name"] for n in graph.get("nodes", []) if n["resource"]["kind"] == "PersistentVolume"]
            if volumes:
                queries = {"longhorn_volume_robustness": 'longhorn_volume_robustness{volume='+json.dumps(volumes[0])+'}'}
        elif scene == "memory" and resource.get("instance"):
            match = '{instance='+json.dumps(resource["instance"])+'}'
            queries = {"node_memory_available_ratio": 'node_memory_MemAvailable_bytes'+match+' / node_memory_MemTotal_bytes'+match}
        elif scene == "network" and self.s.ingress_controller_namespace:
            match = '{namespace='+json.dumps(self.s.ingress_controller_namespace)+'}'
            queries = {"controller_request_rate": 'sum(rate(traefik_service_requests_total'+match+'[5m]))', "controller_latency_p95": 'histogram_quantile(0.95,sum by(le)(rate(traefik_service_request_duration_seconds_bucket'+match+'[5m])))'}
        output = {}
        for name, query in queries.items():
            try:
                rows = await self.metrics_client.range(query, now-900, now, self.s.resolution)
                points = [p for row in rows for p in row.points]
                output[name] = {"available": bool(points), "samples": len(points), "observed_start": min((t for t,_ in points), default=None), "observed_end": max((t for t,_ in points), default=None), "latest": max(points)[1] if points else None, "interpretation": "observed_numeric_value_only", "scope": "controller_namespace_aggregate_not_route_specific" if scene == "network" else "mapped_resource"}
            except QueryError:
                output[name] = {"available": False, "reason": "metric_query_unavailable"}
        return output or {"available": False, "reason": "no_validated_resource_metric_mapping"}

    @staticmethod
    def metrics(collection, resource, now, scene):
        categories = {"cpu": ("cpu", "cpu_limit", "throttling", "node_cpu"), "memory": ("memory", "memory_limit", "memory_cache"), "dependency": ("pg_up", "pg_connections", "pg_max_connections", "pg_deadlocks", "network_errors"), "storage": ("disk",), "network": ("network_traffic", "network_errors", "network_packets", "targets")}.get(scene, ("cpu", "memory", "restarts"))
        output = {}
        for category in categories:
            keys = ("namespace", "pod", "container") if resource.get("pod") else ("instance",)
            rows = [row for row in collection.series.get(category, []) if all(row.labels.get(k) == resource[k] for k in keys if k in resource)]
            # Do not correlate unrelated cluster-wide series lacking the known
            # identity; global PG/node samples are not a Pod's dependency proof.
            rows = [r for r in rows if any(r.labels.get(k) == resource.get(k) for k in ("pod", "instance") if resource.get(k))]
            points = [(t,v) for row in rows for t,v in row.points if now-900 <= t <= now]
            output[category] = {"available": bool(points), "samples": len(points), "peak": max((v for _,v in points), default=None), "observed_start": min((t for t,_ in points), default=None), "observed_end": max((t for t,_ in points), default=None)}
        output["latency_error_metrics"] = {"available": False, "reason": "no_validated_workload_latency_or_error_mapping"}
        if scene == "storage":
            output["csi_longhorn_health"] = {"available": False, "reason": "no_validated_volume_metric_mapping"}
        return output

    @staticmethod
    def correlate(graph, scene):
        findings = []
        def finding(i, category, statement, recommendation, suffix):
            findings.append({"category": category, "confirmed": True, "confidence": .9, "statement": statement, "recommendation": recommendation, "evidence_refs": [f"evidence.context.graph.nodes.{i}.facts.{suffix}"]})
        for i,node in enumerate(graph.get("nodes", [])):
            kind, facts = node["resource"]["kind"], node["facts"]
            for j,condition in enumerate(facts.get("conditions", [])):
                if kind == "Pod" and condition.get("type") == "PodScheduled" and condition.get("status") == "False" and condition.get("reason") == "Unschedulable":
                    message = condition.get("message", "").lower()
                    selector = facts.get("node_selector") or {}
                    if "insufficient" in message:
                        finding(i, "insufficient_resources", "The scheduler reports insufficient resources for this Pod.", "Compare the Pod's observed resource requests with node allocatable capacity and scheduling constraints before proposing placement or sizing changes.", f"conditions.{j}")
                    elif selector or "didn't match" in message or "node selector" in message or "taint" in message:
                        findings.append({"category": "unmatched_scheduling_constraint", "confirmed": True, "confidence": .92, "statement": "The scheduler reports the Pod is Unschedulable because its node selector, affinity or taint constraints are not satisfied.", "recommendation": "Compare the recorded nodeSelector, tolerations and FailedScheduling message with current node labels and taints. Do not cordon or relabel nodes from this finding.", "evidence_refs": [f"evidence.context.graph.nodes.{i}.facts.conditions.{j}", f"evidence.context.graph.nodes.{i}.facts.node_selector"]})
                    else:
                        finding(i, "unschedulable", "The scheduler reports the Pod is Unschedulable.", "Inspect the FailedScheduling message, node conditions and recorded placement constraints before proposing a scheduling change.", f"conditions.{j}")
                if kind == "Node" and ((condition.get("type") == "Ready" and condition.get("status") == "False") or (condition.get("type") in {"MemoryPressure", "DiskPressure", "PIDPressure"} and condition.get("status") == "True")):
                    finding(i, "node_condition", "Kubernetes reports an unhealthy node condition: "+condition["type"]+"="+condition["status"]+".", "Inspect this node condition's reason, timestamped events and corresponding capacity/usage signals; the underlying cause is not established by the condition alone.", f"conditions.{j}")
                if kind == "Deployment" and condition.get("type") == "Progressing" and condition.get("status") == "False" and condition.get("reason") == "ProgressDeadlineExceeded":
                    finding(i, "rollout_deadline", "The Deployment has exceeded its rollout progress deadline.", "Inspect its owned ReplicaSets and failing Pods to identify the blocking condition before considering any rollout change.", f"conditions.{j}")
                if kind == "HTTPRoute" and condition.get("type") == "ResolvedRefs" and condition.get("status") == "False":
                    finding(i, "route_reference_unresolved", "The Gateway route controller reports unresolved backend references.", "Compare the route's referenced Service names, namespaces and ports with the observed objects and controller condition before changing routing.", f"conditions.{j}")
            if kind == "Service" and facts.get("selector") and not facts.get("publish_not_ready_addresses") and facts.get("backend_inventory_complete") and facts.get("ready_endpoints") == 0 and facts.get("unknown_readiness_endpoints") == 0:
                finding(i, "no_ready_endpoints", "The Service's complete EndpointSlice inventory has no ready backend endpoints.", "Compare the Service selector/target port with its selected Pod labels, declared container ports and readiness evidence. No network path or policy fault is inferred.", "ready_endpoints")
            if kind == "Pod":
                probes = [c.get("probes", {}).get("readinessProbe") for c in facts.get("containers", [])]
                if facts.get("ready") == "False" and any(probes):
                    findings.append({"category": "failed_readiness_probe", "confirmed": True, "confidence": .88, "statement": "The Pod is Running or selected but not Ready, and a readiness probe is configured.", "recommendation": "Compare the readiness probe result with the application listen path and EndpointSlice readiness. Do not change the probe from this finding alone.", "evidence_refs": [f"evidence.context.graph.nodes.{i}.facts.ready"]})
            if kind == "Service" and facts.get("named_port_mismatches"):
                finding(i, "named_target_port_unresolved", "A selected Pod does not declare the named targetPort required by its Service.", "Have the workload owner reconcile the recorded named targetPort with the selected container's declared port name, then verify EndpointSlice port resolution.", "named_port_mismatches")
            if kind == "PersistentVolumeClaim" and facts.get("phase") == "Lost":
                finding(i, "claim_lost", "The PersistentVolumeClaim is recorded in Lost phase.", "Inspect its bound PV and storage-controller events with the storage owner; do not delete or recreate the claim as an automatic action.", "phase")
        # Authoritative GET 404 for a configured Ingress backend is object evidence,
        # distinct from absent metrics or an optional standalone-Pod relationship.
        missing = [r for r in graph.get("unavailable", []) if r.get("reason") == "not_found" and r.get("resource", {}).get("kind") == "Service"]
        if scene == "network" and missing and any(n["resource"]["kind"] == "Ingress" for n in graph.get("nodes", [])):
            index = graph["unavailable"].index(missing[0])
            findings.insert(0, {"category": "route_backend_missing", "confirmed": True, "confidence": .95, "statement": "The configured Ingress references a backend Service whose authoritative API read returned NotFound.", "recommendation": "Compare the configured backend Service name and namespace with the intended workload before proposing a routing correction.", "evidence_refs": [f"evidence.context.graph.unavailable.{index}.reason"]})
        return findings
