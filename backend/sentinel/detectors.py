import math
import statistics
from .models import Anomaly, Collection
from .config import Settings


KUBERNETES_RESOURCE_LABELS = {
    "workload_unavailable": ("namespace", "deployment"),
    "pod_pending": ("namespace", "pod", "phase"),
    "pod_unschedulable": ("namespace", "pod"),
    "pod_not_ready": ("namespace", "pod", "condition"),
    "pod_succeeded": ("namespace", "pod", "phase"),
    "pod_error": ("namespace", "pod", "container", "reason"),
    "container_creating": ("namespace", "pod", "container", "reason"),
    "oom": ("namespace", "pod", "container", "reason"),
    "oom_killed": ("namespace", "pod", "container"),
    "pod_restarts": ("namespace", "pod", "container"),
    "restarts": ("namespace", "pod", "container"),
    "throttling": ("namespace", "pod", "container"),
    "cpu": ("namespace", "pod", "container"),
    "cpu_limit": ("namespace", "pod", "container"),
    "memory": ("namespace", "pod", "container"),
    "memory_limit": ("namespace", "pod", "container"),
    "identity": ("namespace", "pod", "container", "uid", "container_id"),
}
IMAGE_OR_CRASH_REASONS = frozenset({
    "CrashLoopBackOff", "ErrImagePull", "ImagePullBackOff", "InvalidImageName",
    "CreateContainerConfigError", "CreateContainerError", "RunContainerError",
})


def resource_labels(category, labels):
    keys = KUBERNETES_RESOURCE_LABELS.get(category)
    if keys:
        return {key: labels[key] for key in keys if labels.get(key)}
    if labels.get("namespace"):
        return {key: value for key, value in labels.items() if key not in {"instance", "job", "endpoint", "service", "prometheus", "prometheus_replica"}}
    return dict(labels)


def percentile(values, fraction):
    values = sorted(values)
    index = (len(values) - 1) * fraction
    low = int(index)
    return values[low] + (values[min(low + 1, len(values) - 1)] - values[low]) * (index - low)


def trend(points):
    """Least-squares slope per second; values are already finite and ordered."""
    if len(points) < 2:
        return 0
    origin = points[0][0]
    xs = [t - origin for t, _ in points]
    ys = [v for _, v in points]
    mx, my = statistics.mean(xs), statistics.mean(ys)
    denominator = sum((x - mx)**2 for x in xs)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / denominator if denominator else 0


class Detector:
    def __init__(self, settings: Settings):
        self.s = settings

    def detect(self, collection: Collection, now):
        anomalies = []
        data = collection.series

        def matching(category, labels):
            if labels.get("namespace") and (labels.get("pod") or labels.get("deployment")):
                keys = ("namespace", "pod", "deployment")
                rows = [r for r in data.get(category, []) if all((not labels.get(k)) or r.labels.get(k) == labels.get(k) for k in keys)]
                if labels.get("container"):
                    return [r for r in rows if not r.labels.get("container") or r.labels.get("container") == labels.get("container")]
                return rows
            keys = ("namespace", "pod", "container", "instance", "device", "mountpoint")
            return [r for r in data.get(category, []) if all(r.labels.get(k) == labels.get(k) for k in keys if k in labels)]

        def latest(category, labels, default=0):
            points = [p for r in matching(category, labels) for p in r.points if now - 2 * self.s.resolution <= p[0] <= now]
            return max((v for _, v in points), default=default)

        def add(category, severity, labels, summary, recent, baseline=None, extra=None, confidence=.8):
            evidence = {"recent": {"samples": len(recent), "start": recent[0][0], "end": recent[-1][0], "latest": recent[-1][1], "median": statistics.median(v for _, v in recent)}}
            if baseline:
                vals = [v for _, v in baseline]
                evidence["baseline"] = {"samples": len(vals), "start": baseline[0][0], "end": baseline[-1][0], "median": statistics.median(vals), "p95": percentile(vals, .95), "p99": percentile(vals, .99)}
            evidence.update(extra or {})
            anomalies.append(Anomaly(category, severity, {**resource_labels(category, labels), "cluster": self.s.cluster, "environment": self.s.environment}, summary, evidence, confidence))

        for category, rows in data.items():
            for row in rows:
                # A stale series cannot establish either a live incident or recovery.
                pts = [(t, v) for t, v in row.points if math.isfinite(v) and t <= now]
                if not pts or pts[-1][0] < now - 2 * self.s.resolution:
                    continue
                recent = [(t, v) for t, v in pts if t >= now - 900]
                baseline = [(t, v) for t, v in pts if t < now - 3600]
                vals = [v for _, v in recent]
                labels = row.labels
                sustained = len(recent) >= 3 and recent[-1][0] - recent[0][0] >= 600 and all(b[0] - a[0] <= 2 * self.s.resolution for a, b in zip(recent, recent[1:]))
                restarted = latest("restarts", labels) > 0
                identities = matching("identity", labels)
                identities = [r for r in identities if any(now - 86400 <= t <= now and v > 0 for t, v in r.points)]
                changing_identity = len({(r.labels.get("uid"), r.labels.get("container_id")) for r in identities}) > 1
                if category in {"cpu", "node_cpu", "network_traffic"} and len(baseline) >= 12 and sustained and not restarted and not changing_identity:
                    bvals = [v for _, v in baseline]
                    median = statistics.median(bvals)
                    mad = statistics.median(abs(v - median) for v in bvals)
                    # Repeated daily peaks should be compared to the same hour.
                    seasonal = [v for t, v in baseline if min((now-t) % 86400, 86400-(now-t) % 86400) <= 1800]
                    reference = max(percentile(bvals, .99), percentile(seasonal, .95) if len(seasonal) >= 6 else 0)
                    floor = .1 if category != "network_traffic" else 1024 * 1024
                    current = statistics.median(vals)
                    robust_score = (current - median) / max(1.4826 * mad, floor)
                    if current > max(reference * 1.25, median * self.s.cpu_spike_ratio, floor) and robust_score > 6:
                        add("network_traffic" if category == "network_traffic" else "cpu_spike", "warning", labels, "Sustained activity is above the historical and seasonal envelope.", recent, baseline, {"robust_score": robust_score})
                if category in {"cpu", "node_cpu"} and sustained:
                    limit = 1 if category == "node_cpu" else latest("cpu_limit", labels)
                    if limit > 0 and min(vals) / limit >= self.s.cpu_saturation:
                        add("cpu_saturation", "critical", labels, "CPU has remained close to available capacity for at least ten minutes.", recent, baseline, {"capacity": limit})
                if category == "throttling" and sustained and min(vals) > .25:
                    limit = latest("cpu_limit", labels)
                    cpu = latest("cpu", labels)
                    utilisation = (cpu / limit) if limit > 0 else 0
                    idle = cpu < .01 and utilisation < .2 and min(vals) < .9
                    if limit > 0 and not idle:
                        add(category, "warning", labels, "More than 25% of CPU scheduling periods are throttled against the configured limit.", recent, baseline, {"cpu_limit": limit, "cpu": cpu, "throttle_ratio": min(vals), "utilisation": utilisation, "cfs_periods": "throttled_over_total"})
                if category == "memory":
                    limit = latest("memory_limit", labels)
                    if limit > 0 and sustained and min(vals) / limit >= .9:
                        add("oom_risk", "critical", labels, "Working set is sustained above 90% of the memory limit.", recent, baseline, {"limit_bytes": limit})
                    hour = [(t, v) for t, v in pts if t >= now - 3600]
                    if len(hour) >= 10 and hour[-1][0] - hour[0][0] >= 3000 and not restarted and not changing_identity:
                        continuous = all(b[0] - a[0] <= 2 * self.s.resolution for a, b in zip(hour, hour[1:]))
                        start = statistics.median(v for _, v in hour[:3])
                        end = statistics.median(v for _, v in hour[-3:])
                        increases = sum(b[1] >= a[1] for a, b in zip(hour, hour[1:])) / (len(hour)-1)
                        slope = trend(hour)
                        caches = [p for r in matching("memory_cache", labels) for p in r.points if now - 3600 <= p[0] <= now]
                        caches.sort()
                        cache_growth = caches[-1][1] - caches[0][1] if len(caches) >= 2 else 0
                        growth = end - start
                        if continuous and increases >= .85 and slope > 0 and growth > max(start * self.s.memory_growth_ratio, 32 * 1024**2) and cache_growth < growth * .8:
                            add("memory_growth", "warning", labels, "Persistent memory growth; a leak is a hypothesis requiring allocation and workload evidence.", hour, baseline, {"slope_bytes_per_second": slope, "cache_growth_bytes": cache_growth, "leak_confirmed": False}, .65)
                if category == "disk" and sustained:
                    day = [(t, v) for t, v in pts if now - 86400 <= t]
                    slope = trend(day) if len(day) >= 12 and day[-1][0] - day[0][0] >= 3600 else 0
                    hours = (1 - vals[-1]) / slope / 3600 if slope > 0 else None
                    if min(vals) >= .95:
                        add("disk_capacity", "critical", labels, "Filesystem utilization is sustained above 95%.", recent, baseline, {"hours_to_full": hours})
                    elif min(vals) >= self.s.disk_warning or (hours is not None and 0 < hours <= 72):
                        add("disk_capacity", "warning", labels, "Filesystem capacity is approaching its limit.", recent, baseline, {"hours_to_full": hours, "slope_fraction_per_second": slope})
                if category == "network_errors" and sustained:
                    packets = latest("network_packets", labels)
                    if packets >= 10 and min(vals) > 1 and statistics.median(vals) / packets > .01:
                        add(category, "warning", labels, "Network errors exceed 1% with meaningful packet traffic.", recent, baseline)
                if category in {"pod_error", "workload_unavailable", "targets", "pg_up", "pod_pending", "pod_unschedulable", "pod_not_ready", "container_creating", "node_not_ready", "node_pressure", "pvc_failure"}:
                    bad = max(vals) == 0 if category in {"targets", "pg_up"} else (vals[-1] > 0 if category == "pod_error" else min(vals) > 0)
                    intermittent = category == "pod_error" and vals[-1] > 0 and (latest("restarts", labels) > 0 or latest("pod_pending", labels) > 0)
                    ready_ok = category != "pod_not_ready" or latest("pod_succeeded", labels) <= 0
                    if bad and ready_ok and (sustained or intermittent):
                        resource = {**labels, "pvc": labels["persistentvolumeclaim"]} if category == "pvc_failure" and "persistentvolumeclaim" in labels else labels
                        add(category, "critical", resource, "Availability or Kubernetes condition failure persisted for at least ten minutes.", recent, baseline, {"reason": labels.get("reason"), "condition": labels.get("condition")})
                if category == "restarts" and vals[-1] >= 3:
                    add("pod_restarts", "warning", labels, "At least three container restarts occurred in the last hour.", recent, baseline)
                if category == "oom" and vals[-1] > 0 and latest("restarts", labels) > 0:
                    add("oom_killed", "critical", labels, "Recent container restart and last termination reason indicate OOMKilled.", recent, baseline)
                if category == "pg_connections" and sustained:
                    limit = latest("pg_max_connections", labels)
                    if limit > 0 and min(vals) / limit > .85:
                        add("pg_connections", "warning", labels, "PostgreSQL connections are close to the configured maximum.", recent, baseline, {"max_connections": limit})
                if category == "pg_deadlocks" and vals[-1] > 0:
                    add(category, "warning", labels, "PostgreSQL reported deadlocks during the last hour.", recent, baseline)

        for gap in collection.gaps:
            anomalies.append(Anomaly("telemetry_gap", "warning", {**gap["labels"], "cluster": self.s.cluster, "environment": self.s.environment, "metric_category": gap["category"]}, "Metrics have missing or stale samples; recovery cannot be established.", gap, .9))
        for category, failure in collection.failures.items():
            anomalies.append(Anomaly("collection_failure", "warning", {"cluster": self.s.cluster, "environment": self.s.environment, "metric_category": category}, "Metric collection failed; infrastructure health is unknown.", {"error": failure}, .95))
        # Multiple exporter series can describe the same resource; keep one stable event.
        return list({a.fingerprint: a for a in anomalies}.values())
