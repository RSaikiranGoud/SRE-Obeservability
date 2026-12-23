"""Operator-only deployment evidence; never imported by the runtime."""
import hashlib
import json
import sys

from lab import OUT, get, report, run


PROTECTED = (
    ("cluster.postgresql.cnpg.io", "postgresql-cluster", "postgresql"),
    ("deployment", "litellm", "ai-platform"),
    ("deployment", "fathom-ai", "fathom-ai"),
    ("daemonset", "monitoring-prometheus-node-exporter", "monitoring"),
    ("statefulset", "prometheus-monitoring-kube-prometheus-prometheus", "monitoring"),
    ("configmap", "sentinel-config", "sentinel-ai-sre"),
    ("configmap", "sentinel-db-ca", "sentinel-ai-sre"),
)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def protected():
    result = {}
    for kind, name, namespace in PROTECTED:
        obj = get(kind, name, namespace)
        result[namespace + "/" + name] = {
            "uid": obj["metadata"]["uid"],
            "hash": digest(obj.get("spec", obj.get("data"))),
        }
    secret = get("secret", "sentinel-secrets", "sentinel-ai-sre")
    result["sentinel-secrets"] = {"uid": secret["metadata"]["uid"],
                                  "version": secret["metadata"]["resourceVersion"]}
    return result


CODE = '''import os,json,hashlib,psycopg,httpx
from sentinel.config import Settings
def digest(rows):
 return hashlib.sha256(json.dumps(rows,sort_keys=True).encode()).hexdigest()
baseline=BASELINE
result={}
with psycopg.connect(os.environ["SENTINEL_DATABASE_URL"],connect_timeout=5,options="-c default_transaction_read_only=on -c statement_timeout=15000") as c:
 for table,columns in (("sentinel_incidents","id"),("sentinel_audit","id,incident_id,created_at,event,payload"),("sentinel_investigations","id,incident_id,revision,created_at,supersedes,payload")):
  args=()
  condition=""
  if baseline:
   condition=" WHERE id=ANY(%s)"
   args=(baseline[table]["ids"],)
  rows=c.execute("SELECT "+columns+" FROM "+table+condition+" ORDER BY id",args).fetchall()
  result[table]={"count":len(rows),"hash":digest(rows)}
  if not baseline: result[table]["ids"]=[r[0] for r in rows]
  else: assert result[table]["hash"]==baseline[table]["hash"], table+" history changed"
 result["tls"]=c.execute("SELECT ssl FROM pg_stat_ssl WHERE pid=pg_backend_pid()").fetchone()[0]
if baseline:
 s=Settings.from_env()
 assert s.scan_interval==300 and s.baseline_days==7
 assert not s.collect_previous_logs and not s.collect_log_signals and not s.collect_application_logs
 with httpx.Client(base_url="http://127.0.0.1:8000",timeout=10,trust_env=False) as c:
  r=c.get("/health");r.raise_for_status();result["health"]=r.json();assert result["health"]["version"]=="0.2.1"
  r=c.get("/ready");r.raise_for_status();result["ready"]=r.json()
  r=c.get("/api/v1/metrics/status",headers={"Authorization":"Bearer "+os.environ["SENTINEL_API_TOKEN"]});r.raise_for_status()
  status=r.json();assert status["last_scan"] is not None and status["error"] is None
  result["scan"]={k:status[k] for k in ("last_scan","error","failures","baseline_days_requested")}
 result["scan_interval"]=s.scan_interval
 result["logs_disabled"]=True
print(json.dumps(result))
'''


def main(mode):
    baseline = None
    if mode == "capture":
        dep = get("deployment", "sentinel", "sentinel-ai-sre")
        rollback = {k: dep[k] for k in ("apiVersion", "kind", "spec")}
        rollback["metadata"] = {"name": "sentinel", "namespace": "sentinel-ai-sre"}
        (OUT/"rollback-deployment.json").write_text(json.dumps(rollback, indent=2))
        report("protected-before.json", protected())
    else:
        baseline = json.loads((OUT/"database-before.json").read_text())
        assert protected() == json.loads((OUT/"protected-before.json").read_text())
    code = "BASELINE="+repr(baseline)+"\n"+CODE
    output = run("kubectl", "exec", "-i", "-n", "sentinel-ai-sre", "deployment/sentinel", "--", "python", "-", source=code)
    data = json.loads(output.strip().splitlines()[-1])
    (OUT/("database-before.json" if mode == "capture" else "deployment-verification.json")).write_text(json.dumps(data, indent=2))
    for value in data.values():
        if isinstance(value, dict):
            value.pop("ids", None)
    print(json.dumps({"mode": mode, "protected_unchanged": mode != "capture", "evidence": data}), flush=True)


if __name__ == "__main__":
    main(sys.argv[1])
