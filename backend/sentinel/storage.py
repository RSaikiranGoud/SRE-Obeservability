"""Sentinel-owned incident data only; never opens an infrastructure control connection."""
import json
import sqlite3
import threading
import uuid
from contextlib import closing, contextmanager
from .network_inventory import CALICO_ENDPOINT, NETWORK_CATEGORIES


class Store:
    def __init__(self, url):
        self.url = url
        self.connection = None
        self.lock = threading.RLock()
        self.sqlite = url.startswith("sqlite:///")

    def open(self):
        with self.lock:
            self.close()
            try:
                self._open()
            except Exception:
                self.close()
                raise

    def _open(self):
        if not self.url:
            raise ValueError("database_not_configured")
        if self.sqlite:
            self.connection = sqlite3.connect(self.url[len("sqlite:///"):], check_same_thread=False)
        else:
            import psycopg
            self.connection = psycopg.connect(self.url, connect_timeout=5)
        with self.transaction():
            with closing(self.connection.cursor()) as cursor:
                cursor.execute("CREATE TABLE IF NOT EXISTS sentinel_incidents (id TEXT PRIMARY KEY, fingerprint TEXT UNIQUE NOT NULL, status TEXT NOT NULL, last_detected DOUBLE PRECISION NOT NULL, payload TEXT NOT NULL)")
                cursor.execute("CREATE INDEX IF NOT EXISTS sentinel_incidents_recent ON sentinel_incidents (last_detected)")
                cursor.execute("CREATE TABLE IF NOT EXISTS sentinel_audit (id TEXT PRIMARY KEY, incident_id TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL, event TEXT NOT NULL, payload TEXT NOT NULL)")
                cursor.execute("CREATE INDEX IF NOT EXISTS sentinel_audit_incident ON sentinel_audit (incident_id, created_at)")
                cursor.execute("CREATE TABLE IF NOT EXISTS sentinel_investigations (id TEXT PRIMARY KEY, incident_id TEXT NOT NULL, revision INTEGER NOT NULL, created_at DOUBLE PRECISION NOT NULL, status TEXT NOT NULL, supersedes TEXT, payload TEXT NOT NULL, UNIQUE(incident_id,revision))")
                cursor.execute("CREATE INDEX IF NOT EXISTS sentinel_investigations_incident ON sentinel_investigations (incident_id,revision)")
                cursor.execute("CREATE TABLE IF NOT EXISTS sentinel_conversations (id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL, incident_id TEXT, environment TEXT, cluster TEXT, model_id TEXT, created_at DOUBLE PRECISION NOT NULL, updated_at DOUBLE PRECISION NOT NULL)")
                cursor.execute("CREATE INDEX IF NOT EXISTS sentinel_conversations_owner ON sentinel_conversations (owner, updated_at)")
                cursor.execute("CREATE TABLE IF NOT EXISTS sentinel_conversation_messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL, payload TEXT NOT NULL)")
                cursor.execute("CREATE INDEX IF NOT EXISTS sentinel_conversation_messages_conversation ON sentinel_conversation_messages (conversation_id, created_at)")
                cursor.execute("CREATE TABLE IF NOT EXISTS sentinel_jira_links (incident_id TEXT PRIMARY KEY, issue_key TEXT NOT NULL, issue_url TEXT NOT NULL, status TEXT, assignee TEXT, last_sync DOUBLE PRECISION, created_at DOUBLE PRECISION NOT NULL, updated_at DOUBLE PRECISION NOT NULL, failure TEXT, payload TEXT NOT NULL)")
                cursor.execute("CREATE TABLE IF NOT EXISTS sentinel_jira_audit (id TEXT PRIMARY KEY, incident_id TEXT NOT NULL, created_at DOUBLE PRECISION NOT NULL, event TEXT NOT NULL, payload TEXT NOT NULL)")

    def sql(self, cursor, query, args=()):
        return cursor.execute(query.replace("?", "%s") if not self.sqlite else query, args)

    @contextmanager
    def transaction(self):
        if self.sqlite:
            with self.connection:
                yield
            return

        import psycopg
        # Validate an idle connection before handing it to a caller. Reconnect
        # only before work starts: replaying writes after a lost COMMIT could
        # duplicate audit events or investigation revisions.
        for attempt in range(2):
            try:
                if self.connection is None or self.connection.closed:
                    self.connection = psycopg.connect(self.url, connect_timeout=5)
                with self.connection.transaction():
                    self.connection.execute("SELECT 1")
                break
            except (psycopg.OperationalError, psycopg.InterfaceError):
                self.close()
                if attempt:
                    raise
        try:
            with self.connection.transaction():
                yield
        except (psycopg.OperationalError, psycopg.InterfaceError):
            self.close()
            raise

    def ping(self):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                cursor.execute("SELECT 1")
                return cursor.fetchone()[0] == 1

    def close(self):
        with self.lock:
            connection, self.connection = self.connection, None
            if connection is not None:
                connection.close()

    def list(self, limit=100, offset=0, status=None):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                query = "SELECT payload FROM sentinel_incidents"
                args = []
                if status:
                    query += " WHERE status=?"
                    args.append(status)
                query += " ORDER BY last_detected DESC LIMIT ? OFFSET ?"
                rows = self.sql(cursor, query, (*args, limit, offset)).fetchall()
        return [json.loads(row[0]) for row in rows]

    def get(self, incident_id):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                row = self.sql(cursor, "SELECT payload FROM sentinel_incidents WHERE id=?", (incident_id,)).fetchone()
                if not row:
                    return None
                result = json.loads(row[0])
                audit = self.sql(cursor, "SELECT created_at,event,payload FROM sentinel_audit WHERE incident_id=? ORDER BY created_at DESC LIMIT 100", (incident_id,)).fetchall()
                result["history"] = [{"at": a[0], "event": a[1], "data": json.loads(a[2])} for a in reversed(audit)]
                return result

    def reconcile(self, anomalies, diagnoses, now, recoverable, retirements=None, historical_reconciliation=True, lifecycle_epoch=0):
        """Atomic event deduplication and two-scan, positively observed recovery."""
        active = {a.fingerprint: a for a in anomalies}
        retirements = retirements or {}
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                rows = self.sql(cursor, "SELECT fingerprint,payload FROM sentinel_incidents").fetchall()
                existing = {key: json.loads(payload) for key, payload in rows}
                for key, anomaly in active.items():
                    old = existing.get(key)
                    event = "detected" if old is None else "reopened" if old["status"] in {"resolved", "retired"} else "observed"
                    incident = old or {"id": str(uuid.uuid4()), "fingerprint": key, "first_detected": now, "occurrences": 0}
                    incident.update({"status": "open", "last_detected": now, "last_observed": now, "resolved_at": None, "clean_scans": 0, "occurrences": incident["occurrences"] + 1, "anomaly": anomaly.to_dict()})
                    if event == "reopened":
                        # The prior retirement remains in the append-only audit.
                        incident.pop("retirement", None)
                        incident.pop("retired_at", None)
                        incident.pop("classification", None)
                        incident.pop("diagnosis_status", None)
                    if key in diagnoses:
                        incident["diagnosis"] = diagnoses[key]
                        incident["last_investigated"] = now
                        if "rca" in diagnoses[key]:
                            incident["investigation_revision"] = self.save_investigation(cursor, incident["id"], diagnoses[key], anomaly.evidence, now)
                    self.save(cursor, incident)
                    self.audit(cursor, incident["id"], now, event, {"anomaly": anomaly.to_dict(), "diagnosis": diagnoses.get(key)})
                for key, incident in existing.items():
                    if key in active or incident["status"] in {"resolved", "retired"}:
                        continue
                    if not historical_reconciliation and float(incident.get("first_detected") or 0) < float(lifecycle_epoch or 0):
                        continue
                    retirement = retirements.get(key)
                    old_anomaly = incident["anomaly"]
                    resource = old_anomaly["resource"]
                    eligible = old_anomaly["category"] == "telemetry_gap" and resource.get("metric_category") in NETWORK_CATEGORIES and CALICO_ENDPOINT.fullmatch(resource.get("device", ""))
                    if eligible and retirement and retirement.get("device") == resource.get("device") and retirement.get("classification") == "retired_resource" and retirement.get("interface_absent") is True and retirement.get("ephemeral_interface") is True and retirement.get("inventory", {}).get("complete") is True and retirement.get("inventory", {}).get("exporter_healthy") is True:
                        incident.update(status="retired", classification="retired_resource", retired_at=now, retirement=retirement, last_observed=now, clean_scans=0, diagnosis_status="superseded_by_retirement")
                        self.audit(cursor, incident["id"], now, "retired_resource", retirement)
                        self.save(cursor, incident)
                        continue
                    workload_retirement = (
                        retirement
                        and old_anomaly["category"] in {"telemetry_gap", "pod_error", "pod_pending", "pod_unschedulable", "pod_not_ready", "container_creating", "pod_restarts", "oom_killed", "workload_unavailable"}
                        and retirement.get("classification") in {"retired_workload", "retired_identity"}
                        and retirement.get("inventory", {}).get("complete") is True
                        and (retirement.get("resource_absent") is True or retirement.get("identity_replaced") is True)
                    )
                    if workload_retirement:
                        incident["absent_scans"] = incident.get("absent_scans", 0) + 1
                        incident["last_observed"] = now
                        if incident["absent_scans"] >= 2:
                            incident.update(status="retired", classification=retirement["classification"], retired_at=now, retirement=retirement, clean_scans=0, diagnosis_status="superseded_by_retirement")
                            self.audit(cursor, incident["id"], now, "retired_resource", retirement)
                        self.save(cursor, incident)
                        continue
                    incident["absent_scans"] = 0
                    if key not in recoverable:
                        incident["clean_scans"] = 0
                        self.save(cursor, incident)
                        continue
                    incident["last_observed"] = now
                    incident["clean_scans"] = incident.get("clean_scans", 0) + 1
                    if incident["clean_scans"] >= 2:
                        incident.update(status="resolved", resolved_at=now)
                        self.audit(cursor, incident["id"], now, "resolved", {"reason": "two_clean_observations"})
                    self.save(cursor, incident)

    def save(self, cursor, incident):
        self.sql(cursor, "INSERT INTO sentinel_incidents (id,fingerprint,status,last_detected,payload) VALUES (?,?,?,?,?) ON CONFLICT (fingerprint) DO UPDATE SET status=excluded.status,last_detected=excluded.last_detected,payload=excluded.payload", (incident["id"], incident["fingerprint"], incident["status"], incident["last_detected"], json.dumps(incident, allow_nan=False)))

    def audit(self, cursor, incident_id, now, event, payload):
        self.sql(cursor, "INSERT INTO sentinel_audit (id,incident_id,created_at,event,payload) VALUES (?,?,?,?,?)", (str(uuid.uuid4()), incident_id, now, event, json.dumps(payload, allow_nan=False)))

    def save_investigation(self, cursor, incident_id, diagnosis, evidence, now):
        old = self.sql(cursor, "SELECT id,revision FROM sentinel_investigations WHERE incident_id=? ORDER BY revision DESC LIMIT 1", (incident_id,)).fetchone()
        revision = old[1]+1 if old else 1
        if old:
            self.sql(cursor, "UPDATE sentinel_investigations SET status=? WHERE id=?", ("superseded", old[0]))
        payload = {"rca": diagnosis["rca"], "diagnosis": diagnosis, "evidence": evidence, "model_source": diagnosis.get("source"), "observed_at": now}
        self.sql(cursor, "INSERT INTO sentinel_investigations (id,incident_id,revision,created_at,status,supersedes,payload) VALUES (?,?,?,?,?,?,?)", (str(uuid.uuid4()), incident_id, revision, now, diagnosis["rca"]["diagnosis_status"], old[0] if old else None, json.dumps(payload, allow_nan=False)))
        return revision

    def apply_correlations(self, assignments, now):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                rows = self.sql(cursor, "SELECT id,payload FROM sentinel_incidents").fetchall()
                for incident_id, payload in rows:
                    incident = json.loads(payload)
                    previous = incident.get("correlation")
                    current = assignments.get(incident_id)
                    if current:
                        incident["correlation"] = current
                        rca = ((incident.get("diagnosis") or {}).get("rca"))
                        if isinstance(rca, dict):
                            rca["correlated_incident_ids"] = current["related_ids"]
                            rca["primary_incident_id"] = current["primary_id"]
                    elif previous:
                        incident.pop("correlation", None)
                    else:
                        continue
                    if previous != incident.get("correlation"):
                        self.audit(cursor, incident_id, now, "correlated", incident.get("correlation") or {"cleared": True})
                    self.save(cursor, incident)

    def investigation(self, incident_id):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                incident = self.sql(cursor, "SELECT payload FROM sentinel_incidents WHERE id=?", (incident_id,)).fetchone()
                if not incident:
                    return None
                rows = self.sql(cursor, "SELECT id,revision,created_at,status,supersedes,payload FROM sentinel_investigations WHERE incident_id=? ORDER BY revision DESC LIMIT 50", (incident_id,)).fetchall()
                if not rows:
                    return {"incident_id": incident_id, "status": "not_investigated", "legacy_diagnosis": json.loads(incident[0]).get("diagnosis"), "revisions": []}
                latest = rows[0]
                return {"incident_id": incident_id, "id": latest[0], "revision": latest[1], "created_at": latest[2], "status": latest[3], "supersedes": latest[4], **json.loads(latest[5]), "revisions": [{"id": r[0], "revision": r[1], "created_at": r[2], "status": r[3], "supersedes": r[4]} for r in rows]}

    def reinvestigate(self, incident_id, diagnosis, evidence, now):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                row = self.sql(cursor, "SELECT payload FROM sentinel_incidents WHERE id=?", (incident_id,)).fetchone()
                if not row:
                    return None
                incident = json.loads(row[0])
                revision = self.save_investigation(cursor, incident_id, diagnosis, evidence, now)
                incident.update(diagnosis=diagnosis, investigation_revision=revision, last_investigated=now)
                self.save(cursor, incident)
                self.audit(cursor, incident_id, now, "investigated", {"revision": revision, "diagnosis": diagnosis})
        return self.investigation(incident_id)

    def create_conversation(self, owner, title, incident_id, environment, cluster, model_id, now):
        conversation_id = str(uuid.uuid4())
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                self.sql(cursor, "INSERT INTO sentinel_conversations (id,owner,title,status,incident_id,environment,cluster,model_id,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)", (conversation_id, owner, title, "open", incident_id, environment, cluster, model_id, now, now))
        return self.conversation(conversation_id, owner, admin=False)

    def list_conversations(self, owner, admin=False, include_archived=False):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                query = "SELECT id,owner,title,status,incident_id,environment,cluster,model_id,created_at,updated_at FROM sentinel_conversations"
                args = []
                clauses = []
                if not admin:
                    clauses.append("owner=?")
                    args.append(owner)
                if not include_archived:
                    clauses.append("status=?")
                    args.append("open")
                if clauses:
                    query += " WHERE " + " AND ".join(clauses)
                query += " ORDER BY updated_at DESC LIMIT 100"
                rows = self.sql(cursor, query, tuple(args)).fetchall()
        return [{"id": row[0], "owner": row[1], "title": row[2], "status": row[3], "incident_id": row[4], "environment": row[5], "cluster": row[6], "model_id": row[7], "created_at": row[8], "updated_at": row[9]} for row in rows]

    def conversation(self, conversation_id, owner, admin=False):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                row = self.sql(cursor, "SELECT id,owner,title,status,incident_id,environment,cluster,model_id,created_at,updated_at FROM sentinel_conversations WHERE id=?", (conversation_id,)).fetchone()
                if not row or (not admin and row[1] != owner):
                    return None
                messages = self.sql(cursor, "SELECT id,role,created_at,payload FROM sentinel_conversation_messages WHERE conversation_id=? ORDER BY created_at ASC LIMIT 200", (conversation_id,)).fetchall()
        return {"id": row[0], "owner": row[1], "title": row[2], "status": row[3], "incident_id": row[4], "environment": row[5], "cluster": row[6], "model_id": row[7], "created_at": row[8], "updated_at": row[9], "messages": [{"id": item[0], "role": item[1], "created_at": item[2], **json.loads(item[3])} for item in messages]}

    def add_conversation_message(self, conversation_id, owner, role, payload, now, admin=False, title=None, model_id=None):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                row = self.sql(cursor, "SELECT owner,status FROM sentinel_conversations WHERE id=?", (conversation_id,)).fetchone()
                if not row or (not admin and row[0] != owner) or row[1] != "open":
                    return None
                self.sql(cursor, "INSERT INTO sentinel_conversation_messages (id,conversation_id,role,created_at,payload) VALUES (?,?,?,?,?)", (str(uuid.uuid4()), conversation_id, role, now, json.dumps(payload, allow_nan=False)))
                if title or model_id:
                    self.sql(cursor, "UPDATE sentinel_conversations SET updated_at=?, title=COALESCE(?, title), model_id=COALESCE(?, model_id) WHERE id=?", (now, title, model_id, conversation_id))
                else:
                    self.sql(cursor, "UPDATE sentinel_conversations SET updated_at=? WHERE id=?", (now, conversation_id))
        return self.conversation(conversation_id, owner, admin=admin)

    def set_conversation_status(self, conversation_id, owner, status, now, admin=False):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                row = self.sql(cursor, "SELECT owner FROM sentinel_conversations WHERE id=?", (conversation_id,)).fetchone()
                if not row or (not admin and row[0] != owner):
                    return None
                self.sql(cursor, "UPDATE sentinel_conversations SET status=?, updated_at=? WHERE id=?", (status, now, conversation_id))
        return self.conversation(conversation_id, owner, admin=admin)

    def jira_link(self, incident_id):
        if not incident_id:
            return None
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                row = self.sql(cursor, "SELECT incident_id,issue_key,issue_url,status,assignee,last_sync,created_at,updated_at,failure,payload FROM sentinel_jira_links WHERE incident_id=?", (incident_id,)).fetchone()
        if not row:
            return None
        return {"incident_id": row[0], "issue_key": row[1], "issue_url": row[2], "status": row[3], "assignee": row[4], "last_sync": row[5], "created_at": row[6], "updated_at": row[7], "failure": row[8], **json.loads(row[9])}

    def save_jira_link(self, incident_id, link, now, event):
        with self.lock, self.transaction():
            with closing(self.connection.cursor()) as cursor:
                existing = self.sql(cursor, "SELECT incident_id FROM sentinel_jira_links WHERE incident_id=?", (incident_id,)).fetchone()
                payload = json.dumps({key: link.get(key) for key in ("summary",) if key in link}, allow_nan=False)
                if existing:
                    self.sql(cursor, "UPDATE sentinel_jira_links SET issue_key=?, issue_url=?, status=?, assignee=?, last_sync=?, updated_at=?, failure=?, payload=? WHERE incident_id=?", (link["issue_key"], link["issue_url"], link.get("status"), link.get("assignee"), link.get("last_sync") or now, now, link.get("failure"), payload, incident_id))
                else:
                    self.sql(cursor, "INSERT INTO sentinel_jira_links (incident_id,issue_key,issue_url,status,assignee,last_sync,created_at,updated_at,failure,payload) VALUES (?,?,?,?,?,?,?,?,?,?)", (incident_id, link["issue_key"], link["issue_url"], link.get("status"), link.get("assignee"), link.get("last_sync") or now, now, now, link.get("failure"), payload))
                self.sql(cursor, "INSERT INTO sentinel_jira_audit (id,incident_id,created_at,event,payload) VALUES (?,?,?,?,?)", (str(uuid.uuid4()), incident_id, now, event, json.dumps(link, allow_nan=False)))
        return self.jira_link(incident_id)
