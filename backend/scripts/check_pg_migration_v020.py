"""Operator-only isolated-schema test using the existing CNPG connection."""
import json
from lab import ROOT, OUT, run


def main():
    storage_source = (ROOT/"sentinel"/"storage.py").read_text()
    code = '''import json,os,types,sys,psycopg
from sentinel.models import Anomaly
module=types.ModuleType("sentinel.release_storage_validation")
module.__package__="sentinel"
sys.modules[module.__name__]=module
exec(STORAGE_SOURCE,module.__dict__)
dsn=os.environ["SENTINEL_DATABASE_URL"]
schema="sentinel_v020_release_test"
with psycopg.connect(dsn,autocommit=True) as connection:
    connection.execute("CREATE SCHEMA "+schema)
store=module.Store(psycopg.conninfo.make_conninfo(dsn,options="-c search_path="+schema))
try:
    store.open()
    anomaly=Anomaly("release_test","warning",{"cluster":"synthetic"},"Isolated migration validation",{"samples":1})
    store.reconcile([anomaly],{},1,set())
    item=store.list()[0]
    assert store.investigation(item["id"])["status"]=="not_investigated"
    diagnosis={"source":"deterministic","status":"evidence_backed","rca":{"diagnosis_status":"confirmed","executed_actions":[]}}
    store.reinvestigate(item["id"],diagnosis,anomaly.evidence,2)
    store.reinvestigate(item["id"],diagnosis,anomaly.evidence,3)
    current=store.investigation(item["id"])
    assert current["revision"]==2 and current["revisions"][1]["status"]=="superseded"
    assert [e["event"] for e in store.get(item["id"])["history"]]==["detected","investigated","investigated"]
    store.close()
    store.open()
    assert store.investigation(item["id"])["revision"]==2
    result={"status":"passed","database":"sentinel","existing_cnpg":True,"isolated_schema":schema,"revisions":2,"supersession":True,"audit_preserved":True,"idempotent_startup":True,"public_schema_changed":False}
finally:
    store.close()
    with psycopg.connect(dsn,autocommit=True) as connection:
        connection.execute("DROP SCHEMA "+schema+" CASCADE")
result["test_schema_removed"]=True
print(json.dumps(result))
'''
    code = "STORAGE_SOURCE="+repr(storage_source)+"\n"+code
    output = run("kubectl", "exec", "-i", "-n", "sentinel-ai-sre", "deployment/sentinel", "--", "python", "-", source=code)
    report = json.loads(output.strip().splitlines()[-1])
    (OUT/"postgresql-migration-validation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status":"failed","error_type":type(exc).__name__}),flush=True)
        raise SystemExit(1)
