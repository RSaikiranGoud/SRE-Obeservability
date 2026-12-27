"""Scenario-scoped GET-only object graph. Secret/ConfigMap contents are excluded."""
import json
import time
from urllib.parse import quote
from urllib.parse import urlsplit
import httpx
from .redaction import Redactor

RESOURCES = {
    "Pod": ("/api/v1", "pods", True), "Service": ("/api/v1", "services", True),
    "Node": ("/api/v1", "nodes", False), "PersistentVolumeClaim": ("/api/v1", "persistentvolumeclaims", True),
    "PersistentVolume": ("/api/v1", "persistentvolumes", False),
    "Deployment": ("/apis/apps/v1", "deployments", True), "ReplicaSet": ("/apis/apps/v1", "replicasets", True),
    "StatefulSet": ("/apis/apps/v1", "statefulsets", True), "DaemonSet": ("/apis/apps/v1", "daemonsets", True),
    "Job": ("/apis/batch/v1", "jobs", True), "CronJob": ("/apis/batch/v1", "cronjobs", True),
    "StorageClass": ("/apis/storage.k8s.io/v1", "storageclasses", False),
    "EndpointSlice": ("/apis/discovery.k8s.io/v1", "endpointslices", True),
    "Ingress": ("/apis/networking.k8s.io/v1", "ingresses", True),
    "NetworkPolicy": ("/apis/networking.k8s.io/v1", "networkpolicies", True),
    "HTTPRoute": ("/apis/gateway.networking.k8s.io/v1", "httproutes", True),
    "Gateway": ("/apis/gateway.networking.k8s.io/v1", "gateways", True),
}


def ref(kind, obj, namespace=""):
    meta = obj.get("metadata", {})
    return {"kind": kind, "namespace": meta.get("namespace", namespace), "name": meta.get("name", ""), "uid": meta.get("uid")}


def selector(labels):
    return ",".join(f"{k}={v}" for k,v in sorted(labels.items()))


class Discovery:
    def __init__(self, settings, kubernetes, now, cache=None):
        self.s, self.kube, self.now = settings, kubernetes, now
        self.cache = cache if cache is not None else {}
        self.requests = 0
        self.nodes, self.edges, self.unavailable = [], [], []
        self.redact = Redactor(settings)
        self.raw = {}
        self.observed_times = {}

    def observed(self, data, at):
        self.observed_times[id(data)] = at
        for item in data.get("items", []):
            self.observed_times[id(item)] = at

    async def fetch(self, kind, namespace="", name=None, labels=None, fields=None):
        if kind not in RESOURCES:
            raise ValueError("resource_kind_not_allowlisted")
        if not self.s.kubernetes_url:
            self.unavailable.append({"resource": {"kind": kind, "namespace": namespace, "name": name}, "reason": "kubernetes_not_configured"})
            return None
        prefix, plural, namespaced = RESOURCES[kind]
        if namespaced and not namespace:
            self.unavailable.append({"resource": {"kind": kind}, "reason": "namespace_unknown"})
            return None
        path = prefix + ("/namespaces/"+quote(namespace, safe="") if namespaced else "")+"/"+plural
        if name:
            path += "/"+quote(name, safe="")
        params = {} if name else {"limit": 100}
        if labels:
            params["labelSelector"] = selector(labels)
        if fields:
            params["fieldSelector"] = fields
        key = (path, tuple(sorted(params.items())))
        entry = self.cache.get(key)
        if entry and 0 <= self.now-entry[0] < min(self.s.scan_interval, 60):
            self.observed(entry[1], entry[0])
            return entry[1]
        if self.requests >= self.s.investigation_max_requests:
            self.unavailable.append({"resource": {"kind": kind, "namespace": namespace, "name": name}, "reason": "evidence_request_budget_exceeded"})
            return None
        self.requests += 1
        try:
            data = json.loads(await self.kube.get(path, params or None))
            if not isinstance(data, dict):
                raise ValueError("invalid_object")
            if data.get("metadata", {}).get("continue"):
                # A partial list cannot establish selector absence or no endpoints.
                self.unavailable.append({"resource": {"kind": kind, "namespace": namespace}, "reason": "truncated_list"})
                return None
            if len(self.cache) < 100:
                self.cache[key] = (self.now, data)
            self.observed(data, self.now)
            return data
        except httpx.HTTPStatusError as exc:
            reason = "not_found" if exc.response.status_code == 404 and name else "api_unavailable_or_denied"
        except (OSError, ValueError, TypeError, httpx.HTTPError):
            reason = "api_unavailable_or_denied"
        self.unavailable.append({"resource": {"kind": kind, "namespace": namespace, "name": name}, "reason": reason})
        return None

    def add(self, kind, obj, namespace=""):
        resource = ref(kind, obj, namespace)
        if not resource["name"]:
            return resource
        key = (kind, resource["namespace"], resource["name"])
        if key in self.raw:
            return resource
        self.raw[key] = obj
        spec, status = obj.get("spec", {}), obj.get("status", {})
        facts = {}
        if kind == "Pod":
            for container in spec.get("containers", [])+spec.get("initContainers", []):
                self.redact.values.update(Redactor(self.s, container).values)
            facts = {"phase": status.get("phase"), "node": spec.get("nodeName"), "service_account": spec.get("serviceAccountName"), "dns_policy": spec.get("dnsPolicy"), "node_selector": spec.get("nodeSelector") or {}, "tolerations": [{"key": t.get("key"), "operator": t.get("operator"), "effect": t.get("effect")} for t in spec.get("tolerations", [])[:20]], "conditions": self.conditions(status), "ready": next((c.get("status") for c in status.get("conditions", []) if c.get("type") == "Ready"), None), "containers": [], "configuration_references": [], "pvc_references": [], "dependency_references": self.dependencies(obj)}
            for container in (spec.get("containers", [])+spec.get("initContainers", []))[:10]:
                probes = {}
                for kind_probe in ("startupProbe", "livenessProbe", "readinessProbe"):
                    probe = container.get(kind_probe)
                    if probe:
                        probes[kind_probe] = {k:probe[k] for k in ("initialDelaySeconds", "periodSeconds", "timeoutSeconds", "failureThreshold", "successThreshold") if k in probe}
                        if "httpGet" in probe:
                            probes[kind_probe]["http"] = {k:self.redact.text(probe["httpGet"][k], 300) for k in ("path", "port", "scheme") if k in probe["httpGet"]}
                        if "tcpSocket" in probe:
                            probes[kind_probe]["tcp_port"] = probe["tcpSocket"].get("port")
                        if "exec" in probe:
                            probes[kind_probe]["exec"] = self.redact.argv(probe["exec"].get("command", []))
                facts["containers"].append({"name": container.get("name"), "image": self.redact.text(container.get("image"), 1000), "command": self.redact.argv(container.get("command", [])), "args": self.redact.argv(container.get("args", [])), "resources": container.get("resources", {}), "ports": [{k:p[k] for k in ("name", "containerPort", "protocol") if k in p} for p in container.get("ports", [])], "probes": probes})
                for env in container.get("env", []):
                    for source, config_kind in (("secretKeyRef", "Secret"), ("configMapKeyRef", "ConfigMap")):
                        value = env.get("valueFrom", {}).get(source)
                        if value:
                            facts["configuration_references"].append({"kind": config_kind, "name": value.get("name"), "key": value.get("key"), "contents_retrieved": False})
                for env in container.get("envFrom", []):
                    for source, config_kind in (("secretRef", "Secret"), ("configMapRef", "ConfigMap")):
                        if source in env:
                            facts["configuration_references"].append({"kind": config_kind, "name": env[source].get("name"), "contents_retrieved": False})
            for volume in spec.get("volumes", []):
                if "persistentVolumeClaim" in volume:
                    facts["pvc_references"].append(volume["persistentVolumeClaim"].get("claimName"))
                for source, config_kind, name_key in (("secret", "Secret", "secretName"), ("configMap", "ConfigMap", "name")):
                    if source in volume:
                        facts["configuration_references"].append({"kind": config_kind, "name": volume[source].get(name_key), "contents_retrieved": False})
        elif kind in {"Deployment", "ReplicaSet", "StatefulSet", "DaemonSet", "Job", "CronJob"}:
            facts = {"desired_replicas": spec.get("replicas", status.get("desiredNumberScheduled")), "status": {k:status[k] for k in ("replicas", "readyReplicas", "availableReplicas", "updatedReplicas", "numberReady", "numberUnavailable", "succeeded", "failed") if k in status}, "conditions": self.conditions(status), "revision": obj.get("metadata", {}).get("annotations", {}).get("deployment.kubernetes.io/revision"), "configuration_history": "unavailable_except_observed_replicaset_revisions"}
            facts["created_at"] = obj.get("metadata", {}).get("creationTimestamp")
            template = spec.get("template", spec.get("jobTemplate", {}).get("spec", {}).get("template", {}))
            facts["template_containers"] = []
            for container in template.get("spec", {}).get("containers", [])[:10]:
                self.redact.values.update(Redactor(self.s, container).values)
                facts["template_containers"].append({"name": container.get("name"), "image": self.redact.text(container.get("image"), 1000), "command": self.redact.argv(container.get("command", [])), "args": self.redact.argv(container.get("args", [])), "resources": container.get("resources", {}), "configuration_references": [{"source": source, "name": env[source].get("name")} for env in container.get("envFrom", []) for source in ("secretRef", "configMapRef") if source in env]})
        elif kind == "Node":
            facts = {"conditions": self.conditions(status), "capacity": status.get("capacity", {}), "allocatable": status.get("allocatable", {}), "taints": [{"key": t.get("key"), "effect": t.get("effect")} for t in spec.get("taints", [])[:20]], "labels": {k: v for k, v in (obj.get("metadata", {}).get("labels") or {}).items() if k.startswith("sentinel.") or k in {"kubernetes.io/hostname", "node-role.kubernetes.io/worker"}}, "addresses": [{"type": a.get("type"), "address": a.get("address")} for a in status.get("addresses", [])]}
        elif kind == "Service":
            facts = {"type": spec.get("type"), "selector": spec.get("selector", {}), "cluster_ip": spec.get("clusterIP"), "external_name": spec.get("externalName"), "publish_not_ready_addresses": spec.get("publishNotReadyAddresses", False), "ports": [{k:p[k] for k in ("name", "port", "targetPort", "protocol") if k in p} for p in spec.get("ports", [])]}
        elif kind == "EndpointSlice":
            endpoints = obj.get("endpoints", [])
            facts = {"service": obj.get("metadata", {}).get("labels", {}).get("kubernetes.io/service-name"), "ports": obj.get("ports", []), "endpoints": [{"addresses": e.get("addresses", []), "ready": e.get("conditions", {}).get("ready"), "serving": e.get("conditions", {}).get("serving"), "terminating": e.get("conditions", {}).get("terminating"), "target_ref": {k:e.get("targetRef", {}).get(k) for k in ("kind", "name", "namespace", "uid")}} for e in endpoints[:100]]}
        elif kind in {"PersistentVolumeClaim", "PersistentVolume"}:
            facts = {"phase": status.get("phase"), "reason": status.get("reason"), "message": self.redact.text(status.get("message")), "volume_name": spec.get("volumeName"), "storage_class": spec.get("storageClassName"), "capacity": status.get("capacity", spec.get("capacity", {})), "conditions": self.conditions(status), "csi_driver": spec.get("csi", {}).get("driver")}
        elif kind == "StorageClass":
            facts = {"provisioner": obj.get("provisioner"), "reclaim_policy": obj.get("reclaimPolicy"), "binding_mode": obj.get("volumeBindingMode")}
        elif kind == "NetworkPolicy":
            facts = {k:spec.get(k) for k in ("podSelector", "policyTypes", "ingress", "egress")}
        elif kind in {"Ingress", "HTTPRoute", "Gateway"}:
            # HTTP headers, TLS material and arbitrary annotations are excluded.
            facts = {"conditions": self.conditions(status), "backend_services": self.backends(kind, obj), "parent_refs": [{k:p.get(k) for k in ("kind", "name", "namespace")} for p in spec.get("parentRefs", [])], "listeners": [{k:l.get(k) for k in ("name", "port", "protocol", "hostname")} for l in spec.get("listeners", [])]}
            for parent in status.get("parents", [])[:4]:
                facts["conditions"].extend(self.conditions(parent))
        self.nodes.append({"resource": resource, "observed_at": self.observed_times.get(id(obj), self.now), "facts": facts})
        return resource

    def conditions(self, status):
        return [{"type": c.get("type"), "status": c.get("status"), "reason": c.get("reason"), "message": self.redact.text(c.get("message")), "last_transition_time": c.get("lastTransitionTime")} for c in status.get("conditions", [])[:20]]

    @staticmethod
    def backends(kind, obj):
        spec = obj.get("spec", {})
        result = []
        if kind == "Ingress":
            backends = [spec.get("defaultBackend", {})]
            backends += [p.get("backend", {}) for r in spec.get("rules", []) for p in r.get("http", {}).get("paths", [])]
            result = [{"name": b["service"].get("name"), "port": b["service"].get("port")} for b in backends if "service" in b]
        elif kind == "HTTPRoute":
            result = [{"name": b.get("name"), "namespace": b.get("namespace"), "port": b.get("port")} for rule in spec.get("rules", []) for b in rule.get("backendRefs", []) if b.get("kind", "Service") == "Service"]
        return result

    @staticmethod
    def dependencies(pod):
        import re
        result = []
        namespace = pod.get("metadata", {}).get("namespace", "")
        values = []
        for container in pod.get("spec", {}).get("containers", []):
            values.extend(env.get("value", "") for env in container.get("env", []))
            values.extend(container.get("command", []) or [])
            values.extend(container.get("args", []) or [])
        hosts = []
        for value in values:
            if not isinstance(value, str):
                continue
            hosts.extend(re.findall(r"https?://([A-Za-z0-9.-]+)", value))
            hosts.extend(re.findall(r"\b([a-z0-9-]+(?:\.[a-z0-9-]+)*\.svc(?:\.[a-z0-9.-]+)?)\b", value))
            if "://" in value and " " not in value:
                try:
                    parsed = urlsplit(value).hostname
                    if parsed:
                        hosts.append(parsed)
                except ValueError:
                    pass
        for host in hosts:
            host = (host or "").split(":")[0]
            if host and "." not in host and namespace and all(c.islower() or c.isdigit() or c == "-" for c in host):
                item = {"kind": "Service", "namespace": namespace, "name": host, "source": "explicit_service_dns_reference"}
                if item not in result:
                    result.append(item)
                continue
            parts = host.split(".")
            if len(parts) >= 3 and parts[2] == "svc" and all(p and all(c.islower() or c.isdigit() or c == "-" for c in p) for p in parts[:2]):
                item = {"kind": "Service", "namespace": parts[1], "name": parts[0], "source": "explicit_service_dns_reference"}
                if item not in result:
                    result.append(item)
        return result[:5]

    def edge(self, source, relation, target):
        item = {"source": source, "relation": relation, "target": target}
        if item not in self.edges:
            self.edges.append(item)

    async def owners(self, kind, obj, namespace):
        current, current_kind = obj, kind
        for _ in range(3):
            owners = [o for o in current.get("metadata", {}).get("ownerReferences", []) if o.get("controller") is True]
            if len(owners) != 1:
                break
            owner = owners[0]
            if owner.get("kind") not in {"ReplicaSet", "Deployment", "StatefulSet", "DaemonSet", "Job", "CronJob"}:
                break
            parent = await self.fetch(owner["kind"], namespace, owner["name"])
            if not parent or (owner.get("uid") and parent.get("metadata", {}).get("uid") != owner["uid"]):
                break
            self.edge(ref(current_kind, current, namespace), "owned_by", self.add(owner["kind"], parent, namespace))
            current, current_kind = parent, owner["kind"]
        return current_kind, current

    async def discover(self, resource, scenario, requested=()):
        ns = resource.get("namespace", "")
        primary_kind = next((kind for key,kind in (("pod", "Pod"), ("deployment", "Deployment"), ("service", "Service"), ("ingress", "Ingress"), ("pvc", "PersistentVolumeClaim"), ("node", "Node"), ("httproute", "HTTPRoute"), ("gateway", "Gateway")) if resource.get(key)), None)
        primary_name = next((resource[key] for key in ("pod", "deployment", "service", "ingress", "pvc", "node", "httproute", "gateway") if resource.get(key)), None)
        if primary_kind is None:
            return self.package("resource_identity_unavailable")
        primary = await self.fetch(primary_kind, ns, primary_name)
        if primary is None:
            return self.package("primary_resource_unavailable")
        self.add(primary_kind, primary, ns)
        top_kind, top = await self.owners(primary_kind, primary, ns)
        pods = [primary] if primary_kind == "Pod" else []
        if primary_kind in {"Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Job"}:
            match = primary.get("spec", {}).get("selector", {}).get("matchLabels", {})
            listed = await self.fetch("Pod", ns, labels=match) if match else None
            if listed:
                for pod in listed.get("items", [])[:10]:
                    # Selector alone isn't ownership. Follow only verified direct
                    # owners, or ReplicaSets owned by the selected Deployment.
                    owner_kind, owner = await self.owners("Pod", pod, ns)
                    if primary.get("metadata", {}).get("uid") and owner.get("metadata", {}).get("uid") == primary["metadata"]["uid"]:
                        pods.append(pod)
                        self.edge(ref(primary_kind, primary, ns), "has_pod", self.add("Pod", pod, ns))
            if primary_kind == "Deployment" and match:
                replicas = await self.fetch("ReplicaSet", ns, labels=match)
                if replicas:
                    for replica in replicas.get("items", [])[:10]:
                        if any(o.get("uid") == primary.get("metadata", {}).get("uid") for o in replica.get("metadata", {}).get("ownerReferences", [])):
                            self.edge(ref("Deployment", primary, ns), "has_revision", self.add("ReplicaSet", replica, ns))
        for pod in pods:
            node = pod.get("spec", {}).get("nodeName")
            if node:
                value = await self.fetch("Node", name=node)
                if value:
                    self.edge(ref("Pod", pod, ns), "scheduled_on", self.add("Node", value))
            if scenario == "storage" or "storage_state" in requested:
                for volume in pod.get("spec", {}).get("volumes", [])[:10]:
                    claim = volume.get("persistentVolumeClaim", {}).get("claimName")
                    if claim:
                        await self.storage(ns, claim, ref("Pod", pod, ns))
        if primary_kind == "PersistentVolumeClaim":
            await self.storage(ns, primary_name)
        services = []
        if scenario in {"network", "dependency", "deployment"} or "service_backends" in requested:
            if primary_kind == "Service":
                services = [primary]
            else:
                listed = await self.fetch("Service", ns)
                if listed:
                    labels = [p.get("metadata", {}).get("labels", {}) for p in pods]
                    labels.append(top.get("spec", {}).get("template", {}).get("metadata", {}).get("labels", {}))
                    services = [s for s in listed.get("items", []) if s.get("spec", {}).get("selector") and any(all(p.get(k) == v for k,v in s["spec"]["selector"].items()) for p in labels)]
            for service in services[:10]:
                await self.service(ns, service)
                for pod in pods:
                    if service.get("spec", {}).get("selector") and all(pod.get("metadata", {}).get("labels", {}).get(k) == v for k,v in service["spec"]["selector"].items()):
                        self.edge(ref("Pod", pod, ns), "selected_by", ref("Service", service, ns))
        if scenario in {"dependency", "crashloop", "deployment"}:
            for pod in pods:
                for dependency in self.dependencies(pod):
                    value = await self.fetch("Service", dependency["namespace"], dependency["name"])
                    if value:
                        await self.service(dependency["namespace"], value)
                        self.edge(ref("Pod", pod, ns), "configured_dependency", ref("Service", value, dependency["namespace"]))
                    else:
                        self.unavailable.append({"resource": {"kind": "Service", "namespace": dependency["namespace"], "name": dependency["name"]}, "reason": "not_found"})
        if scenario in {"network", "dependency", "deployment"} or "service_backends" in requested:
            if scenario == "network" or primary_kind == "Ingress":
                if primary_kind in {"Ingress", "HTTPRoute"}:
                    for backend in self.backends(primary_kind, primary):
                        backend_ns = backend.get("namespace") or ns
                        value = await self.fetch("Service", backend_ns, backend["name"])
                        if value:
                            await self.service(backend_ns, value)
                    for parent in primary.get("spec", {}).get("parentRefs", [])[:4]:
                        if parent.get("kind", "Gateway") == "Gateway":
                            value = await self.fetch("Gateway", parent.get("namespace", ns), parent["name"])
                            if value:
                                self.edge(ref(primary_kind, primary, ns), "attached_to", self.add("Gateway", value, parent.get("namespace", ns)))
                else:
                    for kind in ("Ingress", "HTTPRoute"):
                        listed = await self.fetch(kind, ns)
                        if listed:
                            for route in listed.get("items", [])[:20]:
                                if any(b["name"] in {s["metadata"]["name"] for s in services} for b in self.backends(kind, route)):
                                    self.add(kind, route, ns)
                                    for parent in route.get("spec", {}).get("parentRefs", [])[:4]:
                                        if parent.get("kind", "Gateway") == "Gateway":
                                            value = await self.fetch("Gateway", parent.get("namespace", ns), parent["name"])
                                            if value:
                                                self.edge(ref(kind, route, ns), "attached_to", self.add("Gateway", value, parent.get("namespace", ns)))
                policies = await self.fetch("NetworkPolicy", ns)
                if policies:
                    for policy in policies.get("items", [])[:20]:
                        self.add("NetworkPolicy", policy, ns)
        return self.package("observed")

    async def service(self, ns, service):
        source = self.add("Service", service, ns)
        match = service.get("spec", {}).get("selector", {})
        if match:
            pods = await self.fetch("Pod", ns, labels=match)
            if pods is not None:
                selected = [p for p in pods.get("items", []) if all(p.get("metadata", {}).get("labels", {}).get(k) == v for k,v in match.items())]
                facts = next(n["facts"] for n in self.nodes if n["resource"] == source)
                facts["selected_pod_count"] = len(selected)
                facts["named_port_mismatches"] = []
                for pod in selected[:10]:
                    self.edge(source, "selects", self.add("Pod", pod, ns))
                    ports = [port for c in pod.get("spec", {}).get("containers", []) for port in c.get("ports", [])]
                    for port in service.get("spec", {}).get("ports", []):
                        target = port.get("targetPort", port.get("port"))
                        if isinstance(target, str) and not any(p.get("name") == target for p in ports):
                            facts["named_port_mismatches"].append({"pod": pod["metadata"]["name"], "target_port": target})
        listed = await self.fetch("EndpointSlice", ns, labels={"kubernetes.io/service-name": service["metadata"]["name"]})
        if listed is not None:
            slices = listed.get("items", [])
            endpoints = [e for item in slices for e in item.get("endpoints", [])]
            facts = next(n["facts"] for n in self.nodes if n["resource"] == source)
            facts["backend_inventory_complete"] = True
            facts["endpoint_count"] = len(endpoints)
            facts["ready_endpoints"] = sum(e.get("conditions", {}).get("ready") is True for e in endpoints)
            facts["unknown_readiness_endpoints"] = sum(e.get("conditions", {}).get("ready") is None for e in endpoints)
            for item in slices[:20]:
                self.edge(source, "backed_by", self.add("EndpointSlice", item, ns))

    async def storage(self, ns, name, source=None):
        claim = await self.fetch("PersistentVolumeClaim", ns, name)
        if not claim:
            return
        claim_ref = self.add("PersistentVolumeClaim", claim, ns)
        if source:
            self.edge(source, "mounts", claim_ref)
        volume_name = claim.get("spec", {}).get("volumeName")
        if volume_name:
            volume = await self.fetch("PersistentVolume", name=volume_name)
            if volume:
                self.edge(claim_ref, "bound_to", self.add("PersistentVolume", volume))
        storage_class = claim.get("spec", {}).get("storageClassName")
        if storage_class:
            value = await self.fetch("StorageClass", name=storage_class)
            if value:
                self.edge(claim_ref, "uses_class", self.add("StorageClass", value))

    def package(self, status):
        # Redact again across normalized facts, including provider error messages
        # and any references that echoed inline env secrets. No complete YAML.
        text = json.dumps({"status": status, "observed_at": self.now, "nodes": self.nodes, "edges": self.edges, "unavailable": self.unavailable, "requests": self.requests, "connectivity_tests": {"performed": False}, "absence_is_failure": False})
        # Recursive string redaction preserves JSON types and syntax.
        def clean(value):
            if isinstance(value, str):
                return self.redact.text(value, 2000)
            if isinstance(value, list):
                return [clean(v) for v in value]
            if isinstance(value, dict):
                return {k:clean(v) for k,v in value.items()}
            return value
        return clean(json.loads(text))
