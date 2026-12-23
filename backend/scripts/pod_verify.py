"""Sent through stdin by the deployment operator; never part of the image."""
import asyncio
import json
import os
import time
import socket
import httpx
import psycopg
from sentinel.config import Settings
from sentinel.models import Anomaly
from sentinel.storage import Store
from sentinel.investigation import Investigator
from sentinel.prometheus import Prometheus, Collector
from sentinel.kubernetes import KubernetesEvidence


async def main():
    report = {}
    dsn = os.environ["SENTINEL_DATABASE_URL"]
    with psycopg.connect(dsn, autocommit=True) as connection:
        row = connection.execute("SELECT current_user,current_database(),ssl,version FROM pg_stat_ssl WHERE pid=pg_backend_pid()").fetchone()
        report["database"] = {"role": row[0], "database": row[1], "tls": row[2], "tls_version": row[3], "verification": "verify-full"}
        connection.execute("CREATE SCHEMA sentinel_release_test")
    store = Store(psycopg.conninfo.make_conninfo(dsn, options="-c search_path=sentinel_release_test"))
    try:
        store.open()
        finding = Anomaly("release_test", "warning", {"cluster": "synthetic"}, "Synthetic storage verification", {"recent": {"samples": 12, "latest": 200}})
        store.reconcile([finding], {finding.fingerprint: {"source": "deterministic"}}, 1, set())
        store.reconcile([finding], {}, 2, set())
        items = store.list()
        assert len(items) == 1 and items[0]["occurrences"] == 2
        store.reconcile([], {}, 3, {finding.fingerprint})
        store.reconcile([], {}, 4, {finding.fingerprint})
        result = store.get(items[0]["id"])
        assert result["status"] == "resolved"
        assert [e["event"] for e in result["history"]] == ["detected", "observed", "resolved"]
        assert store.ping()
        report["postgresql_store_test"] = "passed_dedup_recovery_audit"
    finally:
        store.close()
        with psycopg.connect(dsn, autocommit=True) as connection:
            connection.execute("DROP SCHEMA sentinel_release_test CASCADE")
    report["test_schema_removed"] = True
    settings = Settings.from_env()
    metrics = Prometheus(settings)
    try:
        report["history_boundary_probes"] = {}
        for category in ("cpu", "memory"):
            query = Collector(metrics).query(category)
            rows = await metrics.instant(query, time.time()-7*86400)
            report["history_boundary_probes"][category+"_7d_series"] = len(rows)
    finally:
        await metrics.close()
    report["kubernetes_evidence"] = await KubernetesEvidence(settings).correlate(Anomaly("release_test", "warning", {"namespace": "sentinel-ai-sre", "pod": os.environ["HOSTNAME"]}, "Synthetic evidence test", {}), time.time())
    report["outbound_probes"] = {}
    for host, port in (("1.1.1.1", 443), ("fathom-ai.fathom-ai.svc", 8000)):
        try:
            with socket.create_connection((host, port), timeout=2):
                report["outbound_probes"][host] = "unexpectedly_reachable"
        except OSError:
            report["outbound_probes"][host] = "blocked_or_unreachable"
    # A small synthetic finding checks the actual configured model/gateway
    # without inventing a live incident or sending resource labels/secrets.
    synthetic = Anomaly("memory_growth", "warning", {}, "Synthetic memory growth diagnostic", {"recent": {"samples": 12, "latest": 200000000, "median": 150000000}, "baseline": {"samples": 100, "median": 100000000}}, .65)
    diagnosis = await Investigator(Settings.from_env()).investigate(synthetic)
    report["litellm_investigation"] = {"source": diagnosis["source"], "status": diagnosis["status"], "hypotheses": len(diagnosis["hypotheses"]), "recommendations": len(diagnosis["remediation_recommendations"]), "executed_actions": diagnosis["executed_actions"]}
    report["status"] = "passed" if diagnosis["source"] == "model" else "model_fallback"
    print(json.dumps(report), flush=True)


try:
    asyncio.run(main())
except Exception as exc:
    print(json.dumps({"status": "failed", "error_type": type(exc).__name__}), flush=True)
    raise SystemExit(1)
