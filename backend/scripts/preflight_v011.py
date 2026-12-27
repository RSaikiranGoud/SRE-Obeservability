"""Credential-free rollback and incident audit baseline for the authorized release."""
import base64
import hashlib
import json
import httpx
from lab import get, forward, report, OUT


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def main():
    deployment = get("deployment", "sentinel", "sentinel-ai-sre")
    # Deployment has Secret references only. It is a reviewable rollback artifact.
    backup = {k:deployment[k] for k in ("apiVersion", "kind", "spec")}
    backup["metadata"] = {"name": "sentinel", "namespace": "sentinel-ai-sre"}
    (OUT/"rollback-deployment.json").write_text(json.dumps(backup, indent=2), encoding="utf-8")
    exporter_pods = get("pods", "", "monitoring")["items"]
    exporters = []
    for pod in exporter_pods:
        if pod["metadata"].get("labels", {}).get("app.kubernetes.io/name") != "prometheus-node-exporter":
            continue
        for container in pod["spec"]["containers"]:
            exporters.append({"pod": pod["metadata"]["name"], "node": pod["spec"].get("nodeName"), "host_ip": pod["status"].get("hostIP"), "host_network": pod["spec"].get("hostNetwork"), "container": container["name"], "command": container.get("command", []), "args": container.get("args", []), "ports": container.get("ports", [])})
    report("exporter-layout.json", exporters)
    config = get("configmap", "sentinel-config", "sentinel-ai-sre")
    protected = {}
    for kind, name, namespace in (("cluster.postgresql.cnpg.io", "postgresql-cluster", "postgresql"), ("deployment", "litellm", "ai-platform"), ("deployment", "fathom-ai", "fathom-ai"), ("daemonset", "monitoring-prometheus-node-exporter", "monitoring"), ("statefulset", "prometheus-monitoring-kube-prometheus-prometheus", "monitoring")):
        obj = get(kind, name, namespace)
        protected[f"{namespace}/{kind}/{name}"] = {"uid": obj["metadata"]["uid"], "spec_hash": digest(obj["spec"])}
    report("protected-resources.json", protected)
    report("configuration-baseline.json", {"data_hash": digest(config["data"]), "scan_interval": config["data"].get("SENTINEL_SCAN_INTERVAL"), "baseline_days": config["data"].get("SENTINEL_BASELINE_DAYS"), "secret_metadata": {"uid": get("secret", "sentinel-secrets", "sentinel-ai-sre")["metadata"]["uid"], "resource_version": get("secret", "sentinel-secrets", "sentinel-ai-sre")["metadata"]["resourceVersion"]}})
    token = base64.b64decode(get("secret", "sentinel-secrets", "sentinel-ai-sre")["data"]["SENTINEL_API_TOKEN"]).decode()
    with forward("sentinel-ai-sre", "sentinel", 8000) as port:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", headers={"Authorization": "Bearer "+token}, timeout=30, trust_env=False) as client:
            response = client.get("/api/v1/incidents?status=open&limit=500"); response.raise_for_status()
            incidents = []
            for item in response.json()["items"]:
                anomaly = item["anomaly"]
                resource = anomaly["resource"]
                if anomaly["category"] != "telemetry_gap" or not resource.get("device", "").startswith("cali"):
                    continue
                detail = client.get("/api/v1/incidents/"+item["id"]); detail.raise_for_status()
                incidents.append({"id": item["id"], "fingerprint": item["fingerprint"], "resource": resource, "status": item["status"], "first_detected": item["first_detected"], "audit": [{"at": e["at"], "event": e["event"], "hash": digest(e)} for e in detail.json()["history"]]})
            report("incident-baseline.json", {"open_calico_incidents": incidents, "count": len(incidents)})


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__}), flush=True)
        raise SystemExit(1)
