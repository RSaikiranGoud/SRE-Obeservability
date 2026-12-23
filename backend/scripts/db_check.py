import base64
import json
import ssl
from pathlib import Path
import psycopg
from lab import forward, get, report, OUT


def main():
    data = get("secret", "postgresql-cluster-superuser", "postgresql")["data"]
    ca = base64.b64decode(get("secret", "postgresql-cluster-ca", "postgresql")["data"]["ca.crt"])
    path = OUT/"postgresql-ca.crt"; path.write_bytes(ca)
    with forward("postgresql", "postgresql-cluster-rw", 5432) as port:
        for host in ("postgresql-cluster-rw.postgresql.svc", "postgresql-cluster-rw.postgresql.svc.cluster.local"):
            try:
                with psycopg.connect(host=host, hostaddr="127.0.0.1", port=port, dbname="postgres", user=base64.b64decode(data["username"]).decode(), password=base64.b64decode(data["password"]).decode(), sslmode="verify-full", sslrootcert=str(path), connect_timeout=10) as conn:
                    rows = conn.execute("SELECT rolname FROM pg_roles WHERE rolname='sentinel_app'").fetchall()
                    report("db-access-check.json", {"host": host, "connected": True, "sentinel_role_exists": bool(rows)})
                    return
            except psycopg.OperationalError as exc:
                # Error classification only; never serialize a connection exception.
                text = str(exc).lower()
                classifications = [term for term in ("certificate verify failed", "does not match host name", "password authentication failed", "no pg_hba.conf entry", "root certificate file", "connection refused", "timeout expired", "could not translate host name", "server closed the connection", "ssl connection has been closed") if term in text]
                print(json.dumps({"host": host, "connected": False, "classification": classifications, "sqlstate": exc.sqlstate}), flush=True)


if __name__ == "__main__":
    main()
