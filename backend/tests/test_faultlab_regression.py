import unittest

from sentinel.config import Settings
from sentinel.detectors import Detector
from sentinel.models import Collection, Series

NOW = 1800000000
EXPORTER = {
    "namespace": "monitoring",
    "pod": "monitoring-kube-state-metrics-6cbbf66fff-srb8c",
    "container": "kube-state-metrics",
    "instance": "10.0.0.8:8080",
    "job": "kube-state-metrics",
}


def series(fn, labels, hours=2):
    return Series(labels, [(NOW - i * 300, fn(i)) for i in reversed(range(hours * 12 + 1))])


def detect(data):
    return Detector(Settings()).detect(Collection(series=data), NOW)


def categories(data):
    return {item.category for item in detect(data)}


class FaultLabRegressionTests(unittest.TestCase):
    def test_workload_unavailable_uses_deployment_identity_not_exporter_pod(self):
        labels = {**EXPORTER, "namespace": "sentinel-fault-lab", "deployment": "failed-readiness"}
        findings = detect({"workload_unavailable": [series(lambda i: 1, labels)]})
        unavailable = next(item for item in findings if item.category == "workload_unavailable")
        self.assertEqual(unavailable.resource["namespace"], "sentinel-fault-lab")
        self.assertEqual(unavailable.resource["deployment"], "failed-readiness")
        self.assertNotIn("pod", unavailable.resource)
        self.assertNotEqual(unavailable.resource.get("pod"), EXPORTER["pod"])

    def test_oomkilled_opens_when_restart_series_lacks_exporter_labels(self):
        oom = series(lambda i: 1, {"namespace": "sentinel-fault-lab", "pod": "oomkilled-abc", "container": "app", "reason": "OOMKilled", "instance": "10.0.0.8:8080"})
        restarts = series(lambda i: 1, {"namespace": "sentinel-fault-lab", "pod": "oomkilled-abc", "container": "app"})
        self.assertIn("oom_killed", categories({"oom": [oom], "restarts": [restarts]}))

    def test_image_pull_pending_also_opens_pod_error(self):
        pending = series(lambda i: 1, {"namespace": "sentinel-fault-lab", "pod": "invalid-image-abc", "phase": "Pending"})
        waiting = Series(
            {"namespace": "sentinel-fault-lab", "pod": "invalid-image-abc", "container": "app", "reason": "ImagePullBackOff"},
            [(NOW, 1)],
        )
        found = categories({"pod_pending": [pending], "pod_error": [waiting]})
        self.assertIn("pod_pending", found)
        self.assertIn("pod_error", found)

    def test_err_image_pull_is_detected(self):
        waiting = series(lambda i: 1, {"namespace": "sentinel-fault-lab", "pod": "invalid-image-abc", "container": "app", "reason": "ErrImagePull"})
        self.assertIn("pod_error", categories({"pod_error": [waiting]}))

    def test_crashloop_intermittent_waiting_reason_is_detected(self):
        waiting = Series(
            {"namespace": "sentinel-fault-lab", "pod": "crashloop-abc", "container": "app", "reason": "CrashLoopBackOff"},
            [(NOW - 300, 0), (NOW, 1)],
        )
        restarts = series(lambda i: 4, {"namespace": "sentinel-fault-lab", "pod": "crashloop-abc", "container": "app"})
        found = categories({"pod_error": [waiting], "restarts": [restarts]})
        self.assertIn("pod_error", found)
        self.assertIn("pod_restarts", found)

    def test_unschedulable_pending_is_detected(self):
        pending = series(lambda i: 1, {"namespace": "sentinel-fault-lab", "pod": "pending-unschedulable", "phase": "Pending"})
        unsched = series(lambda i: 1, {"namespace": "sentinel-fault-lab", "pod": "pending-unschedulable"})
        found = categories({"pod_pending": [pending], "pod_unschedulable": [unsched]})
        self.assertIn("pod_pending", found)
        self.assertIn("pod_unschedulable", found)

    def test_container_creating_requires_sustained_waiting(self):
        brief = Series({"namespace": "demo", "pod": "api", "container": "app", "reason": "ContainerCreating"}, [(NOW, 1)])
        sustained = series(lambda i: 1, {"namespace": "demo", "pod": "api", "container": "app", "reason": "ContainerCreating"})
        self.assertNotIn("container_creating", categories({"container_creating": [brief]}))
        self.assertIn("container_creating", categories({"container_creating": [sustained]}))

    def test_failed_readiness_opens_not_ready_and_unavailable(self):
        ready = series(lambda i: 1, {"namespace": "sentinel-fault-lab", "pod": "failed-readiness-abc", "condition": "false"})
        unavailable = series(lambda i: 1, {"namespace": "sentinel-fault-lab", "deployment": "failed-readiness"})
        found = categories({"pod_not_ready": [ready], "workload_unavailable": [unavailable]})
        self.assertIn("pod_not_ready", found)
        self.assertIn("workload_unavailable", found)

    def test_cpu_throttling_detects_small_limit_without_absolute_cpu_floor(self):
        labels = {"namespace": "sentinel-fault-lab", "pod": "cpu-throttle-abc", "container": "app"}
        found = categories({
            "cpu": [series(lambda i: 0.02, labels)],
            "cpu_limit": [series(lambda i: 0.02, labels)],
            "throttling": [series(lambda i: 1.0, labels)],
        })
        self.assertIn("throttling", found)

    def test_idle_container_throttling_noise_is_ignored(self):
        labels = {"namespace": "demo", "pod": "idle", "container": "app"}
        found = categories({
            "cpu": [series(lambda i: 0.001, labels)],
            "cpu_limit": [series(lambda i: 1, labels)],
            "throttling": [series(lambda i: 0.5, labels)],
        })
        self.assertNotIn("throttling", found)
