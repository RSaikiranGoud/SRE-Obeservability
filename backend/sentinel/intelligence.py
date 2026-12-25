"""Read-only intelligence adapters for SQL Server, Kafka and Elasticsearch.

Fixture evaluators remain available for tests. Live collection uses the
read-only SQL Server, Kafka and Elasticsearch adapters.
"""
from __future__ import annotations


def _finding(source, category, severity, summary, evidence):
    return {
        "source": source,
        "category": category,
        "severity": severity,
        "summary": summary,
        "evidence": evidence,
        "read_only": True,
        "executed_actions": [],
    }


def evaluate_sqlserver(snapshot):
    findings = []
    if snapshot.get("blocking_chains"):
        findings.append(_finding("sqlserver", "sqlserver_blocking", "critical", "Blocking chains are present.", {"chains": len(snapshot["blocking_chains"]), "root_blockers": snapshot.get("root_blockers") or []}))
    if snapshot.get("deadlocks", 0) > 0:
        findings.append(_finding("sqlserver", "sqlserver_deadlocks", "warning", "Deadlocks were recorded.", {"deadlocks": snapshot["deadlocks"]}))
    waits = snapshot.get("wait_stats") or {}
    if waits.get("PAGEIOLATCH_SH", 0) > 1000 or waits.get("WRITELOG", 0) > 1000 or snapshot.get("io_wait_ms", 0) > 1000:
        findings.append(_finding("sqlserver", "sqlserver_waits", "warning", "Wait statistics show I/O or log pressure.", {"waits": waits, "wait_categories": snapshot.get("wait_categories") or {}, "io_wait_ms": snapshot.get("io_wait_ms")}))
    if snapshot.get("cpu_percent", 0) >= 90 or snapshot.get("memory_percent", 0) >= 90 or snapshot.get("io_wait_ms", 0) > 5000:
        findings.append(_finding("sqlserver", "sqlserver_pressure", "critical", "CPU, memory or I/O pressure is high.", {"cpu_percent": snapshot.get("cpu_percent"), "memory_percent": snapshot.get("memory_percent"), "io_wait_ms": snapshot.get("io_wait_ms")}))
    if snapshot.get("ag_unhealthy_replicas", 0) > 0:
        findings.append(_finding("sqlserver", "sqlserver_ag_health", "critical", "An Availability Group replica is not healthy.", {"ag_replicas": snapshot.get("ag_replicas"), "ag_unhealthy_replicas": snapshot.get("ag_unhealthy_replicas")}))
    if snapshot.get("long_running_queries", 0) > 0:
        findings.append(_finding("sqlserver", "sqlserver_long_queries", "warning", "Long-running queries are active.", {"count": snapshot["long_running_queries"]}))
    if snapshot.get("data_used_percent", 0) >= 85 or snapshot.get("log_used_percent", 0) >= 85:
        findings.append(_finding("sqlserver", "sqlserver_capacity", "warning", "Database or transaction log capacity is high.", {"data_used_percent": snapshot.get("data_used_percent"), "log_used_percent": snapshot.get("log_used_percent")}))
    return findings


def evaluate_kafka(snapshot):
    findings = []
    if snapshot.get("consumer_lag", 0) >= 10000:
        findings.append(_finding("kafka", "kafka_consumer_lag", "warning", "Consumer lag is elevated.", {"consumer_lag": snapshot["consumer_lag"]}))
    if snapshot.get("consumers_available", 1) <= 0:
        findings.append(_finding("kafka", "kafka_consumer_availability", "critical", "No consumers are available.", {"consumers_available": snapshot.get("consumers_available")}))
    if snapshot.get("brokers_online", 0) < snapshot.get("brokers_expected", 0):
        findings.append(_finding("kafka", "kafka_broker_health", "critical", "One or more brokers are offline.", {"online": snapshot.get("brokers_online"), "expected": snapshot.get("brokers_expected")}))
    if snapshot.get("partition_skew", 0) >= 0.4:
        findings.append(_finding("kafka", "kafka_partition_distribution", "warning", "Partition distribution is skewed.", {"skew": snapshot["partition_skew"]}))
    if snapshot.get("under_replicated_partitions", 0) > 0:
        findings.append(_finding("kafka", "kafka_under_replicated", "critical", "Under-replicated partitions are present.", {"count": snapshot["under_replicated_partitions"]}))
    if snapshot.get("throughput_drop_ratio", 0) >= 0.5:
        findings.append(_finding("kafka", "kafka_throughput", "warning", "Throughput dropped against the recent baseline.", {"drop_ratio": snapshot["throughput_drop_ratio"]}))
    if snapshot.get("offline_partitions", 0) > 0:
        findings.append(_finding("kafka", "kafka_offline_partitions", "critical", "Offline partitions are present.", {"count": snapshot["offline_partitions"]}))
    if snapshot.get("unhealthy_consumers", 0) > 0:
        findings.append(_finding("kafka", "kafka_unhealthy_consumers", "warning", "One or more consumer groups are empty or unhealthy.", {"count": snapshot["unhealthy_consumers"]}))
    return findings


def evaluate_postgresql(snapshot):
    findings = []
    if snapshot.get("connection_saturation", 0) >= 85:
        findings.append(_finding("postgresql", "postgresql_connections", "critical" if snapshot.get("connection_saturation", 0) >= 95 else "warning", "PostgreSQL connection saturation is high.", {"connections": snapshot.get("connections"), "max_connections": snapshot.get("max_connections"), "connection_saturation": snapshot.get("connection_saturation")}))
    if snapshot.get("blocking_chains"):
        findings.append(_finding("postgresql", "postgresql_blocking", "critical", "PostgreSQL blocking chains are present.", {"chains": len(snapshot["blocking_chains"]), "root_blockers": snapshot.get("root_blockers") or []}))
    if snapshot.get("long_running_transactions", 0) > 0:
        findings.append(_finding("postgresql", "postgresql_long_transactions", "warning", "Long-running PostgreSQL transactions are active.", {"count": snapshot["long_running_transactions"]}))
    if snapshot.get("deadlocks", 0) > 0:
        findings.append(_finding("postgresql", "postgresql_deadlocks", "warning", "PostgreSQL deadlocks were recorded.", {"deadlocks": snapshot["deadlocks"]}))
    if snapshot.get("replay_lag_seconds", 0) >= 30 or snapshot.get("replay_delay_seconds", 0) >= 30:
        findings.append(_finding("postgresql", "postgresql_replication_lag", "critical", "PostgreSQL replication lag is elevated.", {"replay_lag_seconds": snapshot.get("replay_lag_seconds"), "replay_delay_seconds": snapshot.get("replay_delay_seconds")}))
    if snapshot.get("checkpoints_requested_ratio", 0) >= 0.3:
        findings.append(_finding("postgresql", "postgresql_checkpoint_pressure", "warning", "Requested checkpoints indicate checkpoint pressure.", {"checkpoints_requested_ratio": snapshot.get("checkpoints_requested_ratio")}))
    if snapshot.get("max_xid_age", 0) >= 1500000000:
        findings.append(_finding("postgresql", "postgresql_xid_age", "critical", "Transaction ID age is high.", {"max_xid_age": snapshot.get("max_xid_age")}))
    if snapshot.get("stale_tables", 0) > 0 or snapshot.get("max_dead_tuples", 0) >= 100000:
        findings.append(_finding("postgresql", "postgresql_autovacuum", "warning", "Autovacuum health is degraded.", {"stale_tables": snapshot.get("stale_tables"), "max_dead_tuples": snapshot.get("max_dead_tuples"), "autovacuum_workers": snapshot.get("autovacuum_workers")}))
    if snapshot.get("inactive_slots", 0) > 0:
        findings.append(_finding("postgresql", "postgresql_replication_slots", "warning", "Inactive replication slots are present.", {"inactive_slots": snapshot.get("inactive_slots"), "replication_slots": snapshot.get("replication_slots")}))
    return findings


def evaluate_elasticsearch(snapshot):
    findings = []
    status = snapshot.get("cluster_status")
    if status in {"yellow", "red"}:
        findings.append(_finding("elasticsearch", "elasticsearch_cluster_health", "critical" if status == "red" else "warning", "Cluster health is degraded.", {"status": status, "unassigned_shards": snapshot.get("unassigned_shards", 0)}))
    if snapshot.get("jvm_heap_percent", 0) >= 85:
        findings.append(_finding("elasticsearch", "elasticsearch_jvm", "warning", "JVM heap pressure is high.", {"jvm_heap_percent": snapshot["jvm_heap_percent"]}))
    if snapshot.get("disk_used_percent", 0) >= 85:
        findings.append(_finding("elasticsearch", "elasticsearch_disk", "critical" if snapshot.get("disk_used_percent", 0) >= 90 else "warning", "Disk watermark pressure is high.", {"disk_used_percent": snapshot["disk_used_percent"]}))
    if snapshot.get("search_latency_ms", 0) >= 500 or snapshot.get("index_latency_ms", 0) >= 500:
        findings.append(_finding("elasticsearch", "elasticsearch_latency", "warning", "Search or indexing latency is elevated.", {"search_latency_ms": snapshot.get("search_latency_ms"), "index_latency_ms": snapshot.get("index_latency_ms")}))
    if snapshot.get("thread_pool_queue", 0) >= 100 or snapshot.get("thread_pool_rejected", 0) > 0:
        findings.append(_finding("elasticsearch", "elasticsearch_thread_pool", "warning", "Thread-pool saturation is present.", {"queue": snapshot.get("thread_pool_queue"), "rejected": snapshot.get("thread_pool_rejected")}))
    if snapshot.get("allocation_issues", 0) > 0 and snapshot.get("unassigned_shards", 0) == 0:
        findings.append(_finding("elasticsearch", "elasticsearch_allocation", "warning", "Shard allocation is relocating or initializing.", {"relocating_shards": snapshot.get("relocating_shards"), "initializing_shards": snapshot.get("initializing_shards")}))
    return findings


FIXTURES = {
    "sqlserver_blocking": {"blocking_chains": [{"head": 12, "waiters": 4}], "deadlocks": 1, "wait_stats": {"PAGEIOLATCH_SH": 1800, "WRITELOG": 200}, "cpu_percent": 93, "memory_percent": 50, "long_running_queries": 2, "data_used_percent": 70, "log_used_percent": 88},
    "kafka_lag": {"consumer_lag": 25000, "consumers_available": 0, "brokers_online": 2, "brokers_expected": 3, "partition_skew": 0.55, "under_replicated_partitions": 4, "throughput_drop_ratio": 0.62},
    "elasticsearch_pressure": {"cluster_status": "yellow", "unassigned_shards": 2, "jvm_heap_percent": 91, "disk_used_percent": 88, "search_latency_ms": 640, "index_latency_ms": 80, "thread_pool_queue": 140, "thread_pool_rejected": 3},
    "postgresql_pressure": {"connection_saturation": 96, "connections": 96, "max_connections": 100, "blocking_chains": [{"pid": 12, "blocking_pid": 7}], "root_blockers": [7], "long_running_transactions": 2, "deadlocks": 1, "replay_lag_seconds": 45, "checkpoints_requested_ratio": 0.4, "max_xid_age": 1600000000, "stale_tables": 3, "max_dead_tuples": 120000, "inactive_slots": 1, "replication_slots": 2},
}


def evaluate_fixture(name):
    snapshot = FIXTURES[name]
    if name.startswith("sqlserver"):
        return evaluate_sqlserver(snapshot)
    if name.startswith("kafka"):
        return evaluate_kafka(snapshot)
    if name.startswith("postgresql"):
        return evaluate_postgresql(snapshot)
    return evaluate_elasticsearch(snapshot)
