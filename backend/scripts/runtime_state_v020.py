import json
from lab import run, OUT

code = '''import json,os,psycopg
from sentinel.config import Settings
s=Settings.from_env()
assert not s.collect_previous_logs and not s.collect_application_logs and not s.collect_log_signals
with psycopg.connect(os.environ["SENTINEL_DATABASE_URL"]) as connection:
    row=connection.execute("SELECT current_user,current_database(),ssl,version FROM pg_stat_ssl WHERE pid=pg_backend_pid()").fetchone()
    table=connection.execute("SELECT to_regclass('public.sentinel_investigations')::text").fetchone()[0]
    counts=dict(connection.execute("SELECT status,count(*) FROM sentinel_investigations GROUP BY status").fetchall())
print(json.dumps({"database_role":row[0],"database":row[1],"tls":row[2],"tls_version":row[3],"revision_table":table,"revision_counts":counts,"previous_logs_enabled":s.collect_previous_logs,"application_logs_enabled":s.collect_application_logs,"current_log_signals_enabled":s.collect_log_signals,"scan_interval":s.scan_interval,"baseline_days":s.baseline_days,"llm_model":s.litellm_model,"llm_max_calls":s.llm_max_calls}))
'''
result = run("kubectl","exec","-i","-n","sentinel-ai-sre","deployment/sentinel","--","python","-",source=code)
data = json.loads(result.strip().splitlines()[-1])
(OUT/"runtime-state.json").write_text(json.dumps(data,indent=2),encoding="utf-8")
print(json.dumps(data),flush=True)
