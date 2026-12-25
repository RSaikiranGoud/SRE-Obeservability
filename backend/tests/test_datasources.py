import unittest

from sentinel.config import Settings
from sentinel.datasources import catalogue
from sentinel.intelligence import evaluate_elasticsearch, evaluate_fixture, evaluate_kafka, evaluate_postgresql, evaluate_sqlserver


class DataSourceContractTests(unittest.TestCase):
    def test_catalogue_lists_independent_sources_without_credentials(self):
        payload = catalogue(Settings(prometheus_url="https://metrics.test"))
        ids = [item["id"] for item in payload["items"]]
        self.assertEqual(ids, ["prometheus", "thanos", "alertmanager", "loki", "kubernetes", "opentelemetry", "sqlserver", "postgresql", "kafka", "elasticsearch"])
        self.assertTrue(payload["items"][0]["configured"])
        self.assertFalse(payload["customer_stack_required"])
        self.assertEqual(payload["credentials"], "server_side_only")
        self.assertEqual(payload["contract"], ["health", "capabilities", "authentication", "query_limits", "evidence", "error"])
        self.assertNotIn("password", str(payload).lower())
        self.assertNotIn("token", str(payload).lower())
        configured = catalogue(Settings(sqlserver_dsn="Driver=secret", kafka_bootstrap="broker:9092", postgresql_monitor_dsn="postgresql://monitor"))
        by_id = {item["id"]: item for item in configured["items"]}
        self.assertTrue(by_id["sqlserver"]["configured"])
        self.assertTrue(by_id["kafka"]["configured"])
        self.assertTrue(by_id["postgresql"]["configured"])
        self.assertNotIn("Driver=secret", str(configured))
        self.assertNotIn("postgresql://monitor", str(configured))

    def test_sqlserver_kafka_and_elasticsearch_fixtures_are_read_only(self):
        sql = evaluate_fixture("sqlserver_blocking")
        kafka = evaluate_fixture("kafka_lag")
        elastic = evaluate_fixture("elasticsearch_pressure")
        postgres = evaluate_fixture("postgresql_pressure")
        self.assertTrue(sql and kafka and elastic and postgres)
        for finding in sql + kafka + elastic + postgres:
            self.assertTrue(finding["read_only"])
            self.assertEqual(finding["executed_actions"], [])
        self.assertEqual(evaluate_sqlserver({}), [])
        self.assertEqual(evaluate_kafka({"consumers_available": 1, "brokers_online": 3, "brokers_expected": 3}), [])
        self.assertEqual(evaluate_elasticsearch({"cluster_status": "green"}), [])
        self.assertEqual(evaluate_postgresql({}), [])
