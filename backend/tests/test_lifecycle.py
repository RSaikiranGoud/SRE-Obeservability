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

    def test_deleted_condition_incident_retires_after_two_complete_scans(self):
        store = Store("sqlite:///:memory:")
        store.open()
        self.addCleanup(store.close)
        anomaly = Anomaly("pod_error", "critical", {"namespace": "demo", "pod": "crash", "container": "app", "cluster": "aurowise", "reason": "CrashLoopBackOff"}, "crash", {})
        store.reconcile([anomaly], {}, NOW, set())
        incident = store.list()[0]
        collection = Collection(series={"identity": [identity("demo", "other", "app", "uid-2", "containerd://2")]})
        retirements = classify_retirements(collection, [incident], NOW + 300, RESOLUTION)
        self.assertIn(incident["fingerprint"], retirements)
        store.reconcile([], {}, NOW + 300, set(), retirements)
        self.assertEqual(store.list()[0]["status"], "open")
        store.reconcile([], {}, NOW + 600, set(), retirements)
        current = store.get(incident["id"])
        self.assertEqual(current["status"], "retired")
        self.assertEqual(current["history"][-1]["event"], "retired_resource")

    def test_identity_outage_does_not_retire_deleted_condition(self):
        incident = {
            "fingerprint": "cond-1",
            "status": "open",
            "anomaly": {"category": "pod_error", "resource": {"namespace": "demo", "pod": "gone", "container": "app"}},
        }
        collection = Collection(
            series={"identity": [identity("demo", "api", "api", "uid-1", "containerd://1")]},
            failures={"identity": "timeout"},
        )
        self.assertEqual(classify_retirements(collection, [incident], NOW, RESOLUTION), {})

    def test_recovered_condition_is_recoverable_when_pod_remains_and_bad_series_clears(self):
        engine = Engine(Settings(), collector=None, store=None)
        incident = {
            "fingerprint": "pending-1",
            "anomaly": {"category": "pod_pending", "resource": {"namespace": "demo", "pod": "api", "container": "kube-state-metrics", "phase": "Pending"}},
        }
        recovered = Collection(
            series={
                "identity": [identity("demo", "api", "app", "uid-1", "containerd://1")],
                "pod_pending": [Series({"namespace": "demo", "pod": "api", "container": "kube-state-metrics", "phase": "Pending"}, [(NOW - 600, 0), (NOW - 300, 0), (NOW, 0)])],
            }
        )
        self.assertEqual(engine.recoverable([incident], recovered, NOW), {"pending-1"})
        disappeared = Collection(series={"identity": [identity("demo", "api", "app", "uid-1", "containerd://1")]})
        self.assertEqual(engine.recoverable([incident], disappeared, NOW), {"pending-1"})

    def test_condition_absence_during_identity_outage_is_not_recovery(self):
        engine = Engine(Settings(), collector=None, store=None)
        incident = {
            "fingerprint": "pending-1",
            "anomaly": {"category": "pod_pending", "resource": {"namespace": "demo", "pod": "api", "phase": "Pending"}},
        }
        outage = Collection(failures={"identity": "timeout", "pod_pending": "timeout"})
        self.assertEqual(engine.recoverable([incident], outage, NOW), set())

    def test_unavailable_recovery_requires_explicit_zero_not_exporter_presence(self):
        engine = Engine(Settings(), collector=None, store=None)
        incident = {
            "fingerprint": "unavail-1",
            "anomaly": {"category": "workload_unavailable", "resource": {"namespace": "demo", "deployment": "api", "pod": "monitoring-kube-state-metrics-abc"}},
        }
        exporter_only = Collection(series={"identity": [identity("monitoring", "monitoring-kube-state-metrics-abc", "kube-state-metrics", "uid-x", "containerd://x")]})
        self.assertEqual(engine.recoverable([incident], exporter_only, NOW), set())
        recovered = Collection(
            series={
                "identity": [identity("demo", "api-1", "app", "uid-1", "containerd://1")],
                "workload_unavailable": [Series({"namespace": "demo", "deployment": "api"}, [(NOW, 0)])],
            }
        )
        self.assertEqual(engine.recoverable([incident], recovered, NOW), {"unavail-1"})

    def test_obsolete_container_gap_filtered_when_replacement_identity_is_current(self):
        collection = Collection(
            series={"identity": [identity("demo", "api", "api", "uid-1", "containerd://new")]},
            gaps=[{"category": "identity", "labels": {"namespace": "demo", "pod": "api", "container": "api", "uid": "uid-1", "container_id": "containerd://old"}, "reason": "missing_or_stale_samples"}],
        )
        self.assertEqual(filter_gaps(collection, NOW, RESOLUTION), [])

    def test_preview_retires_deleted_condition_and_keeps_exporter_gap_for_review(self):
        inventory = {"pods": {"demo/api": {"uid": "uid-1", "container_ids": ["containerd://1"]}}}
        deleted = {"status": "open", "last_detected": NOW - 10_000, "anomaly": {"category": "pod_error", "resource": {"namespace": "demo", "pod": "gone"}}}
        exporter = {"status": "open", "last_detected": NOW - 10_000, "anomaly": {"category": "telemetry_gap", "resource": {"instance": "10.0.0.1:9100", "metric_category": "targets"}}}
        self.assertEqual(preview_classification(deleted, inventory, NOW), "retire_missing_workload")
        self.assertEqual(preview_classification(exporter, inventory, NOW), "review_node_or_exporter_stale_gap")
        self.assertEqual(deleted["status"], "open")

    def test_completed_job_gap_is_filtered_and_retired(self):
        collection = Collection(
            series={
                "identity": [identity("batch", "backup-1", "backup", "uid-j", "containerd://j")],
                "pod_succeeded": [Series({"namespace": "batch", "pod": "backup-1", "phase": "Succeeded"}, [(NOW, 1)])],
            },
            gaps=[{"category": "cpu", "labels": {"namespace": "batch", "pod": "backup-1", "container": "backup"}, "reason": "missing_or_stale_samples"}],
        )
        self.assertEqual(filter_gaps(collection, NOW, RESOLUTION), [])
        incident = {
            "fingerprint": "job-1",
            "status": "open",
            "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "batch", "pod": "backup-1", "container": "backup", "metric_category": "cpu"}},
        }
        retirement = classify_retirements(collection, [incident], NOW, RESOLUTION)
        self.assertEqual(retirement["job-1"]["reason"], "job_completed")

    def test_succeeded_query_failure_does_not_retire_completed_job(self):
        collection = Collection(
            series={"identity": [identity("batch", "backup-1", "backup", "uid-j", "containerd://j")]},
            failures={"pod_succeeded": "timeout"},
        )
        incident = {
            "fingerprint": "job-1",
            "status": "open",
            "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "batch", "pod": "backup-1", "metric_category": "cpu"}},
        }
        self.assertEqual(classify_retirements(collection, [incident], NOW, RESOLUTION), {})

    def test_historical_incidents_stay_open_when_reconciliation_is_disabled(self):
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
        store.reconcile([], {}, NOW + 300, set(), retirement, False, NOW + 1)
        store.reconcile([], {}, NOW + 600, {incident["fingerprint"]}, retirement, False, NOW + 1)
        current = store.get(incident["id"])
        self.assertEqual(current["status"], "open")
        self.assertIsNone(current.get("retired_at"))
        self.assertEqual(current.get("absent_scans", 0), 0)

    def test_new_incidents_after_epoch_still_retire_when_historical_reconciliation_is_disabled(self):
        store = Store("sqlite:///:memory:")
        store.open()
        self.addCleanup(store.close)
        anomaly = Anomaly("pod_error", "critical", {"namespace": "demo", "pod": "crash", "container": "app", "cluster": "aurowise", "reason": "CrashLoopBackOff"}, "crash", {})
        store.reconcile([anomaly], {}, NOW + 10, set())
        incident = store.list()[0]
        retirement = {
            incident["fingerprint"]: {
                "classification": "retired_workload",
                "resource_absent": True,
                "inventory": {"complete": True},
            }
        }
        store.reconcile([], {}, NOW + 310, set(), retirement, False, NOW)
        store.reconcile([], {}, NOW + 610, set(), retirement, False, NOW)
        self.assertEqual(store.get(incident["id"])["status"], "retired")

    def test_preview_distinguishes_completed_jobs_unverified_state_and_active_conditions(self):
        inventory = {
            "complete": True,
            "pods": {
                "batch/backup-1": {"uid": "uid-j", "phase": "Succeeded", "container_ids": ["containerd://j"]},
                "demo/api": {"uid": "uid-1", "phase": "Running", "container_ids": ["containerd://1"], "owner_name": "api-7d9f"},
            },
        }
        completed = {"status": "open", "last_detected": NOW - 10_000, "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "batch", "pod": "backup-1", "metric_category": "cpu"}}}
        active = {"status": "open", "last_detected": NOW - 60, "anomaly": {"category": "pod_error", "resource": {"namespace": "demo", "pod": "api"}}}
        stale_condition = {"status": "open", "last_detected": NOW - 10_000, "anomaly": {"category": "pod_pending", "resource": {"namespace": "demo", "pod": "api"}}}
        self.assertEqual(preview_classification(completed, inventory, NOW), "retire_completed_job")
        self.assertEqual(preview_classification(active, inventory, NOW), "keep_open_currently_detected")
        self.assertEqual(preview_classification(stale_condition, inventory, NOW), "keep_open_condition_on_present_workload")
        self.assertEqual(preview_classification(completed, {"complete": False, "pods": {}}, NOW), "review_unverified_resource_state")
        replacement = {"status": "open", "last_detected": NOW - 10_000, "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "demo", "pod": "api", "container_id": "containerd://old", "metric_category": "cpu"}}}
        self.assertEqual(preview_classification(replacement, inventory, NOW), "retire_obsolete_container_id")
        recent_missing = {"status": "open", "last_detected": NOW - 60, "anomaly": {"category": "telemetry_gap", "resource": {"namespace": "sentinel-fault-lab", "pod": "gone", "metric_category": "identity"}}}
        self.assertEqual(preview_classification(recent_missing, inventory, NOW), "retire_missing_workload")
