"""Read-only live evidence replay. No logs, model calls or live database writes."""
import asyncio
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlencode
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lab import forward, OUT
from sentinel.config import Settings
from sentinel.engine import Engine
from sentinel.kubernetes import KubernetesEvidence
from sentinel.prometheus import Prometheus, Collector
from sentinel.storage import Store


class OperatorReads(KubernetesEvidence):
    def __init__(self, settings):
        super().__init__(settings)
        self.reads = []

    async def get(self, path, params=None):
        if "/secrets" in path or path.endswith("/log") or "/exec" in path:
            raise ValueError("operation_not_permitted_for_validation")
        self.reads.append({"method": "GET", "path": path})
        url = path+("?"+urlencode(params) if params else "")
        def execute():
            result = subprocess.run(["kubectl", "get", "--raw", url], capture_output=True, timeout=25)
            if result.returncode:
                raise OSError("authorized_api_read_unavailable")
            return result.stdout
        return await asyncio.to_thread(execute)


async def replay(port):
    settings = Settings(prometheus_url=f"http://127.0.0.1:{port}", kubernetes_url="https://kubernetes.default.svc", metric_filter='namespace="cert-manager",pod="crashloop-demo"', categories=("pod_error", "restarts", "cpu", "memory", "identity", "memory_limit", "cpu_limit"), llm_max_calls=0, collect_previous_logs=False, collect_application_logs=False, collect_log_signals=False)
    prometheus = Prometheus(settings)
    db = Store("sqlite:///:memory:"); db.open()
    kube = OperatorReads(settings)
    engine = Engine(settings, Collector(prometheus), db)
    engine.kubernetes = kube
    try:
        result = await engine.run()
        if result["status"] not in {"completed", "degraded"}:
            raise RuntimeError("live_replay_scan_failed")
        reports = []
        for incident in db.list():
            investigation = db.investigation(incident["id"])
            diagnosis = investigation.get("diagnosis", {})
            if diagnosis.get("root_cause", {}).get("category") == "intentional_exit":
                reports.append(investigation)
        if not reports:
            raise RuntimeError("no_evidence_backed_intentional_exit_diagnosis")
        assert all(item["rca"]["diagnosis_status"] == "confirmed" for item in reports)
        evidence = {"validation_mode": "read_only_live_replay_local_store", "deployed_service_unchanged": True, "scan": result, "previous_log_reads": 0, "model_calls": 0, "requests": kube.reads, "investigations": reports}
        (OUT/"crashloop-demo-live-rca.json").write_text(json.dumps(evidence, indent=2), encoding="utf-8")
        first = reports[0]
        summary = {"status": "passed", "validation_mode": evidence["validation_mode"], "detected_incidents": result["detected"], "confirmed_intentional_exit_investigations": len(reports), "root_cause": first["rca"]["most_likely_root_cause"], "recommendation": first["rca"]["recommended_remediation"], "waiting_reason": first["evidence"]["kubernetes"]["container"]["waiting"]["reason"], "previous_exit_code": first["evidence"]["kubernetes"]["container"]["previous_termination"]["exit_code"], "image": first["evidence"]["kubernetes"]["container"]["image"], "previous_logs": first["evidence"]["kubernetes"]["previous_logs"]["status"], "metrics": first["evidence"]["failure_metrics"], "live_database_writes": 0, "deployed_service_changed": False}
        (OUT/"crashloop-demo-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
        print(json.dumps(summary), flush=True)
    finally:
        await prometheus.close()
        db.close()


if __name__ == "__main__":
    try:
        with forward("monitoring", "monitoring-kube-prometheus-prometheus", 9090) as port:
            asyncio.run(replay(port))
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__, "detail": str(exc) if isinstance(exc, RuntimeError) else "suppressed"}), flush=True)
        raise SystemExit(1)
