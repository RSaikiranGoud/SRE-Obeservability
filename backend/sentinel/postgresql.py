"""Read-only PostgreSQL diagnostics. Client SQL is never accepted."""
from __future__ import annotations

from urllib.parse import urlsplit

from .intelligence import evaluate_postgresql
from .models import Anomaly
from .redaction import Redactor

QUERY_TIMEOUT_SECONDS = 15
MAX_ROWS = 50
WRITE_TOKENS = (" insert ", " update ", " delete ", " drop ", " alter ", " copy ", " grant ", " revoke ", " truncate ", " create ", " vacuum ", " reindex ", " cluster ", " comment ")

# Server-owned diagnostic queries. Query text, user names, client addresses and slot names are not selected.
QUERIES = {
    "availability": "SELECT 1 AS up",
    "connections": (
        "SELECT (SELECT count(*) FROM pg_stat_activity) AS connections, "
        "(SELECT setting::int FROM pg_settings WHERE name = 'max_connections') AS max_connections, "
        "(SELECT count(*) FROM pg_stat_activity WHERE state = 'active') AS active_sessions"
    ),
    "blocking": (
        "SELECT pid, unnest(pg_blocking_pids(pid)) AS blocking_pid "
        "FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0 LIMIT 50"
    ),
    "long_transactions": (
        "SELECT pid, EXTRACT(EPOCH FROM (now() - xact_start))::int AS xact_age_seconds "
        "FROM pg_stat_activity WHERE xact_start IS NOT NULL AND state <> 'idle' "
        "AND now() - xact_start > interval '30 seconds' LIMIT 50"
    ),
    "deadlocks": "SELECT COALESCE(sum(deadlocks), 0) AS deadlocks FROM pg_stat_database",
    "recovery": (
        "SELECT pg_is_in_recovery() AS in_recovery, "
        "CASE WHEN pg_is_in_recovery() THEN COALESCE(EXTRACT(EPOCH FROM (now() - pg_last_xact_replay_timestamp())), 0) ELSE 0 END AS replay_delay_seconds"
    ),
    "replication": (
        "SELECT state, sync_state, COALESCE(EXTRACT(EPOCH FROM replay_lag), 0) AS replay_lag_seconds "
        "FROM pg_stat_replication LIMIT 20"
    ),
    "growth": "SELECT pg_database_size(current_database()) AS database_bytes",
    "xid_age": "SELECT max(age(datfrozenxid)) AS max_xid_age FROM pg_database",
    "autovacuum": (
        "SELECT (SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'autovacuum worker') AS autovacuum_workers, "
        "(SELECT count(*) FROM pg_stat_user_tables WHERE n_dead_tup > 10000 AND (last_autovacuum IS NULL OR last_autovacuum < now() - interval '1 day')) AS stale_tables, "
        "(SELECT COALESCE(max(n_dead_tup), 0) FROM pg_stat_user_tables) AS max_dead_tuples"
    ),
}

OPTIONAL_QUERIES = {
    "wal": "SELECT wal_records, wal_bytes FROM pg_stat_wal",
    "checkpoints": "SELECT num_timed AS checkpoints_timed, num_requested AS checkpoints_req FROM pg_stat_checkpointer",
    "checkpoints_legacy": "SELECT checkpoints_timed, checkpoints_req FROM pg_stat_bgwriter",
    "slots": "SELECT count(*) AS slots, count(*) FILTER (WHERE NOT active) AS inactive_slots FROM pg_replication_slots",
}


class PostgresqlError(Exception):
    pass


def configured(settings):
    return bool(settings.postgresql_monitor_dsn)


def assert_read_only(sql):
    normalised = " ".join(sql.lower().split())
    padded = " " + normalised + " "
    if any(token in padded for token in WRITE_TOKENS):
        raise PostgresqlError("query_not_read_only")
    owned = {" ".join(query.lower().split()) for query in list(QUERIES.values()) + list(OPTIONAL_QUERIES.values())}
    if normalised not in owned:
        raise PostgresqlError("query_not_server_owned")


def assert_monitor_dsn(settings):
    dsn = settings.postgresql_monitor_dsn or ""
    if not dsn:
        raise PostgresqlError("endpoint_not_configured")
    if settings.database_url and dsn == settings.database_url:
        raise PostgresqlError("monitor_dsn_must_not_be_incident_store")
    parsed = urlsplit(dsn)
    if parsed.scheme and parsed.scheme not in {"postgres", "postgresql"}:
        raise PostgresqlError("unsupported_dsn")


def _rows(executor, name):
    sql = QUERIES[name]
    assert_read_only(sql)
    return list(executor(sql, QUERY_TIMEOUT_SECONDS, MAX_ROWS) or [])


def snapshot_from_rows(results):
    connections = (results.get("connections") or [{}])[0]
    recovery = (results.get("recovery") or [{}])[0]
    replicas = results.get("replication") or []
    blocking = results.get("blocking") or []
    blocked_ids = {row.get("pid") for row in blocking}
    heads = {row.get("blocking_pid") for row in blocking if row.get("blocking_pid")}
    root_blockers = sorted(head for head in heads if head not in blocked_ids)
    used = int(connections.get("connections") or 0)
    maximum = int(connections.get("max_connections") or 0) or 1
    replay_lag = max((float(row.get("replay_lag_seconds") or 0) for row in replicas), default=0)
    checkpoints = (results.get("checkpoints") or results.get("checkpoints_legacy") or [{}])[0]
    timed = float(checkpoints.get("checkpoints_timed") or 0)
    requested = float(checkpoints.get("checkpoints_req") or 0)
    wal = (results.get("wal") or [{}])[0]
    slots = (results.get("slots") or [{}])[0]
    autovacuum = (results.get("autovacuum") or [{}])[0]
    return {
        "available": bool(results.get("availability")),
        "connections": used,
        "max_connections": maximum,
        "active_sessions": int(connections.get("active_sessions") or 0),
        "connection_saturation": round(100 * used / maximum, 1),
        "blocking_chains": [{"pid": row.get("pid"), "blocking_pid": row.get("blocking_pid")} for row in blocking],
        "root_blockers": root_blockers,
        "long_running_transactions": len(results.get("long_transactions") or []),
        "deadlocks": int(((results.get("deadlocks") or [{}])[0]).get("deadlocks") or 0),
        "in_recovery": bool(recovery.get("in_recovery")),
        "replay_delay_seconds": float(recovery.get("replay_delay_seconds") or 0),
        "replica_count": len(replicas),
        "replay_lag_seconds": replay_lag,
        "database_bytes": int(((results.get("growth") or [{}])[0]).get("database_bytes") or 0),
        "max_xid_age": int(((results.get("xid_age") or [{}])[0]).get("max_xid_age") or 0),
        "autovacuum_workers": int(autovacuum.get("autovacuum_workers") or 0),
        "stale_tables": int(autovacuum.get("stale_tables") or 0),
        "max_dead_tuples": int(autovacuum.get("max_dead_tuples") or 0),
        "wal_bytes": int(wal.get("wal_bytes") or 0),
        "checkpoints_requested_ratio": round(requested / (timed + requested), 3) if (timed + requested) else 0,
        "replication_slots": int(slots.get("slots") or 0),
        "inactive_slots": int(slots.get("inactive_slots") or 0),
        "connection_error": None,
    }


def collect_postgresql(settings, executor=None, now=0):
    if not configured(settings) and executor is None:
        return {"configured": False, "health": "unconfigured", "findings": [], "error": "endpoint_not_configured"}
    redactor = Redactor(settings)
    try:
        if executor is None:
            assert_monitor_dsn(settings)
            executor = default_executor(settings)
        results = {name: _rows(executor, name) for name in QUERIES}
        for name, sql in OPTIONAL_QUERIES.items():
            try:
                assert_read_only(sql)
                results[name] = list(executor(sql, QUERY_TIMEOUT_SECONDS, MAX_ROWS) or [])
            except Exception:
                results[name] = []
        snapshot = snapshot_from_rows(results)
        findings = evaluate_postgresql(snapshot)
        if not snapshot["available"]:
            findings.append({
                "source": "postgresql",
                "category": "postgresql_unavailable",
                "severity": "critical",
                "summary": "PostgreSQL availability check failed.",
                "evidence": {"available": False},
                "read_only": True,
                "executed_actions": [],
            })
        return {
            "configured": True,
            "health": "ok",
            "snapshot": snapshot,
            "findings": findings,
            "error": None,
            "observed_at": now,
            "credentials": "server_side_only",
            "read_only": True,
        }
    except Exception as exc:
        message = redactor.text(str(exc), 200)
        if any(token in message.lower() for token in ("password", "pwd", "dsn", "postgresql://", "postgres://")):
            message = "connection_failed"
        return {
            "configured": True,
            "health": "unavailable",
            "findings": [{
                "source": "postgresql",
                "category": "postgresql_unavailable",
                "severity": "critical",
                "summary": "PostgreSQL connection failed.",
                "evidence": {"error": "connection_failed"},
                "read_only": True,
                "executed_actions": [],
            }],
            "error": "connection_failed",
            "detail": message,
            "credentials": "server_side_only",
        }


def default_executor(settings):
    def execute(sql, timeout, max_rows):
        assert_read_only(sql)
        assert_monitor_dsn(settings)
        import psycopg
        from psycopg.rows import dict_row
        connection = psycopg.connect(settings.postgresql_monitor_dsn, connect_timeout=timeout, row_factory=dict_row)
        try:
            connection.execute("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY")
            connection.execute(f"SET statement_timeout = {int(timeout) * 1000}")
            with connection.cursor() as cursor:
                cursor.execute(sql)
                return list(cursor.fetchmany(max_rows) or [])
        finally:
            connection.close()
    return execute


def findings_to_anomalies(payload, settings):
    anomalies = []
    for finding in payload.get("findings") or []:
        anomalies.append(Anomaly(
            finding["category"],
            finding["severity"],
            {"cluster": settings.cluster, "environment": settings.environment, "instance": "postgresql", "metric_category": finding["category"]},
            finding["summary"],
            finding.get("evidence") or {},
            0.85,
        ))
    return anomalies
