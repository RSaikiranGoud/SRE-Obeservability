"""Rollback and complete API-visible incident/audit baseline; no credentials saved."""
import base64
import json
import httpx
from lab import get, forward, OUT
from preflight_v011 import digest


def main():
    dep = get("deployment", "sentinel", "sentinel-ai-sre")
    backup = {k:dep[k] for k in ("apiVersion", "kind", "spec")}
    backup["metadata"] = {"name": "sentinel", "namespace": "sentinel-ai-sre"}
    (OUT/"rollback-deployment.json").write_text(json.dumps(backup, indent=2), encoding="utf-8")
    protected = {}
    for kind,name,namespace in (("cluster.postgresql.cnpg.io", "postgresql-cluster", "postgresql"), ("deployment", "litellm", "ai-platform"), ("deployment", "fathom-ai", "fathom-ai"), ("daemonset", "monitoring-prometheus-node-exporter", "monitoring"), ("statefulset", "prometheus-monitoring-kube-prometheus-prometheus", "monitoring")):
        obj = get(kind, name, namespace)
        protected[f"{namespace}/{kind}/{name}"] = {"uid": obj["metadata"]["uid"], "spec_hash": digest(obj["spec"])}
    config = get("configmap", "sentinel-config", "sentinel-ai-sre")
    secret = get("secret", "sentinel-secrets", "sentinel-ai-sre")
    baseline = {"protected": protected, "config_hash": digest(config["data"]), "secret_uid": secret["metadata"]["uid"], "secret_version": secret["metadata"]["resourceVersion"], "image": dep["spec"]["template"]["spec"]["containers"][0]["image"], "incidents": []}
    token = base64.b64decode(secret["data"]["SENTINEL_API_TOKEN"]).decode()
    with forward("sentinel-ai-sre", "sentinel", 8000) as port, httpx.Client(base_url=f"http://127.0.0.1:{port}", headers={"Authorization": "Bearer "+token}, timeout=30, trust_env=False) as client:
        response = client.get("/api/v1/incidents?limit=500"); response.raise_for_status()
        for item in response.json()["items"]:
            detail = client.get("/api/v1/incidents/"+item["id"]); detail.raise_for_status()
            baseline["incidents"].append({"id": item["id"], "fingerprint": item["fingerprint"], "first_detected": item["first_detected"], "status": item["status"], "category": item["anomaly"]["category"], "resource": item["anomaly"]["resource"], "audit_hashes": [digest(event) for event in detail.json()["history"]]})
    (OUT/"deployment-baseline.json").write_text(json.dumps(baseline, indent=2), encoding="utf-8")
    print(json.dumps({"status": "saved", "old_image": baseline["image"], "incident_count": len(baseline["incidents"]), "retired_incidents": sum(i["status"] == "retired" for i in baseline["incidents"]), "protected_resources": len(protected)}), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__}), flush=True)
        raise SystemExit(1)
