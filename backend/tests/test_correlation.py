import unittest

from sentinel.correlation import correlate
from sentinel.models import Anomaly
from sentinel.storage import Store

NOW = 1_800_000_000


def incident(incident_id, category, resource, first=NOW, last=NOW, status="open"):
    anomaly = Anomaly(category, "critical", resource, category, {})
    return {
        "id": incident_id,
        "fingerprint": anomaly.fingerprint,
        "status": status,
        "first_detected": first,
        "last_detected": last,
        "anomaly": anomaly.to_dict(),
    }


class CorrelationTests(unittest.TestCase):
    def test_shared_pod_failures_group_and_keep_original_ids(self):
        items = [
            incident("restarts", "pod_restarts", {"namespace": "lab", "pod": "missing-dependency-abc", "container": "app"}),
            incident("error", "pod_error", {"namespace": "lab", "pod": "missing-dependency-abc", "container": "app", "reason": "CrashLoopBackOff"}),
            incident("unavail", "workload_unavailable", {"namespace": "lab", "deployment": "missing-dependency"}),
        ]
        assignments = correlate(items, NOW)
        self.assertEqual({row["primary_id"] for row in assignments.values()}, {"error"})
        self.assertEqual(assignments["error"]["role"], "primary")
        self.assertEqual(assignments["restarts"]["role"], "symptom")
        self.assertEqual(assignments["unavail"]["operator_notification"], "suppressed_duplicate")
        self.assertEqual(set(assignments["error"]["related_ids"]), {"restarts", "error", "unavail"})
        self.assertEqual([row["id"] for row in assignments["error"]["timeline"]], ["restarts", "error", "unavail"])

    def test_same_namespace_and_time_are_not_enough(self):
        items = [
            incident("a", "pod_error", {"namespace": "lab", "pod": "crashloop-abc", "container": "app"}),
            incident("b", "pod_error", {"namespace": "lab", "pod": "oomkilled-xyz", "container": "app"}),
        ]
        self.assertEqual(correlate(items, NOW), {})

    def test_unrelated_time_windows_are_not_grouped(self):
        items = [
            incident("old", "pod_error", {"namespace": "lab", "pod": "api-1", "container": "app"}, first=NOW - 10_000, last=NOW - 10_000),
            incident("new", "pod_restarts", {"namespace": "lab", "pod": "api-1", "container": "app"}, first=NOW, last=NOW),
        ]
        self.assertEqual(correlate(items, NOW), {})

    def test_correlation_persists_without_replacing_incident_ids(self):
        store = Store("sqlite:///:memory:")
        store.open()
        self.addCleanup(store.close)
        first = Anomaly("pod_error", "critical", {"namespace": "lab", "pod": "api-1", "container": "app", "cluster": "aurowise"}, "crash", {})
        second = Anomaly("pod_restarts", "warning", {"namespace": "lab", "pod": "api-1", "container": "app", "cluster": "aurowise"}, "restarts", {})
        store.reconcile([first, second], {}, NOW, set())
        stored = store.list()
        ids = {item["id"] for item in stored}
        store.apply_correlations(correlate(stored, NOW), NOW)
        updated = store.list()
        self.assertEqual({item["id"] for item in updated}, ids)
        self.assertTrue(all(item.get("correlation") for item in updated))
        self.assertEqual(len({item["correlation"]["primary_id"] for item in updated}), 1)
