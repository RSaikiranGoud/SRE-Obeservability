"""Optional live checks against disposable SQL Server, Kafka and Elasticsearch.

These tests stay skipped unless the matching SENTINEL_*_TEST_* settings are
present. They never run against production estates.
"""
import os
import unittest

from sentinel.config import Settings
from sentinel.elasticsearch import collect_elasticsearch
from sentinel.kafka import collect_kafka
from sentinel.postgresql import collect_postgresql
from sentinel.sqlserver import collect_sqlserver


def _sql_settings():
    host = os.getenv("SENTINEL_SQLSERVER_TEST_HOST")
    if not host:
        raise unittest.SkipTest("SENTINEL_SQLSERVER_TEST_HOST is not set")
    return Settings(
        sqlserver_host=host,
        sqlserver_port=int(os.getenv("SENTINEL_SQLSERVER_TEST_PORT", "1433")),
        sqlserver_username=os.getenv("SENTINEL_SQLSERVER_TEST_USERNAME", "sa"),
        sqlserver_password=os.getenv("SENTINEL_SQLSERVER_TEST_PASSWORD", ""),
        sqlserver_database=os.getenv("SENTINEL_SQLSERVER_TEST_DATABASE", "master"),
        cluster="helm-test",
        environment="disposable",
    )


class LiveSqlServerTests(unittest.TestCase):
    def test_read_only_collection_against_disposable_instance(self):
        payload = collect_sqlserver(_sql_settings(), now=1)
        self.assertEqual(payload["error"], None, payload)
        self.assertTrue(payload["snapshot"]["available"])
        self.assertNotIn("password", str(payload).lower())
        self.assertNotIn("SELECT", str(payload.get("snapshot")))
        self.assertTrue(payload["read_only"])


class LivePostgresqlTests(unittest.TestCase):
    def test_read_only_collection_against_disposable_instance(self):
        dsn = os.getenv("SENTINEL_POSTGRESQL_TEST_DSN")
        if not dsn:
            raise unittest.SkipTest("SENTINEL_POSTGRESQL_TEST_DSN is not set")
        payload = collect_postgresql(Settings(postgresql_monitor_dsn=dsn, cluster="helm-test", environment="disposable"), now=1)
        self.assertEqual(payload["error"], None, payload)
        self.assertTrue(payload["snapshot"]["available"])
        self.assertNotIn("password", str(payload).lower())
        self.assertNotIn("SELECT", str(payload.get("snapshot")))
        self.assertTrue(payload["read_only"])


class LiveKafkaTests(unittest.IsolatedAsyncioTestCase):
    async def test_metadata_collection_against_disposable_cluster(self):
        bootstrap = os.getenv("SENTINEL_KAFKA_TEST_BOOTSTRAP")
        if not bootstrap:
            raise unittest.SkipTest("SENTINEL_KAFKA_TEST_BOOTSTRAP is not set")
        settings = Settings(kafka_bootstrap=bootstrap, cluster="helm-test", environment="disposable")
        payload = await collect_kafka(settings, now=1)
        self.assertEqual(payload["error"], None, payload)
        self.assertGreaterEqual(payload["snapshot"]["brokers_online"], 1)
        self.assertTrue(payload["read_only"])
        self.assertNotIn("password", str(payload).lower())


class LiveElasticsearchTests(unittest.IsolatedAsyncioTestCase):
    async def test_cluster_reads_against_disposable_instance(self):
        url = os.getenv("SENTINEL_ELASTICSEARCH_TEST_URL")
        if not url:
            raise unittest.SkipTest("SENTINEL_ELASTICSEARCH_TEST_URL is not set")
        settings = Settings(elasticsearch_url=url, cluster="helm-test", environment="disposable")
        payload = await collect_elasticsearch(settings, now=1)
        self.assertEqual(payload["error"], None, payload)
        self.assertIn(payload["health"], {"green", "yellow", "red"})
        self.assertGreaterEqual(payload["snapshot"]["nodes_available"], 1)
        self.assertTrue(payload["read_only"])


class DriverImportTests(unittest.TestCase):
    def test_optional_runtime_drivers_import(self):
        import pytds
        from kafka import KafkaAdminClient
        self.assertTrue(hasattr(pytds, "connect"))
        self.assertTrue(KafkaAdminClient)
