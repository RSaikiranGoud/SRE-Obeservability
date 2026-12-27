"""Bounded read-only Kubernetes inventory. Reuses the existing GET client."""

import json
import re
import time
from urllib.parse import quote

from .redaction import Redactor

KINDS = {
    "nodes": ("Node", "/api/v1/nodes", False),
    "namespaces": ("Namespace", "/api/v1/namespaces", False),
    "pods": ("Pod", "/api/v1/pods", True),
    "deployments": ("Deployment", "/apis/apps/v1/deployments", True),
    "statefulsets": ("StatefulSet", "/apis/apps/v1/statefulsets", True),
    "daemonsets": ("DaemonSet", "/apis/apps/v1/daemonsets", True),
    "jobs": ("Job", "/apis/batch/v1/jobs", True),
    "cronjobs": ("CronJob", "/apis/batch/v1/cronjobs", True),
    "services": ("Service", "/api/v1/services", True),
    "persistentvolumes": ("PersistentVolume", "/api/v1/persistentvolumes", False),
    "persistentvolumeclaims": ("PersistentVolumeClaim", "/api/v1/persistentvolumeclaims", True),
    "events": ("Event", "/api/v1/events", True),
}
SENSITIVE = ("password", "token", "secret", "authorization", "credential", "key")
NAME = re.compile(r"^[a-z0-9]([-a-z0-9]*[a-z0-9])?$")
MAX_ITEMS = 200
PAGE_SIZE = 50
MAX_PAGES = 8
MAX_LIST_BYTES = 4_000_000
LIST_TIME_SECONDS = 15.0
CONTINUE = re.compile(r"^[A-Za-z0-9._~+/=-]{1,2048}$")
ALLOWED_QUERY = {"kind", "namespace", "name", "scope"}
INCIDENT_KINDS = ("pods", "services", "nodes", "deployments", "statefulsets", "daemonsets", "jobs", "cronjobs")


class InventoryError(Exception):
    pass


def _safe_map(values, redactor):
    cleaned = {}
    for key, value in (values or {}).items():
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        if any(term in key.lower() for term in SENSITIVE):
            cleaned[key] = "[REDACTED]"
        else:
            cleaned[key] = redactor.text(value, 200)
        if len(cleaned) >= 20:
            break
    return cleaned


def _status(kind, obj):
    spec, status, meta = obj.get("spec") or {}, obj.get("status") or {}, obj.get("metadata") or {}
    if kind == "Node":
        conditions = {item.get("type"): item.get("status") for item in status.get("conditions") or [] if item.get("type")}
        return {"ready": conditions.get("Ready"), "memory_pressure": conditions.get("MemoryPressure"), "disk_pressure": conditions.get("DiskPressure")}
    if kind == "Pod":
        restarts = sum(item.get("restartCount", 0) for item in status.get("containerStatuses") or [])
        owners = [{"kind": item.get("kind"), "name": item.get("name")} for item in meta.get("ownerReferences") or [] if item.get("name")]
        return {"phase": status.get("phase"), "node": spec.get("nodeName"), "restarts": restarts, "owners": owners[:4]}
    if kind in {"Deployment", "StatefulSet", "DaemonSet"}:
        return {"desired": spec.get("replicas", status.get("desiredNumberScheduled")), "ready": status.get("readyReplicas", status.get("numberReady")), "available": status.get("availableReplicas")}
    if kind in {"Job", "CronJob"}:
        return {"succeeded": status.get("succeeded"), "failed": status.get("failed"), "active": status.get("active"), "schedule": spec.get("schedule")}
    if kind == "Service":
        return {"type": spec.get("type"), "cluster_ip": spec.get("clusterIP"), "selector": spec.get("selector") or {}}
    if kind == "PersistentVolumeClaim":
        return {"phase": status.get("phase"), "volume": spec.get("volumeName"), "storage_class": spec.get("storageClassName")}
    if kind == "PersistentVolume":
        return {"phase": status.get("phase"), "claim": (spec.get("claimRef") or {}).get("name"), "storage_class": spec.get("storageClassName")}
    if kind == "Event":
        involved = obj.get("involvedObject") or {}
        return {"reason": obj.get("reason"), "type": obj.get("type"), "count": obj.get("count"), "involved_kind": involved.get("kind"), "involved_name": involved.get("name"), "last_seen": obj.get("lastTimestamp") or obj.get("eventTime")}
    if kind == "Namespace":
        return {"phase": status.get("phase")}
    return {}


def summarise(kind, obj, redactor):
    meta = obj.get("metadata") or {}
    namespace = meta.get("namespace") or ""
    name = meta.get("name") or ""
    item = {
        "kind": kind,
        "name": name,
        "namespace": namespace,
        "uid": meta.get("uid") or "",
        "labels": _safe_map(meta.get("labels"), redactor),
        "annotations": _safe_map(meta.get("annotations"), redactor),
        "status": _status(kind, obj),
        "resource": f"{namespace}/{name}" if namespace and name else name,
    }
    if kind == "Event":
        item["message"] = redactor.text(obj.get("message") or "", 300)
    return item


def relationships(items):
    pods = [item for item in items if item["kind"] == "Pod"]
    services = [item for item in items if item["kind"] == "Service"]
    related = []
    for pod in pods:
        labels = pod.get("labels") or {}
        matched = []
        for service in services:
            selector = (service.get("status") or {}).get("selector") or {}
            if service.get("namespace") == pod.get("namespace") and selector and all(labels.get(key) == value for key, value in selector.items()):
                matched.append(service["resource"])
        owners = (pod.get("status") or {}).get("owners") or []
        related.append({
            "pod": pod["resource"],
            "namespace": pod.get("namespace"),
            "node": (pod.get("status") or {}).get("node"),
            "workload": owners[0] if owners else None,
            "services": matched,
        })
    return related


def validate_query(params):
    extra = set(params) - ALLOWED_QUERY
    if extra:
        raise ValueError("unexpected_query")
    kind = params.get("kind") or ""
    namespace = params.get("namespace") or ""
    name = params.get("name") or ""
    scope = params.get("scope") or ""
    if kind and kind not in KINDS:
        raise ValueError("kind_not_allowlisted")
    if namespace and not NAME.fullmatch(namespace):
        raise ValueError("invalid_namespace")
    if name and not NAME.fullmatch(name):
        raise ValueError("invalid_name")
    if scope and scope != "incident":
        raise ValueError("scope_not_allowlisted")
    if scope == "incident" and (not namespace or not name):
        raise ValueError("incident_scope_requires_namespace_and_pod")
    if name and kind and KINDS[kind][2] and not namespace:
        raise ValueError("namespace_required")
    return kind, namespace, name, scope


def _path(kind_key, namespace, name):
    _, path, namespaced = KINDS[kind_key]
    if namespaced and namespace:
        parts = path.split("/")
        path = "/".join(parts[:-1] + ["namespaces", quote(namespace, safe=""), parts[-1]])
    if name:
        path += "/" + quote(name, safe="")
    return path


async def _list_objects(kubernetes, path):
    started = time.monotonic()
    objects, token, pages, used = [], "", 0, 0
    truncated = False
    while True:
        if pages >= MAX_PAGES or (time.monotonic() - started) > LIST_TIME_SECONDS:
            truncated = True
            break
        params = {"limit": PAGE_SIZE}
        if token:
            if not CONTINUE.fullmatch(token):
                raise InventoryError("invalid_continue_token")
            params["continue"] = token
        raw = await kubernetes.get(path, params)
        used += len(raw)
        if used > MAX_LIST_BYTES:
            raise InventoryError("inventory_byte_budget_exceeded")
        payload = json.loads(raw)
        if not isinstance(payload, dict):
            raise InventoryError("invalid_inventory_payload")
        objects.extend(obj for obj in (payload.get("items") or []) if isinstance(obj, dict))
        pages += 1
        token = str((payload.get("metadata") or {}).get("continue") or "")
        if not token:
            break
        if len(objects) >= MAX_ITEMS:
            truncated = True
            break
    if len(objects) > MAX_ITEMS:
        truncated = True
    return objects[:MAX_ITEMS], truncated


async def collect(settings, kubernetes, params=None):
    if not settings.inventory_query_enabled:
        raise PermissionError("live_api_disabled")
    if not settings.kubernetes_url:
        raise InventoryError("kubernetes_unconfigured")
    kind, namespace, name, scope = validate_query(params or {})
    redactor = Redactor(settings)
    if scope == "incident":
        return await collect_incident(settings, kubernetes, namespace, name, redactor)
    selected = [kind] if kind else list(KINDS)
    items, unavailable = [], []
    for key in selected:
        type_name, _, namespaced = KINDS[key]
        if namespaced is False and namespace and key not in {"nodes", "namespaces", "persistentvolumes"}:
            continue
        try:
            if name:
                raw = json.loads(await kubernetes.get(_path(key, namespace, name), None))
                objects, truncated = ([raw] if isinstance(raw, dict) else []), False
            else:
                objects, truncated = await _list_objects(kubernetes, _path(key, namespace, name))
        except Exception:
            unavailable.append({"kind": type_name, "reason": "kubernetes_unavailable_or_denied"})
            continue
        for obj in objects:
            if isinstance(obj, dict):
                items.append(summarise(type_name, obj, redactor))
        if truncated:
            unavailable.append({"kind": type_name, "reason": "truncated_list"})
    return {
        "status": "ok" if items else "empty",
        "environment": settings.cluster,
        "items": items,
        "relationships": relationships(items),
        "unavailable": unavailable,
        "total": len(items),
    }


async def _read_kind(kubernetes, kind_key, namespace, name, redactor):
    type_name, _, _ = KINDS[kind_key]
    if name:
        raw = json.loads(await kubernetes.get(_path(kind_key, namespace, name), None))
        objects = [raw] if isinstance(raw, dict) else []
    else:
        objects, _ = await _list_objects(kubernetes, _path(kind_key, namespace, name))
    return [summarise(type_name, obj, redactor) for obj in objects if isinstance(obj, dict)]


async def collect_incident(settings, kubernetes, namespace, pod, redactor):
    items, unavailable = [], []
    try:
        pods = await _read_kind(kubernetes, "pods", namespace, pod, redactor)
        items.extend(pods)
    except Exception:
        unavailable.append({"kind": "Pod", "reason": "kubernetes_unavailable_or_denied"})
        pods = []
    try:
        items.extend(await _read_kind(kubernetes, "services", namespace, "", redactor))
    except Exception:
        unavailable.append({"kind": "Service", "reason": "kubernetes_unavailable_or_denied"})
    node = ((pods[0].get("status") or {}).get("node") if pods else None) or ""
    if node and NAME.fullmatch(node):
        try:
            items.extend(await _read_kind(kubernetes, "nodes", "", node, redactor))
        except Exception:
            unavailable.append({"kind": "Node", "reason": "kubernetes_unavailable_or_denied"})
    owners = ((pods[0].get("status") or {}).get("owners") if pods else None) or []
    owner = owners[0] if owners else None
    owner_kind = {
        "Deployment": "deployments",
        "StatefulSet": "statefulsets",
        "DaemonSet": "daemonsets",
        "Job": "jobs",
        "CronJob": "cronjobs",
    }.get((owner or {}).get("kind") or "")
    owner_name = (owner or {}).get("name") or ""
    if (owner or {}).get("kind") == "ReplicaSet" and owner_name and NAME.fullmatch(owner_name):
        try:
            raw = json.loads(await kubernetes.get(
                "/apis/apps/v1/namespaces/" + quote(namespace, safe="") + "/replicasets/" + quote(owner_name, safe=""),
                None,
            ))
            if isinstance(raw, dict):
                items.append(summarise("ReplicaSet", raw, redactor))
        except Exception:
            unavailable.append({"kind": "ReplicaSet", "reason": "kubernetes_unavailable_or_denied"})
    elif owner_kind and owner_name and NAME.fullmatch(owner_name):
        try:
            items.extend(await _read_kind(kubernetes, owner_kind, namespace, owner_name, redactor))
        except Exception:
            unavailable.append({"kind": KINDS[owner_kind][0], "reason": "kubernetes_unavailable_or_denied"})
    return {
        "status": "ok" if items else "empty",
        "environment": settings.cluster,
        "items": items,
        "relationships": relationships(items),
        "unavailable": unavailable,
        "total": len(items),
        "scope": "incident",
    }


async def correlate_resource(settings, kubernetes, resource):
    namespace, pod = resource.get("namespace"), resource.get("pod")
    if not settings.inventory_query_enabled or not namespace or not pod:
        return {"status": "disabled_or_unmapped"}
    try:
        inventory = await collect(settings, kubernetes, {"scope": "incident", "namespace": namespace, "name": pod})
    except (PermissionError, InventoryError, ValueError):
        return {"status": "inventory_unavailable"}
    related = incident_relationships(inventory, resource)
    return {"status": inventory["status"], "related": related, "unavailable": inventory["unavailable"]}


def incident_relationships(inventory, resource):
    namespace, pod = resource.get("namespace"), resource.get("pod")
    if not namespace or not pod:
        return None
    target = f"{namespace}/{pod}"
    for item in inventory.get("relationships") or []:
        if item.get("pod") == target:
            return item
    return None
