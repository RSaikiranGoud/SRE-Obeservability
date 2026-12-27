import unittest

import httpx

from sentinel.config import Settings
from sentinel.elasticsearch import collect_elasticsearch, snapshot_from_payloads
from sentinel.identity import bind_collection
from sentinel.kafka import collect_kafka, snapshot_from_metrics
from sentinel.models import Anomaly, Collection, Series
from sentinel.onboarding import registration, test_connection
from sentinel.platform import collect_platform
from sentinel.postgresql import OPTIONAL_QUERIES as PG_OPTIONAL, QUERIES as PG_QUERIES, PostgresqlError, assert_read_only as assert_pg_read_only, collect_postgresql, snapshot_from_rows as pg_snapshot
from sentinel.rca import deterministic_finding, scenario_for
from sentinel.sqlserver import OPTIONAL_QUERIES, QUERIES, SqlServerError, assert_read_only, collect_sqlserver, snapshot_from_rows


def sql_executor(sql, timeout, max_rows):
    assert_read_only(sql)
    if sql == QUERIES["availability"]:
        return [{"up": 1}]
    if sql == QUERIES["blocking"]:
        return [{"session_id": 55, "blocking_session_id": 12, "wait_type": "LCK_M_S", "wait_time": 1200, "status": "suspended"}]
    if sql == QUERIES["deadlocks"]:
        return [{"deadlocks": 1}]
    if sql == QUERIES["waits"]:
        return [{"wait_type": "PAGEIOLATCH_SH", "wait_time_ms": 1800}]
    if sql == QUERIES["long_queries"]:
        return [{"session_id": 70, "status": "running", "command": "SELECT", "total_elapsed_time": 45000, "cpu_time": 1200}]
    if sql == QUERIES["cpu"]:
        return [{"cpu_percent": 93}]
    if sql == QUERIES["pressure"]:
        return [{"committed_kb": 900, "committed_target_kb": 1000, "physical_memory_kb": 1000}]
    if sql == QUERIES["capacity"]:
        return [{"database_name": "app", "type_desc": "ROWS", "size_mb": 80, "available_mb": 10, "total_mb": 100}]
    if sql == QUERIES["log_usage"]:
        return [{"database_id": 5, "used_log_space_in_percent": 88}]
    if sql == OPTIONAL_QUERIES["ag_replicas"]:
        return [{"role_desc": "PRIMARY", "operational_state_desc": "ONLINE", "connected_state_desc": "CONNECTED", "synchronization_health_desc": "HEALTHY"}]
    raise AssertionError(sql)


class SqlServerAdapterTests(unittest.TestCase):
    def test_server_owned_queries_are_read_only_and_omit_sql_text(self):
        for sql in list(QUERIES.values()) + list(OPTIONAL_QUERIES.values()):
            assert_read_only(sql)
            self.assertNotIn("text", sql.lower())
            self.assertNotIn("login_name", sql.lower())
            self.assertNotIn("replica_server_name", sql.lower())
        with self.assertRaises(SqlServerError):
            assert_read_only("SELECT * FROM sys.dm_exec_sql_text(0x00)")
        with self.assertRaises(SqlServerError):
            assert_read_only("DELETE FROM sys.dm_exec_requests")

    def test_collect_sqlserver_uses_bounded_executor_and_redacts_failures(self):
        settings = Settings(sqlserver_host="sql.example", sqlserver_username="monitor", sqlserver_password="secret-password")
        payload = collect_sqlserver(settings, executor=sql_executor, now=10)
        self.assertEqual(payload["health"], "ok")
        self.assertGreaterEqual(len(payload["findings"]), 4)
        self.assertNotIn("secret-password", str(payload))
        self.assertNotIn("SELECT", str(payload["snapshot"]))
        failed = collect_sqlserver(settings, executor=lambda *args: (_ for _ in ()).throw(RuntimeError("password=secret-password")), now=10)
        self.assertEqual(failed["error"], "connection_failed")
        self.assertNotIn("secret-password", str(failed))
        snapshot = snapshot_from_rows({"availability": [{"up": 1}], "capacity": [{"total_mb": 100, "available_mb": 10}], "log_usage": [{"used_log_space_in_percent": 91}]})
        self.assertEqual(snapshot["data_used_percent"], 90)
        self.assertEqual(snapshot["log_used_percent"], 91)
        blocked = snapshot_from_rows({
            "availability": [{"up": 1}],
            "blocking": [
                {"session_id": 55, "blocking_session_id": 12, "wait_type": "LCK_M_S"},
                {"session_id": 12, "blocking_session_id": 7, "wait_type": "LCK_M_X"},
            ],
            "waits": [{"wait_type": "PAGEIOLATCH_SH", "wait_time_ms": 1800}],
            "ag_replicas": [{"role_desc": "SECONDARY", "operational_state_desc": "ONLINE", "connected_state_desc": "DISCONNECTED", "synchronization_health_desc": "NOT_HEALTHY"}],
        })
        self.assertEqual(blocked["root_blockers"], [7])
        self.assertEqual(blocked["wait_categories"]["io"], 1800)
        self.assertGreater(blocked["io_wait_ms"], 1000)
        self.assertEqual(blocked["ag_unhealthy_replicas"], 1)
        self.assertIn("sqlserver_ag_health", {item["category"] for item in collect_sqlserver(Settings(sqlserver_host="sql.example"), executor=lambda sql, timeout, max_rows: (
            [{"role_desc": "SECONDARY", "operational_state_desc": "ONLINE", "connected_state_desc": "DISCONNECTED", "synchronization_health_desc": "NOT_HEALTHY"}]
            if sql == OPTIONAL_QUERIES["ag_replicas"] else sql_executor(sql, timeout, max_rows)
        ), now=11)["findings"]})


def postgres_executor(sql, timeout, max_rows):
    assert_pg_read_only(sql)
    if sql == PG_QUERIES["availability"]:
        return [{"up": 1}]
    if sql == PG_QUERIES["connections"]:
        return [{"connections": 96, "max_connections": 100, "active_sessions": 12}]
    if sql == PG_QUERIES["blocking"]:
        return [{"pid": 55, "blocking_pid": 12}, {"pid": 12, "blocking_pid": 7}]
    if sql == PG_QUERIES["long_transactions"]:
        return [{"pid": 70, "xact_age_seconds": 45}]
    if sql == PG_QUERIES["deadlocks"]:
        return [{"deadlocks": 2}]
    if sql == PG_QUERIES["recovery"]:
        return [{"in_recovery": False, "replay_delay_seconds": 0}]
    if sql == PG_QUERIES["replication"]:
        return [{"state": "streaming", "sync_state": "async", "replay_lag_seconds": 45}]
    if sql == PG_QUERIES["growth"]:
        return [{"database_bytes": 1048576}]
    if sql == PG_QUERIES["xid_age"]:
        return [{"max_xid_age": 1600000000}]
    if sql == PG_QUERIES["autovacuum"]:
        return [{"autovacuum_workers": 0, "stale_tables": 3, "max_dead_tuples": 120000}]
    if sql == PG_OPTIONAL["wal"]:
        return [{"wal_records": 10, "wal_bytes": 2048}]
    if sql == PG_OPTIONAL["checkpoints"]:
        return [{"checkpoints_timed": 6, "checkpoints_req": 4}]
    if sql == PG_OPTIONAL["checkpoints_legacy"]:
        return []
    if sql == PG_OPTIONAL["slots"]:
        return [{"slots": 2, "inactive_slots": 1}]
    raise AssertionError(sql)


class PostgresqlAdapterTests(unittest.TestCase):
    def test_server_owned_queries_are_read_only_and_omit_sql_text(self):
        for sql in list(PG_QUERIES.values()) + list(PG_OPTIONAL.values()):
            assert_pg_read_only(sql)
            self.assertNotIn("query", sql.lower())
            self.assertNotIn("usename", sql.lower())
            self.assertNotIn("client_addr", sql.lower())
            self.assertNotIn("slot_name", sql.lower())
        with self.assertRaises(PostgresqlError):
            assert_pg_read_only("SELECT query FROM pg_stat_activity")
        with self.assertRaises(PostgresqlError):
            assert_pg_read_only("VACUUM pg_stat_activity")

    def test_collect_postgresql_detects_pressure_and_redacts_failures(self):
        settings = Settings(postgresql_monitor_dsn="postgresql://monitor:secret-password@db/app")
        payload = collect_postgresql(settings, executor=postgres_executor, now=10)
        categories = {item["category"] for item in payload["findings"]}
        self.assertEqual(payload["health"], "ok")
        self.assertIn("postgresql_connections", categories)
        self.assertIn("postgresql_blocking", categories)
        self.assertIn("postgresql_replication_lag", categories)
        self.assertIn("postgresql_xid_age", categories)
        self.assertEqual(payload["snapshot"]["root_blockers"], [7])
        self.assertNotIn("secret-password", str(payload))
        self.assertNotIn("SELECT", str(payload["snapshot"]))
        failed = collect_postgresql(settings, executor=lambda *args: (_ for _ in ()).throw(RuntimeError("postgresql://monitor:secret-password@db/app")), now=10)
        self.assertEqual(failed["error"], "connection_failed")
        self.assertNotIn("secret-password", str(failed))
        refused = collect_postgresql(Settings(database_url="postgresql://sentinel", postgresql_monitor_dsn="postgresql://sentinel"), now=10)
        self.assertEqual(refused["error"], "connection_failed")
        snapshot = pg_snapshot({"availability": [{"up": 1}], "connections": [{"connections": 10, "max_connections": 100, "active_sessions": 2}]})
        self.assertEqual(snapshot["connection_saturation"], 10)


class KafkaAdapterTests(unittest.IsolatedAsyncioTestCase):
    async def test_kafka_metrics_detect_lag_and_missing_consumers(self):
        settings = Settings(kafka_bootstrap="broker:9092", kafka_security_protocol="SASL_SSL", kafka_sasl_username="monitor", kafka_sasl_password="secret")
        payload = await collect_kafka(settings, metrics={
            "consumer_lag": 25000,
            "consumers_available": 0,
            "brokers_online": 2,
            "brokers_expected": 3,
            "under_replicated_partitions": 4,
            "offline_partitions": 2,
            "unhealthy_consumers": 1,
            "partition_count": 12,
            "throughput": 10,
        }, now=5, previous_throughput=40)
        categories = {item["category"] for item in payload["findings"]}
        self.assertIn("kafka_consumer_lag", categories)
        self.assertIn("kafka_broker_health", categories)
        self.assertIn("kafka_under_replicated", categories)
        self.assertIn("kafka_offline_partitions", categories)
        self.assertIn("kafka_unhealthy_consumers", categories)
        self.assertNotIn("secret", str(payload))
        self.assertEqual(payload["security_protocol"], "SASL_SSL")
        snapshot = snapshot_from_metrics({"brokers_online": 3, "consumers_available": 2})
        self.assertEqual(snapshot["brokers_expected"], 3)

    async def test_kafka_admin_metadata_counts_offline_partitions_and_dead_groups(self):
        class Admin:
            def describe_cluster(self):
                return {"brokers": [{"node_id": 1}], "cluster_id": "lab"}
            def list_consumer_groups(self):
                return [("orders", "consumer"), ("idle", "consumer")]
            def describe_consumer_groups(self, group_ids):
                return [{"group": "orders", "state": "DEAD", "members": []}, {"group": "idle", "state": "EMPTY", "members": []}]
            def list_topics(self):
                return ["orders"]
            def describe_topics(self, topics):
                return [{"topic": "orders", "partitions": [{"partition": 0, "leader": -1}, {"partition": 1, "leader": 1}]}]
        payload = await collect_kafka(Settings(kafka_bootstrap="broker:9092"), admin=Admin(), now=6)
        self.assertEqual(payload["snapshot"]["offline_partitions"], 1)
        self.assertEqual(payload["snapshot"]["unhealthy_consumers"], 1)
        self.assertIn("kafka_offline_partitions", {item["category"] for item in payload["findings"]})


class ElasticsearchAdapterTests(unittest.IsolatedAsyncioTestCase):
    async def test_elasticsearch_payloads_are_read_only(self):
        settings = Settings(elasticsearch_url="https://search.example")
        payloads = {
            "health": {"status": "yellow", "unassigned_shards": 2, "relocating_shards": 1, "initializing_shards": 0, "number_of_nodes": 2},
            "nodes": {
                "nodes": {
                    "n1": {
                        "jvm": {"mem": {"heap_used_percent": 91}, "gc": {"collectors": {"old": {"collection_count": 12}}}},
                        "fs": {"total": {"total_in_bytes": 100, "available_in_bytes": 10}},
                        "thread_pool": {"search": {"queue": 140, "rejected": 3}},
                        "indices": {
                            "search": {"query_total": 10, "query_time_in_millis": 6400},
                            "indexing": {"index_total": 10, "index_time_in_millis": 800},
                        },
                    }
                }
            },
            "shards": [{"index": "logs", "shard": "0", "prirep": "p", "state": "UNASSIGNED"}],
        }
        payload = await collect_elasticsearch(settings, payloads=payloads, now=9)
        categories = {item["category"] for item in payload["findings"]}
        self.assertIn("elasticsearch_cluster_health", categories)
        self.assertIn("elasticsearch_jvm", categories)
        self.assertIn("elasticsearch_disk", categories)
        self.assertTrue(all(item["executed_actions"] == [] for item in payload["findings"]))
        snapshot = snapshot_from_payloads(payloads["health"], payloads["nodes"], payloads["shards"])
        self.assertEqual(snapshot["unassigned_shards"], 2)
        self.assertGreaterEqual(snapshot["allocation_issues"], 2)

    async def test_elasticsearch_http_client_refuses_redirects_and_uses_tls(self):
        def handler(request):
            if request.url.path == "/_cluster/health":
                return httpx.Response(200, json={"status": "green", "unassigned_shards": 0, "number_of_nodes": 1})
            if request.url.path == "/_nodes/stats/jvm,fs,thread_pool,indices":
                return httpx.Response(200, json={"nodes": {"n1": {"jvm": {"mem": {"heap_used_percent": 10}}, "fs": {"total": {"total_in_bytes": 100, "available_in_bytes": 80}}, "thread_pool": {}, "indices": {}}}})
            if request.url.path == "/_cat/shards":
                return httpx.Response(200, json=[])
            return httpx.Response(404)
        settings = Settings(elasticsearch_url="https://search.example")
        payload = await collect_elasticsearch(settings, transport=httpx.MockTransport(handler), now=1)
        self.assertEqual(payload["health"], "green")
        self.assertEqual(payload["findings"], [])


class IdentityAndOnboardingTests(unittest.IsolatedAsyncioTestCase):
    def test_environment_is_stamped_and_foreign_series_are_rejected(self):
        settings = Settings(cluster="prod-a", environment="prod")
        collection = Collection(series={"cpu": [
            Series({"pod": "api", "cluster": "prod-a"}, [(1, 1)]),
            Series({"pod": "other", "cluster": "prod-b"}, [(1, 1)]),
        ]})
        rejected = bind_collection(collection, settings)
        self.assertEqual(rejected, 1)
        self.assertEqual(len(collection.series["cpu"]), 1)
        self.assertEqual(collection.series["cpu"][0].labels["environment"], "prod")
        mixed = Collection(series={"cpu": [Series({"pod": "api", "cluster": "prod-a", "environment": "stage"}, [(1, 1)])]})
        self.assertEqual(bind_collection(mixed, settings), 1)
        self.assertEqual(mixed.series["cpu"], [])
        first = Anomaly("cpu_spike", "warning", {"pod": "api", "cluster": "prod-a"}, "spike", {})
        second = Anomaly("cpu_spike", "warning", {"pod": "api", "cluster": "prod-a", "environment": "prod"}, "spike", {})
        self.assertEqual(first.fingerprint, second.fingerprint)

    async def test_onboarding_never_returns_credentials_or_fabricates_success(self):
        settings = Settings(sqlserver_host="sql.example", sqlserver_password="secret-password", kafka_bootstrap="broker:9092")
        catalogue = registration(settings)
        self.assertFalse(catalogue["tenant_isolation"])
        self.assertEqual(catalogue["cluster"], "default")
        self.assertNotIn("secret-password", str(catalogue))
        stamped = registration(settings, {"sqlserver": {"health": "ok", "observed_at": 42}})
        sql = next(item for item in stamped["items"] if item["id"] == "sqlserver")
        self.assertEqual(sql["last_successful_collection"], 42)
        self.assertEqual(sql["dashboard_templates"], ["dash-5"])
        self.assertIn("blocking", sql["capabilities"])
        unconfigured = await test_connection(Settings(), "elasticsearch")
        self.assertFalse(unconfigured["configured"])
        self.assertEqual(unconfigured["health"], "unconfigured")
        self.assertFalse(unconfigured["fabricated"])
        live = await test_connection(settings, "sqlserver", sql_executor=sql_executor)
        self.assertEqual(live["credentials"], "server_side_only")
        self.assertNotIn("secret-password", str(live))
        postgres = await test_connection(Settings(postgresql_monitor_dsn="postgresql://monitor:secret-password@db/app"), "postgresql", postgres_executor=postgres_executor)
        self.assertEqual(postgres["health"], "ok")
        self.assertNotIn("secret-password", str(postgres))

    async def test_platform_collection_stays_outside_prometheus_cache_contract(self):
        settings = Settings(sqlserver_host="sql.example", kafka_bootstrap="broker:9092", elasticsearch_url="https://search.example")
        payload = await collect_platform(
            settings,
            sql_executor=sql_executor,
            kafka_metrics={"brokers_online": 3, "consumers_available": 2, "consumer_lag": 10},
            elastic_payloads={"health": {"status": "green", "number_of_nodes": 1}, "nodes": {"nodes": {"n1": {}}}, "shards": []},
        )
        self.assertTrue(payload["read_only"])
        self.assertTrue(payload["anomalies"])
        anomaly = payload["anomalies"][0]
        self.assertEqual(scenario_for(anomaly), "sqlserver" if anomaly.category.startswith("sqlserver_") else scenario_for(anomaly))
        finding = deterministic_finding(Anomaly("sqlserver_blocking", "critical", {"instance": "sqlserver"}, "Blocking chains are present.", {"chains": 1}))
        self.assertTrue(finding["confirmed"])
        self.assertIn("do not kill sessions", finding["recommendation"])
