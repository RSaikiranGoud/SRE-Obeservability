"""Bounded Kubernetes GETs; only redacted, selected evidence leaves this adapter."""
from pathlib import Path
import re
import ssl
from urllib.parse import quote
import httpx
import json
from .redaction import Redactor
from .workload_investigation import WORKLOAD_CATEGORIES, explicit_exit_one, timestamp


class KubernetesEvidence:
    def __init__(self, settings, transport=None):
        self.s = settings
        self.transport = transport

    async def get(self, path, params=None):
        token = Path(self.s.kubernetes_token_file).read_text().strip()
        verify = ssl.create_default_context(cafile=self.s.kubernetes_ca)
        # A new client rereads projected tokens after rotation.
        async with httpx.AsyncClient(verify=verify, timeout=self.s.query_timeout, transport=self.transport, follow_redirects=False) as client:
            async with client.stream("GET", self.s.kubernetes_url + path, params=params, headers={"Authorization": "Bearer " + token}) as response:
                response.raise_for_status()
                raw = bytearray()
                async for chunk in response.aiter_bytes():
                    raw.extend(chunk)
                    if len(raw) > min(self.s.max_response_bytes, 1000000):
                        raise ValueError("kubernetes_response_budget_exceeded")
                return raw

    async def correlate(self, anomaly, now):
        if anomaly.category in WORKLOAD_CATEGORIES:
            return await self.failure_context(anomaly, now)
        if not self.s.kubernetes_url:
            return {"configured": False}
        namespace = anomaly.resource.get("namespace")
        pod = anomaly.resource.get("pod")
        if not namespace or not pod:
            return {"applicable": False}
        import json
        base = "/api/v1/namespaces/" + quote(namespace, safe="")
        result = {}
        try:
            status = json.loads(await self.get(base + "/pods/" + quote(pod, safe=""))).get("status", {})
            containers = status.get("containerStatuses", [])
            result["ready_containers"] = sum(c.get("ready") is True for c in containers)
            result["restarts"] = sum(c.get("restartCount", 0) for c in containers)
            events = json.loads(await self.get(base + "/events", {"fieldSelector": f"involvedObject.name={pod},involvedObject.kind=Pod", "limit": 100}))
            from datetime import datetime
            counts = {}
            for event in events.get("items", []):
                ts = event.get("lastTimestamp") or event.get("eventTime") or event.get("metadata", {}).get("creationTimestamp")
                if not ts or not now - 3600 <= datetime.fromisoformat(ts.replace("Z", "+00:00")).timestamp() <= now:
                    continue
                reason = event.get("reason")
                if reason in {"BackOff", "Unhealthy", "FailedScheduling", "Evicted", "Killing", "FailedMount", "Failed"}:
                    counts[reason] = counts.get(reason, 0) + int(event.get("count", 1))
            result["event_counts_last_hour"] = counts
            result["events_truncated"] = bool(events.get("metadata", {}).get("continue"))
            if self.s.collect_log_signals:
                logs = (await self.get(base + "/pods/" + quote(pod, safe="") + "/log", {"tailLines": 50, "limitBytes": 8192, "sinceSeconds": 3600, "timestamps": "true"})).decode(errors="replace")
                result["log_signal_counts"] = {"out_of_memory": len(re.findall(r"out of memory|OOM", logs, re.I)), "connection_refused": len(re.findall(r"connection refused", logs, re.I)), "timeout": len(re.findall(r"timed? ?out|timeout", logs, re.I))}
            if self.s.inventory_query_enabled:
                from .inventory import correlate_resource
                result["inventory"] = await correlate_resource(self.s, self, anomaly.resource)
            return result
        except (OSError, ValueError, TypeError, httpx.HTTPError):
            return {**result, "error": "kubernetes_evidence_unavailable"}

    @staticmethod
    def log_signals(logs):
        return {"out_of_memory": len(re.findall(r"out of memory|\bOOM\b", logs, re.I)),
                "connection_refused": len(re.findall(r"connection refused", logs, re.I)),
                "dns_failure": len(re.findall(r"name or service not known|no such host|temporary failure in name resolution", logs, re.I)),
                "timeout": len(re.findall(r"timed? ?out|timeout", logs, re.I))}

    async def failure_context(self, anomaly, now):
        if not self.s.kubernetes_url:
            return {"configured": False}
        namespace, pod = anomaly.resource.get("namespace"), anomaly.resource.get("pod")
        if not namespace or not pod:
            return {"applicable": False}
        result = {}
        base = "/api/v1/namespaces/"+quote(namespace, safe="")
        pod_path = base+"/pods/"+quote(pod, safe="")
        try:
            obj = json.loads(await self.get(pod_path))
            metadata = obj.get("metadata", {})
            if metadata.get("name", pod) != pod or metadata.get("namespace", namespace) != namespace:
                raise ValueError("pod_identity_mismatch")
            spec, status = obj.get("spec", {}), obj.get("status", {})
            specs = spec.get("containers", []) + spec.get("initContainers", [])
            statuses = status.get("containerStatuses", []) + status.get("initContainerStatuses", [])
            result["ready_containers"] = sum(c.get("ready") is True for c in statuses)
            result["restarts"] = sum(c.get("restartCount", 0) for c in statuses)
            name = anomaly.resource.get("container")
            if not name and len(specs) == 1:
                name = specs[0].get("name")
            selected = [c for c in specs if name and c.get("name") == name]
            states = [c for c in statuses if name and c.get("name") == name]
            result["container_selection"] = "matched" if len(selected) == len(states) == 1 else "ambiguous_or_missing"
            if len(selected) != 1 or len(states) != 1:
                result["error"] = "container_evidence_unavailable"
                return result
            container, state = selected[0], states[0]
            redact = Redactor(self.s, container)
            for candidate in specs:
                redact.values.update(Redactor(self.s, candidate).values)
            waiting = state.get("state", {}).get("waiting", {})
            previous = state.get("lastState", {}).get("terminated", {})
            result["pod_uid"] = metadata.get("uid")
            result["pod_created_at"] = metadata.get("creationTimestamp")
            command, args = container.get("command", []), container.get("args", [])
            result["container"] = {
                "name": name, "image": redact.text(container.get("image"), 1000),
                "command": redact.argv(command), "args": redact.argv(args),
                "startup": {"explicit_exit_1": explicit_exit_one(command, args), "image_default_entrypoint_unknown": not bool(command)},
                "waiting": {"reason": redact.text(waiting.get("reason"), 100), "message": redact.text(waiting.get("message"))},
                "previous_termination": {"reason": redact.text(previous.get("reason"), 100), "exit_code": previous.get("exitCode"), "signal": previous.get("signal"), "started_at": previous.get("startedAt"), "finished_at": previous.get("finishedAt"), "message": redact.text(previous.get("message"))},
                "restart_count": state.get("restartCount", 0), "ready": state.get("ready") is True,
                "current_state": next((kind for kind in ("waiting", "running", "terminated") if kind in state.get("state", {})), "unknown"),
                "current_termination": {"reason": redact.text(state.get("state", {}).get("terminated", {}).get("reason"), 100), "exit_code": state.get("state", {}).get("terminated", {}).get("exitCode")},
                "probes": {kind: bool(container.get(kind+"Probe")) for kind in ("startup", "liveness", "readiness")},
            }
            signals = {"missing_configuration": False, "image_error": False, "probe_caused_termination": False, "volume_mount_failure": False}
            missing = r"(?:secret|configmap|config map|configuration|key).*?(?:not found|missing|required)|could(?:n't| not) find key|(?:not found|missing).*?(?:secret|configmap)"
            signals["missing_configuration"] = waiting.get("reason") in {"CreateContainerConfigError", "CreateContainerError"} and bool(re.search(missing, waiting.get("message", ""), re.I))
            selector = f"involvedObject.name={pod},involvedObject.kind=Pod"
            if metadata.get("uid"):
                selector += ",involvedObject.uid="+metadata["uid"]
            try:
                events = json.loads(await self.get(base+"/events", {"fieldSelector": selector, "limit": 100}))
                counts, selected_events = {}, []
                finish = timestamp(previous.get("finishedAt")) or now
                for event in events.get("items", []):
                    at = timestamp(event.get("lastTimestamp") or event.get("series", {}).get("lastObservedTime") or event.get("eventTime") or event.get("metadata", {}).get("creationTimestamp"))
                    involved = event.get("involvedObject", {})
                    if at is None or not now-3600 <= at <= now:
                        continue
                    if involved.get("uid") and involved.get("uid") != metadata.get("uid"):
                        continue
                    field = involved.get("fieldPath", "")
                    target = re.fullmatch(r"spec\.(?:initContainers|containers)\{([^}]+)\}", field)
                    if target and target[1] != name:
                        continue
                    scope = bool(metadata.get("uid") and involved.get("uid") == metadata["uid"] and ((target and target[1] == name) or (not field and len(specs) == 1)))
                    reason, message = event.get("reason", ""), event.get("message", "")
                    if reason not in {"BackOff", "Unhealthy", "FailedScheduling", "Evicted", "Killing", "FailedMount", "Failed", "FailedCreatePodSandBox", "FailedToRetrieveImagePullSecret"}:
                        continue
                    counts[reason] = counts.get(reason, 0)+int(event.get("count", 1))
                    selected_events.append({"reason": reason, "message": redact.text(message), "at": at, "container_scope_verified": scope, "near_previous_termination": abs(at-finish) <= 300})
                    if scope and abs(at-finish) <= 300:
                        signals["volume_mount_failure"] |= reason == "FailedMount"
                        signals["missing_configuration"] |= reason in {"FailedMount", "Failed"} and bool(re.search(missing, message, re.I))
                        signals["image_error"] |= reason == "Failed" and bool(re.search(r"failed to pull image|invalid image|manifest unknown|imagepullbackoff", message, re.I))
                        for kind in ("liveness", "startup"):
                            if reason == "Killing" and container.get(kind+"Probe") and re.search(rf"failed\s+{kind}\s+probe|{kind}\s+probe.*(?:failed|restart|kill)", message, re.I):
                                signals["probe_caused_termination"] = True
                result.update(event_counts_last_hour=counts, events=selected_events[:30], events_truncated=bool(events.get("metadata", {}).get("continue")) or len(selected_events) > 30)
            except (OSError, ValueError, TypeError, httpx.HTTPError):
                result["events_error"] = "events_unavailable"
            result["failure_signals"] = signals
            permitted = self.s.collect_previous_logs and namespace in self.s.previous_log_namespaces
            result["previous_logs"] = {"status": "disabled" if not self.s.collect_previous_logs else "namespace_not_allowed", "opt_in": self.s.collect_previous_logs, "namespace_permitted": namespace in self.s.previous_log_namespaces}
            if permitted:
                try:
                    logs = (await self.get(pod_path+"/log", {"previous": "true", "container": name, "tailLines": 50, "limitBytes": 8192, "sinceSeconds": 3600, "timestamps": "true"})).decode(errors="replace")
                    result["previous_logs"] = {"status": "collected", "opt_in": True, "namespace_permitted": True, "rbac_authorized": True, "excerpt": redact.text(logs, 4000), "signals": self.log_signals(logs), "identity_caveat": "Another restart can occur between status and log reads; dependency causality remains tentative."}
                except httpx.HTTPStatusError as exc:
                    result["previous_logs"]["status"] = "rbac_denied" if exc.response.status_code == 403 else "unavailable"
                except (OSError, ValueError, httpx.HTTPError):
                    result["previous_logs"]["status"] = "unavailable"
            # Preserve the older current-log aggregate switch independently.
            if self.s.collect_log_signals:
                try:
                    logs = (await self.get(pod_path+"/log", {"container": name, "tailLines": 50, "limitBytes": 8192, "sinceSeconds": 3600, "timestamps": "true"})).decode(errors="replace")
                    result["log_signal_counts"] = self.log_signals(logs)
                except (OSError, ValueError, httpx.HTTPError):
                    result["log_signals_error"] = "current_logs_unavailable"
            if self.s.inventory_query_enabled:
                from .inventory import correlate_resource
                result["inventory"] = await correlate_resource(self.s, self, anomaly.resource)
            return result
        except (OSError, ValueError, TypeError, KeyError, httpx.HTTPError):
            return {**result, "error": "kubernetes_evidence_unavailable"}

    async def discover(self):
        if not self.s.kubernetes_url:
            return {"configured": False}
        import json
        try:
            response = json.loads(await self.get("/api/v1/services", {"limit": 500}))
            candidates = []
            for service in response.get("items", []):
                metadata = service.get("metadata", {})
                name = metadata.get("name", "")
                if any(term in name.lower() for term in ("prometheus", "thanos", "alertmanager")):
                    candidates.append({"name": name, "namespace": metadata.get("namespace"), "ports": [{"name": p.get("name"), "port": p.get("port")} for p in service.get("spec", {}).get("ports", [])]})
            return {"candidates_unverified": candidates, "truncated": bool(response.get("metadata", {}).get("continue"))}
        except (OSError, ValueError, httpx.HTTPError):
            return {"error": "kubernetes_discovery_unavailable"}

    async def node_lifecycle(self, node, since, now):
        """Time/node correlation only; it does not identify a Calico endpoint's Pod."""
        if not self.s.kubernetes_url:
            return {"available": False, "scope": "node_only"}
        import json
        from datetime import datetime
        try:
            response = json.loads(await self.get("/api/v1/pods", {"fieldSelector": "spec.nodeName="+node, "limit": 200}))
            counts = {"terminated_containers": 0, "terminating_pods": 0}
            def within(value):
                return bool(value) and since <= datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() <= now
            for pod in response.get("items", []):
                if pod.get("spec", {}).get("nodeName") != node:
                    continue
                if within(pod.get("metadata", {}).get("deletionTimestamp")):
                    counts["terminating_pods"] += 1
                for container in pod.get("status", {}).get("containerStatuses", []):
                    terminated = container.get("state", {}).get("terminated", {})
                    if within(terminated.get("finishedAt")):
                        counts["terminated_containers"] += 1
            return {"available": True, "scope": "node_only", "since": since, "until": now,
                    "counts": counts, "truncated": bool(response.get("metadata", {}).get("continue")),
                    "interface_to_pod_link_confirmed": False}
        except (OSError, ValueError, TypeError, KeyError, httpx.HTTPError):
            return {"available": False, "scope": "node_only", "error": "lifecycle_evidence_unavailable"}
