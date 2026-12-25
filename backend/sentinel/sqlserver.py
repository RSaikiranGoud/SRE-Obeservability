"""Read-only SQL Server diagnostics. Client SQL is never accepted."""
from __future__ import annotations

from urllib.parse import unquote, urlsplit

from .intelligence import evaluate_sqlserver
from .models import Anomaly
from .redaction import Redactor

QUERY_TIMEOUT_SECONDS = 15
MAX_ROWS = 50
WRITE_TOKENS = ("insert ", "update ", "delete ", "drop ", "alter ", "exec ", "execute ", "merge ", "truncate ", "create ", "grant ", "revoke ")

# Server-owned diagnostic queries. SQL text, login names and hostnames are not selected.
QUERIES = {
    "availability": "SELECT 1 AS up",
    "blocking": (
        "SELECT TOP 50 session_id, blocking_session_id, wait_type, wait_time, status "
        "FROM sys.dm_exec_requests WHERE blocking_session_id <> 0"
    ),
    "deadlocks": (
        "SELECT TOP 1 cntr_value AS deadlocks FROM sys.dm_os_performance_counters "
        "WHERE counter_name = 'Number of Deadlocks/sec' AND instance_name = '_Total'"
    ),
    "waits": (
        "SELECT TOP 20 wait_type, wait_time_ms FROM sys.dm_os_wait_stats "
        "WHERE wait_type NOT LIKE 'SLEEP%' AND wait_type NOT LIKE 'XE%' ORDER BY wait_time_ms DESC"
    ),
    "long_queries": (
        "SELECT TOP 50 session_id, status, command, total_elapsed_time, cpu_time "
        "FROM sys.dm_exec_requests WHERE total_elapsed_time >= 30000"
    ),
    "cpu": (
        "SELECT TOP 1 100 - record.value('(./Record/SchedulerMonitorEvent/SystemHealth/SystemIdle)[1]', 'int') AS cpu_percent "
        "FROM (SELECT TOP 1 CONVERT(xml, record) AS record FROM sys.dm_os_ring_buffers "
        "WHERE ring_buffer_type = N'RING_BUFFER_SCHEDULER_MONITOR' AND record LIKE '%<SystemHealth>%' "
        "ORDER BY timestamp DESC) AS x"
    ),
    "pressure": (
        "SELECT TOP 1 i.committed_kb, i.committed_target_kb, m.total_physical_memory_kb AS physical_memory_kb "
        "FROM sys.dm_os_sys_info i CROSS JOIN sys.dm_os_sys_memory m"
    ),
    "capacity": (
        "SELECT TOP 50 DB_NAME(mf.database_id) AS database_name, mf.type_desc, "
        "mf.size * 8 / 1024 AS size_mb, vs.available_bytes / 1048576 AS available_mb, "
        "vs.total_bytes / 1048576 AS total_mb "
        "FROM sys.master_files mf CROSS APPLY sys.dm_os_volume_stats(mf.database_id, mf.file_id) vs"
    ),
    "log_usage": (
        "SELECT TOP 50 database_id, CASE WHEN total_log_size_mb = 0 THEN 0 ELSE 100.0 * active_log_size_mb / total_log_size_mb END AS used_log_space_in_percent FROM sys.dm_db_log_stats(NULL)"
    ),
}

# Optional on instances without Always On. Replica host names are not selected.
OPTIONAL_QUERIES = {
    "ag_replicas": (
        "SELECT TOP 20 role_desc, operational_state_desc, connected_state_desc, synchronization_health_desc "
        "FROM sys.dm_hadr_availability_replica_states"
    ),
}


def wait_category(wait_type):
    name = str(wait_type or "").upper()
    if name.startswith("LCK"):
        return "lock"
    if name.startswith("PAGEIOLATCH") or name in {"WRITELOG", "IO_COMPLETION", "ASYNC_IO_COMPLETION"}:
        return "io"
    if name.startswith("RESOURCE_SEMAPHORE") or name.startswith("CMEMTHREAD"):
        return "memory"
    if name.startswith("CX") or name.startswith("SOS_SCHEDULER"):
        return "cpu"
    if name.startswith("HADR") or name.startswith("PWAIT_HADR"):
        return "availability_group"
    return "other"


class SqlServerError(Exception):
    pass


def configured(settings):
    return bool(settings.sqlserver_dsn or settings.sqlserver_host)


def connection_kwargs(settings):
    if settings.sqlserver_host:
        return {
            "server": settings.sqlserver_host,
            "port": str(settings.sqlserver_port),
            "user": settings.sqlserver_username,
            "password": settings.sqlserver_password,
            "database": settings.sqlserver_database or "master",
        }
    dsn = settings.sqlserver_dsn or ""
    if "://" in dsn:
        parsed = urlsplit(dsn)
        if parsed.scheme not in {"mssql", "sqlserver"} or not parsed.hostname:
            raise SqlServerError("invalid_dsn")
        return {
            "server": parsed.hostname,
            "port": str(parsed.port or 1433),
            "user": unquote(parsed.username or ""),
            "password": unquote(parsed.password or ""),
            "database": (parsed.path or "/master").lstrip("/") or "master",
        }
    parts = {}
    for item in dsn.split(";"):
        if "=" not in item:
            continue
        key, value = item.split("=", 1)
        parts[key.strip().lower()] = value.strip()
    server = parts.get("server") or parts.get("data source") or parts.get("addr")
    if not server:
        raise SqlServerError("invalid_dsn")
    host, _, port = server.partition(",")
    return {
        "server": host,
        "port": port or parts.get("port") or "1433",
        "user": parts.get("user id") or parts.get("uid") or parts.get("user") or "",
        "password": parts.get("password") or parts.get("pwd") or "",
        "database": parts.get("database") or parts.get("initial catalog") or "master",
    }


def assert_read_only(sql):
    lowered = " ".join(sql.lower().split())
    if any(token in lowered for token in WRITE_TOKENS):
        raise SqlServerError("query_not_read_only")
    owned = {" ".join(query.lower().split()) for query in list(QUERIES.values()) + list(OPTIONAL_QUERIES.values())}
    if lowered not in owned:
        raise SqlServerError("query_not_server_owned")


def _rows(executor, name):
    sql = QUERIES[name]
    assert_read_only(sql)
    return list(executor(sql, QUERY_TIMEOUT_SECONDS, MAX_ROWS) or [])


def snapshot_from_rows(results):
    blocking = results.get("blocking") or []
    blocked_ids = {row.get("session_id") for row in blocking}
    heads = {row.get("blocking_session_id") for row in blocking if row.get("blocking_session_id")}
    root_blockers = sorted(head for head in heads if head not in blocked_ids)
    waits = {row.get("wait_type"): row.get("wait_time_ms", 0) for row in results.get("waits") or [] if row.get("wait_type")}
    wait_categories = {}
    io_wait_ms = 0
    for wait_type, wait_ms in waits.items():
        category = wait_category(wait_type)
        wait_categories[category] = wait_categories.get(category, 0) + float(wait_ms or 0)
        if category == "io":
            io_wait_ms += float(wait_ms or 0)
    replicas = results.get("ag_replicas") or []
    unhealthy_replicas = [
        row for row in replicas
        if str(row.get("synchronization_health_desc") or "").upper() not in {"", "HEALTHY"}
        or str(row.get("connected_state_desc") or "").upper() not in {"", "CONNECTED"}
        or str(row.get("operational_state_desc") or "").upper() not in {"", "ONLINE"}
    ]
    pressure = (results.get("pressure") or [{}])[0]
    cpu_row = (results.get("cpu") or [{}])[0]
    committed = float(pressure.get("committed_kb") or 0)
    physical = float(pressure.get("physical_memory_kb") or 0) or 1
    files = results.get("capacity") or []
    used_percent = 0
    for row in files:
        total = float(row.get("total_mb") or 0)
        available = float(row.get("available_mb") or 0)
        if total:
            used_percent = max(used_percent, 100 * (1 - available / total))
    logs = results.get("log_usage") or []
    log_used = max((float(row.get("used_log_space_in_percent") or 0) for row in logs), default=0)
    deadlocks = int(((results.get("deadlocks") or [{}])[0]).get("deadlocks") or 0)
    return {
        "available": bool(results.get("availability")),
        "blocking_chains": [{"head": row.get("blocking_session_id"), "waiters": 1, "session_id": row.get("session_id"), "wait_type": row.get("wait_type")} for row in blocking],
        "root_blockers": root_blockers,
        "deadlocks": deadlocks,
        "wait_stats": waits,
        "wait_categories": wait_categories,
        "io_wait_ms": io_wait_ms,
        "cpu_percent": float(cpu_row.get("cpu_percent") or 0),
        "memory_percent": round(100 * committed / physical, 1),
        "long_running_queries": len(results.get("long_queries") or []),
        "data_used_percent": round(used_percent, 1),
        "log_used_percent": round(log_used, 1),
        "ag_replicas": len(replicas),
        "ag_unhealthy_replicas": len(unhealthy_replicas),
        "connection_error": None,
    }


def collect_sqlserver(settings, executor=None, now=0):
    if not configured(settings) and executor is None:
        return {"configured": False, "health": "unconfigured", "findings": [], "error": "endpoint_not_configured"}
    if executor is None:
        executor = default_executor(settings)
    redactor = Redactor(settings)
    try:
        results = {name: _rows(executor, name) for name in QUERIES}
        for name, sql in OPTIONAL_QUERIES.items():
            try:
                assert_read_only(sql)
                results[name] = list(executor(sql, QUERY_TIMEOUT_SECONDS, MAX_ROWS) or [])
            except Exception:
                results[name] = []
        snapshot = snapshot_from_rows(results)
        findings = evaluate_sqlserver(snapshot)
        if not snapshot["available"]:
            findings.append({
                "source": "sqlserver",
                "category": "sqlserver_unavailable",
                "severity": "critical",
                "summary": "SQL Server availability check failed.",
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
        if any(token in message.lower() for token in ("password", "pwd", "dsn", "uid=")):
            message = "connection_failed"
        return {
            "configured": True,
            "health": "unavailable",
            "findings": [{
                "source": "sqlserver",
                "category": "sqlserver_unavailable",
                "severity": "critical",
                "summary": "SQL Server connection failed.",
                "evidence": {"error": "connection_failed"},
                "read_only": True,
                "executed_actions": [],
            }],
            "error": "connection_failed",
            "detail": message,
            "credentials": "server_side_only",
        }


def _as_dicts(cursor, max_rows):
    rows = cursor.fetchmany(max_rows) or []
    if not rows:
        return []
    if isinstance(rows[0], dict):
        return list(rows)
    columns = [item[0] for item in (cursor.description or [])]
    return [dict(zip(columns, row)) for row in rows]


def default_executor(settings):
    def execute(sql, timeout, max_rows):
        assert_read_only(sql)
        kwargs = connection_kwargs(settings)
        try:
            import pymssql
        except ImportError:
            pymssql = None
        if pymssql is not None:
            connection = pymssql.connect(login_timeout=timeout, timeout=timeout, **kwargs)
            try:
                cursor = connection.cursor(as_dict=True)
                cursor.execute(sql)
                return _as_dicts(cursor, max_rows)
            finally:
                connection.close()
        try:
            import pytds
        except ImportError as exc:
            raise SqlServerError("driver_unavailable") from exc
        connection = pytds.connect(
            dsn=kwargs["server"],
            port=int(kwargs["port"] or 1433),
            user=kwargs["user"],
            password=kwargs["password"],
            database=kwargs["database"],
            timeout=timeout,
            login_timeout=timeout,
            as_dict=True,
            autocommit=True,
            readonly=True,
        )
        try:
            cursor = connection.cursor()
            cursor.execute(sql)
            return _as_dicts(cursor, max_rows)
        finally:
            connection.close()
    return execute


def findings_to_anomalies(payload, settings):
    anomalies = []
    for finding in payload.get("findings") or []:
        anomalies.append(Anomaly(
            finding["category"],
            finding["severity"],
            {"cluster": settings.cluster, "environment": settings.environment, "instance": "sqlserver", "metric_category": finding["category"]},
            finding["summary"],
            finding.get("evidence") or {},
            0.85,
        ))
    return anomalies
