"""Operator verification; no synthetic failures injected into live monitoring."""
import base64
import json
import sys
import time
import httpx
from lab import get, forward, OUT
from preflight_v011 import digest


def save(name, value):
    (OUT/name).write_text(json.dumps(value, indent=2), encoding="utf-8")


def main():
    baseline = json.loads((OUT/"incident-baseline.json").read_text())
    token = base64.b64decode(get("secret", "sentinel-secrets", "sentinel-ai-sre")["data"]["SENTINEL_API_TOKEN"]).decode()
    with forward("sentinel-ai-sre", "sentinel", 8000) as port, httpx.Client(base_url=f"http://127.0.0.1:{port}", headers={"Authorization": "Bearer "+token}, timeout=30, trust_env=False) as client:
        if "--baseline-active" in sys.argv:
            response = client.get("/api/v1/metrics/status"); response.raise_for_status()
            keys = {(g["category"], json.dumps(g["labels"], sort_keys=True)) for g in response.json()["gaps"] if g.get("labels", {}).get("device", "").startswith("cali")}
            matches = []
            for item in baseline["open_calico_incidents"]:
                resource = item["resource"]
                labels = {k:v for k,v in resource.items() if k not in {"cluster", "metric_category"}}
                if (resource["metric_category"], json.dumps(labels, sort_keys=True)) in keys:
                    matches.append(item["id"])
            data = {"active_gap_count": len(keys), "active_incident_ids": matches, "persisted_open_calico_incidents": baseline["count"]}
            save("active-gap-baseline.json", data)
            print(json.dumps(data), flush=True)
            return
        deadline = time.monotonic()+180
        while True:
            ready = client.get("/ready")
            if ready.status_code == 200:
                break
            if time.monotonic() > deadline:
                raise RuntimeError("readiness_timeout")
            print(json.dumps({"waiting_for_readiness": True}), flush=True)
            time.sleep(10)
        health = client.get("/health"); health.raise_for_status()
        assert health.json()["version"] == "0.1.1"
        assert client.get("/api/v1/incidents", headers={"Authorization": "Bearer invalid"}).status_code == 401
        assert client.post("/api/v1/analysis/run", headers={"Authorization": "Bearer invalid"}).status_code == 401
        response = client.post("/api/v1/analysis/run", timeout=180); response.raise_for_status()
        scan = response.json()
        if scan.get("status") != "completed":
            save("scan-failure.json", scan)
            raise RuntimeError("scan_not_completed")
        status = client.get("/api/v1/metrics/status"); status.raise_for_status()
        status = status.json()
        checks = []
        for old in baseline["open_calico_incidents"]:
            response = client.get("/api/v1/incidents/"+old["id"]); response.raise_for_status()
            item = response.json()
            current_hashes = {digest(event) for event in item["history"]}
            proof = item.get("retirement", {})
            check = {"id": old["id"], "device": old["resource"]["device"], "instance": old["resource"]["instance"], "status": item["status"], "same_fingerprint": item["fingerprint"] == old["fingerprint"], "same_first_detected": item["first_detected"] == old["first_detected"], "prior_audit_entries_preserved": all(event["hash"] in current_hashes for event in old["audit"]), "prior_audit_count": len(old["audit"]), "current_audit_count": len(item["history"]), "retirement_events": sum(e["event"] == "retired_resource" for e in item["history"]), "inventory_complete": proof.get("inventory", {}).get("complete"), "exporter_healthy": proof.get("inventory", {}).get("exporter_healthy"), "classification": item.get("classification")}
            assert check["same_fingerprint"] and check["same_first_detected"] and check["prior_audit_entries_preserved"]
            if item["status"] == "retired":
                assert check["classification"] == "retired_resource" and check["inventory_complete"] and check["exporter_healthy"] and check["retirement_events"] == 1
            checks.append(check)
        save("incident-audit-verification.json", checks)
        active_baseline = json.loads((OUT/"active-gap-baseline.json").read_text())
        original_active = set(active_baseline["active_incident_ids"])
        assert all(c["status"] == "retired" for c in checks if c["id"] in original_active)
        response = client.get("/api/v1/incidents?status=open&limit=500"); response.raise_for_status()
        opens = response.json()["items"]
        assert not (original_active & {item["id"] for item in opens})
        response = client.get("/api/v1/anomalies?limit=500"); response.raise_for_status()
        active = response.json()
        report = {"status": "passed", "health": health.json(), "ready_status": client.get("/ready").status_code, "scan": scan, "original_active_gaps": active_baseline["active_gap_count"], "original_active_incidents_retired": sum(c["id"] in original_active and c["status"] == "retired" for c in checks), "total_legacy_calico_incidents_retired": sum(c["status"] == "retired" for c in checks), "prior_audit_entries_preserved": all(c["prior_audit_entries_preserved"] for c in checks), "active_anomalies": active["total"], "open_incidents": len(opens), "collection_failures": status["failures"], "interface_inventories": status["interface_inventories"], "unavailable_metric_categories": status["unavailable"]}
        save("deployment-verification.json", report)
        print(json.dumps(report), flush=True)
    changes = []
    protected = json.loads((OUT/"protected-resources.json").read_text())
    for key, expected in protected.items():
        namespace, kind, name = key.split("/", 2)
        obj = get(kind, name, namespace)
        if obj["metadata"]["uid"] != expected["uid"] or digest(obj["spec"]) != expected["spec_hash"]:
            changes.append(key)
    config_baseline = json.loads((OUT/"configuration-baseline.json").read_text())
    config = get("configmap", "sentinel-config", "sentinel-ai-sre")
    secret = get("secret", "sentinel-secrets", "sentinel-ai-sre")
    unchanged = {"protected_resources_unchanged": not changes, "changed_resources": changes, "sentinel_config_unchanged": digest(config["data"]) == config_baseline["data_hash"], "sentinel_secret_unchanged": {"uid": secret["metadata"]["uid"], "resource_version": secret["metadata"]["resourceVersion"]} == config_baseline["secret_metadata"], "scan_interval": config["data"].get("SENTINEL_SCAN_INTERVAL"), "baseline_days": config["data"].get("SENTINEL_BASELINE_DAYS")}
    save("unchanged-resources-verification.json", unchanged)
    assert not changes and unchanged["sentinel_config_unchanged"] and unchanged["sentinel_secret_unchanged"]
    print(json.dumps(unchanged), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__}), flush=True)
        raise SystemExit(1)
