"""Current host inventory, independent of historical Prometheus counter identity.

Only GETs: discover existing host-network node-exporter Pods through Kubernetes,
then read their complete netclass exposition. No host commands or Calico writes.
"""
from dataclasses import dataclass, field
import asyncio
import ipaddress
import json
import math
import re
import time
from urllib.parse import urlsplit
import httpx

NETWORK_CATEGORIES = frozenset({"network_traffic", "network_errors", "network_packets"})
CALICO_ENDPOINT = re.compile(r"cali[0-9a-f]{11}\Z")


@dataclass
class InterfaceInventory:
    instance: str
    observed_at: float
    devices: set[str] = field(default_factory=set)
    complete: bool = False
    healthy: bool = False
    node: str = ""
    source: str = "node_exporter_netclass"
    error: str | None = None
    lifecycle: dict = field(default_factory=dict)

    def evidence(self):
        return {"instance": self.instance, "node": self.node, "source": self.source,
                "observed_at": self.observed_at, "complete": self.complete,
                "exporter_healthy": self.healthy, "interface_count": len(self.devices),
                "error": self.error, "lifecycle": self.lifecycle}


def _labels(text):
    """Strict label parser for the fixed netclass metrics (Prometheus text 0.0.4)."""
    result = {}
    while text:
        match = re.match(r'([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\[\\"n])*)"(?:,|$)', text)
        if not match or match[1] in result:
            raise ValueError("invalid_inventory_labels")
        result[match[1]] = re.sub(r'\\([\\"n])', lambda m: "\n" if m[1] == "n" else m[1], match[2])
        text = text[match.end():]
    return result


def parse_inventory(text):
    devices, successes = set(), []
    for line in text.splitlines():
        if not (line.startswith("node_network_info{") or line.startswith("node_scrape_collector_success{")):
            continue
        match = re.fullmatch(r'([a-zA-Z_][a-zA-Z0-9_]*)\{(.*)\}\s+([^\s]+)', line)
        # No exporter-supplied timestamps: this must be a current direct scrape.
        if not match:
            raise ValueError("invalid_inventory_sample")
        labels, value = _labels(match[2]), float(match[3])
        if not math.isfinite(value):
            raise ValueError("nonfinite_inventory_sample")
        if match[1] == "node_network_info":
            device = labels.get("device")
            if not device or value != 1 or device in devices:
                raise ValueError("incomplete_inventory")
            devices.add(device)
        elif labels.get("collector") == "netclass":
            successes.append(value)
    if not devices or successes != [1]:
        raise ValueError("netclass_inventory_unavailable")
    return devices


def exporter_scope_verified(pod, container):
    if not pod.get("spec", {}).get("hostNetwork"):
        return False
    args = container.get("args", [])
    command = container.get("command", [])
    if command and command[0].rsplit("/", 1)[-1] != "node_exporter":
        return False
    flags = command[1:] + args
    if not all(isinstance(flag, str) for flag in flags):
        return False
    if any(flag in {"--no-collector.netclass", "--collector.netclass=false"} for flag in flags):
        return False
    if "--collector.disable-defaults" in flags and "--collector.netclass" not in flags:
        return False
    for i, flag in enumerate(flags):
        if flag.startswith("--collector.netclass.ignored-devices"):
            pattern = flag.split("=", 1)[1] if "=" in flag else flags[i+1] if i+1 < len(flags) else None
            if pattern not in {"", "^$"}:
                return False
    # A custom configuration/web proxy could filter the response or change auth.
    if any(flag.startswith("--web.config.file") for flag in flags):
        return False
    return True


class InventoryReader:
    def __init__(self, settings, kubernetes, transport=None):
        self.s, self.kubernetes, self.transport = settings, kubernetes, transport

    async def read(self, instances):
        if not instances:
            return {}
        output = {i: InterfaceInventory(i, time.time(), error="inventory_unavailable") for i in instances}
        if not self.s.kubernetes_url:
            return output
        try:
            pods = json.loads(await self.kubernetes.get("/api/v1/pods", {"labelSelector": "app.kubernetes.io/name=prometheus-node-exporter", "limit": 500}))
            if pods.get("metadata", {}).get("continue"):
                raise ValueError("truncated_exporter_discovery")
            semaphore = asyncio.Semaphore(self.s.concurrency)
            async with httpx.AsyncClient(timeout=self.s.query_timeout, transport=self.transport, follow_redirects=False, trust_env=False) as client:
                async def fetch(instance):
                    endpoint = urlsplit("//"+instance)
                    if endpoint.path or endpoint.username or endpoint.password or endpoint.query or endpoint.fragment:
                        return
                    host, port = endpoint.hostname, endpoint.port or 9100
                    matches = []
                    for pod in pods.get("items", []):
                        status, spec = pod.get("status", {}), pod.get("spec", {})
                        if pod.get("metadata", {}).get("deletionTimestamp") or status.get("phase") != "Running":
                            continue
                        if host not in {status.get("hostIP"), spec.get("nodeName")}:
                            continue
                        if not any(c.get("type") == "Ready" and c.get("status") == "True" for c in status.get("conditions", [])):
                            continue
                        for container in spec.get("containers", []):
                            if container.get("name") == "node-exporter" and any(p.get("containerPort") == port for p in container.get("ports", [])):
                                matches.append((pod, container))
                    if len(matches) != 1:
                        return
                    pod, container = matches[0]
                    if not exporter_scope_verified(pod, container):
                        output[instance].error = "inventory_scope_unverified"
                        return
                    address = ipaddress.ip_address(pod["status"]["hostIP"])
                    host_literal = f"[{address}]" if address.version == 6 else str(address)
                    async with semaphore:
                        # Deliberately do not forward Kubernetes or Prometheus credentials.
                        async with client.stream("GET", f"http://{host_literal}:{port}/metrics", headers={"Accept": "text/plain;version=0.0.4"}) as response:
                            response.raise_for_status()
                            raw = bytearray()
                            async for chunk in response.aiter_bytes():
                                raw.extend(chunk)
                                if len(raw) > self.s.max_response_bytes:
                                    raise ValueError("inventory_response_budget_exceeded")
                            devices = parse_inventory(raw.decode("utf-8"))
                    output[instance] = InterfaceInventory(instance, time.time(), devices, True, True, pod["spec"]["nodeName"])
                async def guarded(instance):
                    try:
                        await fetch(instance)
                    except (httpx.HTTPError, ValueError, TypeError, KeyError):
                        output[instance].error = "inventory_read_failed"
                await asyncio.gather(*(guarded(i) for i in instances))
        except (OSError, httpx.HTTPError, ValueError, TypeError, KeyError):
            pass
        return output


def is_network_gap(gap):
    return gap.get("category") in NETWORK_CATEGORIES and bool(gap.get("labels", {}).get("instance")) and bool(gap.get("labels", {}).get("device"))


def retirement_evidence(labels, snapshot, collection, now, freshness):
    if snapshot is None or snapshot.source != "node_exporter_netclass" or snapshot.instance != labels.get("instance"):
        return None
    if not snapshot.complete or not snapshot.healthy or snapshot.error or not snapshot.devices:
        return None
    if not 0 <= now - snapshot.observed_at <= freshness:
        return None
    # An explicit failed scrape is a telemetry failure, even if a direct read works.
    for row in collection.series.get("targets", []):
        if row.labels.get("instance") == snapshot.instance:
            fresh = [(t, v) for t, v in row.points if now-freshness <= t <= now]
            if not fresh or fresh[-1][1] != 1:
                return None
    device = labels.get("device", "")
    if not CALICO_ENDPOINT.fullmatch(device) or device in snapshot.devices:
        return None
    return {"classification": "retired_resource", "reason": "ephemeral_calico_interface_absent_from_verified_current_host_inventory",
            "device": device, "inventory": snapshot.evidence(), "observed_at": snapshot.observed_at,
            "interface_absent": True, "ephemeral_interface": True, "recovery_claimed": False}
