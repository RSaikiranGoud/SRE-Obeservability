"""Credential-free deployed RCA, revision, audit and unchanged-infrastructure checks."""
import base64
import json
import time
import httpx
from lab import get, forward, OUT
from preflight_v011 import digest


def save(name, value):
    (OUT/name).write_text(json.dumps(value, indent=2), encoding="utf-8")


def main():
    baseline = json.loads((OUT/"deployment-baseline.json").read_text())
    token = base64.b64decode(get("secret", "sentinel-secrets", "sentinel-ai-sre")["data"]["SENTINEL_API_TOKEN"]).decode()
    headers = {"Authorization": "Bearer "+token}
    with forward("sentinel-ai-sre", "sentinel", 8000) as port, httpx.Client(base_url=f"http://127.0.0.1:{port}", headers=headers, timeout=30, trust_env=False) as client:
        deadline = time.monotonic()+240
        while client.get("/ready").status_code != 200:
            status = client.get("/api/v1/metrics/status").json()
            print(json.dumps({"waiting_for_readiness": True, "last_scan": status.get("last_scan"), "error": status.get("error")}), flush=True)
            if time.monotonic() > deadline:
                save("readiness-failure.json", status)
                raise RuntimeError("readiness_timeout")
            time.sleep(10)
        health = client.get("/health").json()
        assert health["version"] == "0.2.0"
        assert client.get("/api/v1/incidents", headers={"Authorization":"Bearer invalid"}).status_code == 401
        assert client.post("/api/v1/incidents/unknown/investigate", headers={"Authorization":"Bearer invalid"}).status_code == 401
        response = client.post("/api/v1/analysis/run", timeout=240)
        if response.status_code == 409:
            time.sleep(2)
            response = client.post("/api/v1/analysis/run", timeout=240)
        response.raise_for_status()
        scan = response.json()
        if scan["status"] != "completed":
            save("scan-failure.json", scan)
            raise RuntimeError("scan_degraded")
        current = client.get("/api/v1/incidents?limit=500"); current.raise_for_status()
        items = current.json()["items"]
        demo = [item for item in items if item["status"] == "open" and item["anomaly"]["resource"].get("namespace") == "cert-manager" and item["anomaly"]["resource"].get("pod") == "crashloop-demo" and item["anomaly"]["category"] in {"pod_restarts", "pod_error"}]
        if not demo:
            raise RuntimeError("no_open_demo_restart_incident")
        item = next((i for i in demo if i["anomaly"]["category"] == "pod_restarts"), demo[0])
        path = "/api/v1/incidents/"+item["id"]
        initial = client.get(path+"/investigation"); initial.raise_for_status()
        before_revision = initial.json().get("revision", 0)
        response = client.post(path+"/investigate", timeout=180); response.raise_for_status()
        investigation = response.json()
        assert investigation["revision"] == before_revision+1
        assert investigation["rca"]["diagnosis_status"] == "confirmed"
        assert investigation["diagnosis"]["root_cause"]["category"] == "intentional_exit"
        context = investigation["evidence"]["kubernetes"]
        assert context["container"]["startup"]["explicit_exit_1"] is True
        assert context["container"]["previous_termination"]["exit_code"] == 1
        assert context["previous_logs"]["status"] == "disabled"
        assert investigation["rca"]["executed_actions"] == []
        assert not any(word in " ".join(investigation["rca"]["recommended_remediation"]).lower() for word in ("probe", "memory", "exporter", "network"))
        if before_revision:
            assert investigation["revisions"][1]["status"] == "superseded"
        assert client.post(path+"/investigate").status_code == 429
        save("deployed-crashloop-demo-rca.json", investigation)
        checks = []
        for old in baseline["incidents"]:
            response = client.get("/api/v1/incidents/"+old["id"]); response.raise_for_status()
            current_item = response.json()
            hashes = {digest(event) for event in current_item["history"]}
            check = {"id": old["id"], "same_identity": current_item["fingerprint"] == old["fingerprint"], "same_first_detected": current_item["first_detected"] == old["first_detected"], "prior_audit_preserved": all(value in hashes for value in old["audit_hashes"]), "was_retired": old["status"] == "retired", "status": current_item["status"]}
            assert check["same_identity"] and check["same_first_detected"] and check["prior_audit_preserved"]
            if check["was_retired"]:
                assert check["status"] == "retired"
            checks.append(check)
        save("audit-preservation.json", checks)
        metrics = client.get("/api/v1/metrics/status").json()
        status = {"status": "passed", "health": health, "ready": client.get("/ready").status_code, "manual_scan": scan, "existing_incidents_preserved": len(checks), "retired_incidents_preserved": sum(c["was_retired"] for c in checks), "audit_preserved": True, "demo_incident_id": item["id"], "demo_root_cause": investigation["rca"]["most_likely_root_cause"], "demo_recommendation": investigation["rca"]["recommended_remediation"], "demo_revision": investigation["revision"], "supersession_verified": bool(before_revision), "previous_logs": context["previous_logs"]["status"], "rate_limit_status": 429, "collection_failures": metrics["failures"]}
        save("deployment-verification.json", status)
        print(json.dumps(status), flush=True)
    changed = []
    for key, expected in baseline["protected"].items():
        namespace, kind, name = key.split("/", 2)
        value = get(kind, name, namespace)
        if value["metadata"]["uid"] != expected["uid"] or digest(value["spec"]) != expected["spec_hash"]:
            changed.append(key)
    config = get("configmap", "sentinel-config", "sentinel-ai-sre")
    secret = get("secret", "sentinel-secrets", "sentinel-ai-sre")
    preserved = {"protected_resources_changed": changed, "config_unchanged": digest(config["data"]) == baseline["config_hash"], "secret_unchanged": secret["metadata"]["uid"] == baseline["secret_uid"] and secret["metadata"]["resourceVersion"] == baseline["secret_version"], "scan_interval": config["data"].get("SENTINEL_SCAN_INTERVAL"), "baseline_days": config["data"].get("SENTINEL_BASELINE_DAYS")}
    save("unchanged-resources-verification.json", preserved)
    assert not changed and preserved["config_unchanged"] and preserved["secret_unchanged"]
    print(json.dumps(preserved), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status":"failed","error_type":type(exc).__name__,"detail":str(exc) if isinstance(exc,RuntimeError) else "suppressed"}),flush=True)
        raise SystemExit(1)
