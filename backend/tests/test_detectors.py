import unittest
from sentinel.config import Settings
from sentinel.detectors import Detector
from sentinel.models import Series, Collection

NOW = 1800000000
LABELS = {"namespace": "demo", "pod": "api-1", "container": "api"}


def series(fn, hours=168, labels=None):
    return Series(labels or LABELS, [(NOW - i*300, fn(i)) for i in reversed(range(hours*12+1))])


def categories(data, **kwargs):
    return {a.category for a in Detector(Settings(**kwargs)).detect(Collection(series=data), NOW)}


class DetectorTests(unittest.TestCase):
    def test_cpu_spike(self):
        self.assertIn("cpu_spike", categories({"cpu": [series(lambda i: 2 if i <= 3 else .1)]}))

    def test_periodic_cpu_peaks(self):
        self.assertNotIn("cpu_spike", categories({"cpu": [series(lambda i: 2 if i % 288 < 12 else .1)]}))

    def test_short_cpu_burst(self):
        self.assertNotIn("cpu_spike", categories({"cpu": [series(lambda i: 2 if i == 0 else .1)]}))

    def test_cpu_capacity_requires_limit(self):
        self.assertNotIn("cpu_saturation", categories({"cpu": [series(lambda i: 2)]}))
        self.assertIn("cpu_saturation", categories({"cpu": [series(lambda i: 2)], "cpu_limit": [series(lambda i: 2)]}))

    def test_node_saturation(self):
        self.assertIn("cpu_saturation", categories({"node_cpu": [series(lambda i: .99, labels={"instance": "node1"})]}))

    def test_throttling_with_activity(self):
        self.assertIn("throttling", categories({"cpu": [series(lambda i: .5)], "cpu_limit": [series(lambda i: 1)], "throttling": [series(lambda i: .5)]}))
        self.assertNotIn("throttling", categories({"cpu": [series(lambda i: .001)], "cpu_limit": [series(lambda i: 1)], "throttling": [series(lambda i: .5)]}))

    def test_persistent_memory_growth(self):
        data = {"memory": [series(lambda i: 500e6 - min(i, 12)*20e6)]}
        findings = Detector(Settings()).detect(Collection(series=data), NOW)
        finding = next(a for a in findings if a.category == "memory_growth")
        self.assertFalse(finding.evidence["leak_confirmed"])
        self.assertEqual(finding.severity, "warning")

    def test_normal_cache_growth(self):
        self.assertNotIn("memory_growth", categories({"memory": [series(lambda i: 500e6-min(i, 12)*20e6)], "memory_cache": [series(lambda i: 400e6-min(i, 12)*20e6)]}))

    def test_restart_suppresses_growth(self):
        self.assertNotIn("memory_growth", categories({"memory": [series(lambda i: 500e6-min(i, 12)*20e6)], "restarts": [series(lambda i: 1)]}))

    def test_identity_change_suppresses_growth(self):
        identities = [series(lambda i: 1, labels={**LABELS, "container_id": c}) for c in ("old", "new")]
        self.assertNotIn("memory_growth", categories({"memory": [series(lambda i: 500e6-min(i, 12)*20e6)], "identity": identities}))

    def test_memory_limit(self):
        self.assertIn("oom_risk", categories({"memory": [series(lambda i: 950e6)], "memory_limit": [series(lambda i: 1e9)]}))

    def test_limits_require_same_resource_identity(self):
        unrelated_limit = series(lambda i: 1, labels={"namespace": "demo"})
        self.assertNotIn("cpu_saturation", categories({"cpu": [series(lambda i: 2)], "cpu_limit": [unrelated_limit]}))

    def test_disk_prediction(self):
        disk = series(lambda i: .8 - min(i, 288)*.0004, labels={"instance": "node", "mountpoint": "/"})
        findings = Detector(Settings()).detect(Collection(series={"disk": [disk]}), NOW)
        self.assertTrue(any(a.category == "disk_capacity" and a.evidence["hours_to_full"] > 0 for a in findings))

    def test_disk_stable(self):
        self.assertNotIn("disk_capacity", categories({"disk": [series(lambda i: .5)]}))

    def test_counter_reset_does_not_create_restart(self):
        # PromQL increase/rate handles raw resets; the detector consumes nonnegative rates.
        self.assertNotIn("pod_restarts", categories({"restarts": [series(lambda i: 0)]}))

    def test_pod_errors_and_oom(self):
        found = categories({"pod_error": [series(lambda i: 1)], "restarts": [series(lambda i: 3)], "oom": [series(lambda i: 1)]})
        self.assertTrue({"pod_error", "pod_restarts", "oom_killed"}.issubset(found))

    def test_historical_oom_is_not_current(self):
        self.assertNotIn("oom_killed", categories({"oom": [series(lambda i: 1)], "restarts": [series(lambda i: 0)]}))

    def test_network_low_traffic(self):
        self.assertNotIn("network_errors", categories({"network_errors": [series(lambda i: 2)], "network_packets": [series(lambda i: 3)]}))

    def test_network_errors(self):
        self.assertIn("network_errors", categories({"network_errors": [series(lambda i: 5)], "network_packets": [series(lambda i: 100)]}))

    def test_postgres_availability(self):
        self.assertIn("pg_up", categories({"pg_up": [series(lambda i: 0)]}))

    def test_postgres_connections(self):
        self.assertIn("pg_connections", categories({"pg_connections": [series(lambda i: 95)], "pg_max_connections": [series(lambda i: 100)]}))

    def test_stale_series_not_used(self):
        row = Series(LABELS, [(NOW-7200, 1), (NOW-6900, 1)])
        self.assertEqual(set(), categories({"pod_error": [row]}))

    def test_gap_and_query_failure(self):
        result = Detector(Settings()).detect(Collection(failures={"cpu": "timeout"}, gaps=[{"category": "memory", "labels": LABELS, "reason": "missing"}]), NOW)
        self.assertEqual({a.category for a in result}, {"collection_failure", "telemetry_gap"})

    def test_sparse_data_does_not_confirm_saturation(self):
        row = Series({"instance": "node"}, [(NOW-900, 1), (NOW-800, 1), (NOW, 1)])
        self.assertNotIn("cpu_saturation", categories({"node_cpu": [row]}))
