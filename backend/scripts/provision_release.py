"""Operator-only bootstrap in the existing CNPG cluster; values never printed."""
import base64
import json
import secrets
from urllib.parse import quote
import httpx
from psycopg import sql
from lab import ROOT, get, run, report, forward


def main():
    ns = "sentinel-ai-sre"
    if run("kubectl", "get", "secret", "sentinel-secrets", "-n", ns, "--ignore-not-found", "-o", "name").strip():
        raise RuntimeError("secret_already_exists")
    cluster = get("cluster.postgresql.cnpg.io", "postgresql-cluster", "postgresql")
    primary = cluster["status"]["currentPrimary"]
    def psql(database, source):
        return run("kubectl", "exec", "-i", "-n", "postgresql", primary, "-c", "postgres", "--", "psql", "-X", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1", "-At", source=source).strip()
    owner = psql("postgres", "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='sentinel';")
    tables = psql("sentinel", "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema');")
    if owner != "sentinel_app" or tables != "0":
        raise RuntimeError("refusing_to_rotate_nonempty_or_unowned_database")
    password = secrets.token_urlsafe(48)
    psql("postgres", "ALTER ROLE sentinel_app PASSWORD " + sql.Literal(password).as_string() + ";")
    ca = base64.b64decode(get("secret", "postgresql-cluster-ca", "postgresql")["data"]["ca.crt"]).decode()
    dsn = f"postgresql://sentinel_app:{quote(password, safe='')}@postgresql-cluster-rw.postgresql.svc:5432/sentinel?sslmode=verify-full&sslrootcert=/etc/sentinel-db/ca.crt"
    # Securely persist the database credential immediately, before optional model setup.
    secret = {"apiVersion": "v1", "kind": "Secret", "metadata": {"name": "sentinel-secrets", "namespace": ns}, "type": "Opaque", "stringData": {"SENTINEL_DATABASE_URL": dsn, "SENTINEL_API_TOKEN": secrets.token_urlsafe(48)}}
    print(run("kubectl", "create", "-f", "-", source=json.dumps(secret)).strip(), flush=True)
    ca_obj = {"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": "sentinel-db-ca", "namespace": ns}, "data": {"ca.crt": ca}}
    print(run("kubectl", "apply", "-f", "-", source=json.dumps(ca_obj)).strip(), flush=True)
    master = base64.b64decode(get("secret", "litellm-auth", "ai-platform")["data"]["PROXY_MASTER_KEY"]).decode()
    with forward("ai-platform", "litellm", 4000) as port:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", headers={"Authorization": "Bearer "+master}, timeout=30) as client:
            response = client.get("/v1/models"); response.raise_for_status()
            model = next(m["id"] for m in response.json()["data"] if "gemini" in m["id"].lower())
            response = client.post("/key/generate", json={"models": [model], "key_alias": "aurowise-sentinel-phase1", "metadata": {"service": ns, "phase": "read-only"}, "max_budget": 5, "budget_duration": "30d"})
            response.raise_for_status()
            key = response.json()["key"]
    patch = {"data": {"SENTINEL_LITELLM_KEY": base64.b64encode(key.encode()).decode()}}
    # Patch via stdin: no secret values in process arguments or annotations.
    obj = get("secret", "sentinel-secrets", ns)
    obj["data"].update(patch["data"])
    print(run("kubectl", "replace", "-f", "-", source=json.dumps(obj)).strip(), flush=True)
    report("provisioning.json", {"status": "provisioned", "cnpg_cluster": "postgresql-cluster", "namespace": "postgresql", "database": "sentinel", "role": "sentinel_app", "secret": "sentinel-secrets", "litellm_model": model, "model_key": "dedicated scoped key", "key_budget_usd_per_30d": 5, "public_exposure": False})


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__, "http_status": exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None}), flush=True)
        raise SystemExit(1)
