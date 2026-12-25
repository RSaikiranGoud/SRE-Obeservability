import unittest

from sentinel.engine import Engine
from sentinel.lifecycle import classify_retirements, filter_gaps, preview_classification
from sentinel.models import Anomaly, Collection, Series
from sentinel.storage import Store
from sentinel.config import Settings


NOW = 1_800_000_000
RESOLUTION = 300


def identity(namespace, pod, container, uid, container_id, at=NOW):
    return Series({"namespace": namespace, "pod": pod, "container": container, "uid": uid, "container_id": container_id}, [(at, 1)])


class LifecycleTests(unittest.TestCase):
    def test_replaced_identity_gap_is_filtered_when_current_pod_is_healthy(self):
        collection = Collection(
            series={"identity": [identity("demo", "api", "api", "new-uid", "containerd://new")]},
            gaps=[{"category": "identity", "labels": {"namespace": "demo", "pod": "api", "container": "api", "uid": "old-uid", "container_id": "containerd://old"}, "reason": "missing_or_stale_samples"}],
        )
        self.assertEqual(filter_gaps(collection, NOW, RESOLUTION), [])

    def test_present_pod_with_current_identity_gap_is_kept(self):
        labels = {"namespace": "demo", "pod": "api", "container": "api", "uid": "uid-1", "container_id": "containerd://1"}
        collection = Collection(
            series={"identity": [identity("demo", "api", "api", "uid-1", "containerd://1", NOW - 3600)]},
            gaps=[{"category": "cpu", "labels": {"namespace": "demo", "pod": "api", "container": "api"}, "reason": "missing_or_stale_samples"}],
        )
        collection.series["identity"] = [identity("demo", "api", "api", "uid-1", "containerd://1")]
        kept = filter_gaps(collection, NOW, RESOLUTION)
        self.assertEqual(len(kept), 1)
        self.assertEqual(kept[0]["labels"]["pod"], "api")

    def test_identity_collection_failure_does_not_retire_or_filter(self):
        collection = Collection(
            series={"identity": [identity("demo", "api", "api", "uid-1", "containerd://1")]},
            failures={"identity": "timeout"},
            gaps=[{"category": "cpu", "labels": {"namespace": "demo", "pod": "gone"}, "reason": "stale"}],
        )
        self.assertEqual(len(filter_gaps(collection, NOW, RESOLUTION)), 1)
        incident = {
            "fingerprint": "abc",
            "status": "open",
            "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "demo", "pod": "gone", "metric_category": "cpu"}},
        }
        self.assertEqual(classify_retirements(collection, [incident], NOW, RESOLUTION), {})

    def test_missing_workload_retires_only_after_two_complete_scans(self):
        store = Store("sqlite:///:memory:")
        store.open()
        self.addCleanup(store.close)
        anomaly = Anomaly("telemetry_gap", "warning", {"namespace": "demo", "pod": "old", "container": "api", "cluster": "aurowise", "metric_category": "cpu"}, "gap", {"reason": "stale"})
        store.reconcile([anomaly], {}, NOW, set())
        incident = store.list()[0]
        retirement = {
            incident["fingerprint"]: {
                "classification": "retired_workload",
                "resource_absent": True,
                "inventory": {"complete": True},
            }
        }
        store.reconcile([], {}, NOW + 300, set(), retirement)
        self.assertEqual(store.list()[0]["status"], "open")
        self.assertEqual(store.list()[0]["absent_scans"], 1)
        store.reconcile([], {}, NOW + 600, set(), retirement)
        current = store.get(incident["id"])
        self.assertEqual(current["status"], "retired")
        self.assertEqual(current["history"][-1]["event"], "retired_resource")
        self.assertEqual(len(store.investigation(incident["id"])["revisions"]), 0)

    def test_condition_recovery_requires_present_identity_or_zero_series(self):
        engine = Engine(Settings(), collector=None, store=None)
        incident = {
            "fingerprint": "gap-1",
            "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "demo", "pod": "api", "container": "api", "metric_category": "pod_pending"}},
        }
        recovered = Collection(
            series={
                "identity": [identity("demo", "api", "api", "uid-1", "containerd://1")],
                "pod_pending": [Series({"namespace": "demo", "pod": "api", "container": "kube-state-metrics"}, [(NOW - 600, 0), (NOW - 300, 0), (NOW, 0)])],
            }
        )
        self.assertEqual(engine.recoverable([incident], recovered, NOW), {"gap-1"})
        outage = Collection(failures={"identity": "timeout", "pod_pending": "timeout"})
        self.assertEqual(engine.recoverable([incident], outage, NOW), set())

    def test_preview_does_not_mutate_and_separates_missing_from_monitored(self):
        inventory = {"pods": {"demo/api": {"uid": "new", "container_ids": ["containerd://new"]}}}
        missing = {"status": "open", "last_detected": NOW - 10_000, "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "demo", "pod": "gone", "metric_category": "identity"}}}
        replaced = {"status": "open", "last_detected": NOW - 10_000, "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "demo", "pod": "api", "uid": "old", "metric_category": "identity"}}}
        self.assertEqual(preview_classification(missing, inventory, NOW), "retire_missing_workload")
        self.assertEqual(preview_classification(replaced, inventory, NOW), "retire_obsolete_pod_uid")
        self.assertEqual(missing["status"], "open")
