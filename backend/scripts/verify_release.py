import base64
import json
import time
import httpx
from lab import get, run, report, forward, ROOT


def main():
    namespace = "sentinel-ai-sre"
    token = base64.b64decode(get("secret", "sentinel-secrets", namespace)["data"]["SENTINEL_API_TOKEN"]).decode()
    with forward(namespace, "sentinel", 8000) as port:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", timeout=30, trust_env=False) as client:
            health = client.get("/health"); health.raise_for_status()
            assert client.get("/api/v1/incidents").status_code == 401
            assert client.post("/api/v1/analysis/run").status_code == 401
            client.headers["Authorization"] = "Bearer "+token
            deadline = time.monotonic() + 180
            while True:
                ready = client.get("/ready")
                status = client.get("/api/v1/metrics/status"); status.raise_for_status()
                if ready.status_code == 200:
                    break
                if time.monotonic() > deadline:
                    report("readiness-failure.json", {"ready_status": ready.status_code, "metrics": status.json()})
                    raise RuntimeError("readiness_timeout")
                print(json.dumps({"waiting_for_readiness": True, "last_scan": status.json()["last_scan"], "error": status.json()["error"]}), flush=True)
                time.sleep(10)
            status = status.json()
            incidents = client.get("/api/v1/incidents?limit=500"); incidents.raise_for_status()
            items = incidents.json()["items"]
            evidence = {"health": health.json(), "ready_status": ready.status_code, "unauthenticated_read": 401, "unauthenticated_trigger": 401, "last_scan": status["last_scan"], "collection_failures": status["failures"], "unavailable_categories": status["unavailable"], "gap_count": len(status["gaps"]), "incident_count": len(items), "categories": sorted({i["anomaly"]["category"] for i in items}), "diagnosis_sources": sorted({i.get("diagnosis", {}).get("source", "none") for i in items})}
            response = client.post("/api/v1/analysis/run", timeout=180); response.raise_for_status()
            evidence["manual_analysis"] = response.json()
            ready = client.get("/ready")
            assert ready.status_code == 200
            pods = get("pods", "", namespace)["items"]
            pod = next(p for p in pods if p["metadata"].get("labels", {}).get("app") == "sentinel" and not p["metadata"].get("deletionTimestamp"))
            evidence["pod"] = pod["metadata"]["name"]
            evidence["image_id"] = pod["status"]["containerStatuses"][0]["imageID"]
            deployment = get("deployment", "sentinel", namespace)
            evidence["ready_replicas"] = deployment["status"].get("readyReplicas", 0)
            service = get("service", "sentinel", namespace)
            evidence["service_type"] = service["spec"]["type"]
            assert evidence["service_type"] == "ClusterIP"
            report("deployment-verification.json", evidence)
    # Runtime access tests are performed by the operator, never via the app API.
    pod_report = run("kubectl", "exec", "-i", "-n", namespace, evidence["pod"], "--", "python", "-", source=(ROOT/"scripts"/"pod_verify.py").read_text())
    report("live-integrations.json", json.loads(pod_report.strip().splitlines()[-1]))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__}), flush=True)
        raise SystemExit(1)
