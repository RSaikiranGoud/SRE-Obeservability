import asyncio
import time
from .detectors import Detector, percentile, trend
from .investigation import Investigator, fallback
from .kubernetes import KubernetesEvidence
from .network_inventory import InventoryReader
from .network_telemetry import NetworkTelemetry, investigation_groups, member_diagnosis
from .workload_investigation import WORKLOAD_CATEGORIES, assess_failure, failure_diagnosis, failure_metrics
from .scenario_collectors import ScenarioCollectors
from .lifecycle import (
    CONDITION_INCIDENT_CATEGORIES,
    classify_retirements,
    condition_incident_recovered,
    condition_recovered,
    filter_gaps,
    replacement_series_healthy,
)
from .rca import attach_report, deterministic_finding
from .correlation import correlate
from .shadow import build_shadow_report, disabled_shadow_report
from .identity import bind_collection
from .platform import collect_platform


INPUTS = {
    "cpu_spike": ("cpu",), "cpu_saturation": ("cpu", "cpu_limit"),
    "memory_growth": ("memory",), "oom_risk": ("memory", "memory_limit"),
    "disk_capacity": ("disk",), "pod_restarts": ("restarts",), "oom_killed": ("oom", "restarts"),
}


class Engine:
    def __init__(self, settings, collector, store, investigator=None):
        self.s = settings
        self.collector = collector
        self.store = store
        self.detector = Detector(settings)
        self.investigator = investigator or Investigator(settings)
        self.kubernetes = KubernetesEvidence(settings)
        self.network = NetworkTelemetry(settings, InventoryReader(settings, self.kubernetes), self.kubernetes)
        self.scenarios = ScenarioCollectors(settings, self.kubernetes)
        self.scenarios.metrics_client = getattr(collector, "client", None)
        self.lock = asyncio.Lock()
        self.last_scan = None
        self.last_error = None
        self.last_collection = None
        self.anomalies = []
        self.manual_runs = {}
        self.last_scan_profile = None
        self.last_shadow = disabled_shadow_report()
        self.last_platform = {"sqlserver": {"configured": False}, "postgresql": {"configured": False}, "kafka": {"configured": False}, "elasticsearch": {"configured": False}, "tracing": {"configured": False}, "read_only": True}
        self.last_platform_anomalies = []
        self.started_at = time.time()

    def recoverable(self, incidents, collection, now):
        result = set()
        for incident in incidents:
            anomaly = incident["anomaly"]
            category = anomaly["category"]
            labels = anomaly["resource"]
            inputs = INPUTS.get(category, (category,))
            if category == "telemetry_gap" or category == "collection_failure":
                inputs = (labels.get("metric_category", ""),)
            if category in {"cpu_spike", "cpu_saturation"} and "instance" in labels:
                inputs = ("node_cpu",)
            if category == "telemetry_gap" and "identity" not in collection.failures:
                metric = labels.get("metric_category", "")
                if condition_recovered(collection, labels, metric, now, self.s.resolution) or replacement_series_healthy(collection, labels, metric, now, self.s.resolution):
                    result.add(incident["fingerprint"])
                    continue
            if category in CONDITION_INCIDENT_CATEGORIES:
                if condition_incident_recovered(collection, labels, category, now, self.s.resolution):
                    result.add(incident["fingerprint"])
                continue
            valid = True
            for source in inputs:
                if source in collection.failures or source in collection.unavailable:
                    valid = False
                    break
                rows = [r for r in collection.series.get(source, []) if all(r.labels.get(k) == v for k, v in labels.items() if k not in {"cluster", "environment", "metric_category", "reason", "phase", "condition", "uid", "container_id"})]
                # Condition metrics often disappear when healthy. Absence alone cannot
                # resolve them; explicit zero series or supporting state is required.
                if not rows or not any(r.points and r.points[-1][0] >= now - 2*self.s.resolution for r in rows):
                    valid = False
                window = 3600 if category == "memory_growth" else 900
                for row in rows:
                    recent = [(t, v) for t, v in row.points if now - window <= t <= now]
                    minimum_span = 3000 if category == "memory_growth" else 600
                    if len(recent) < 3 or recent[-1][0] - recent[0][0] < minimum_span or any(b[0]-a[0] > 2*self.s.resolution for a, b in zip(recent, recent[1:])):
                        valid = False
                if any(g["category"] == source for g in collection.gaps):
                    valid = False
            if valid:
                result.add(incident["fingerprint"])
        return result

    def windows(self, anomaly, collection, now):
        category = anomaly.category
        source = INPUTS.get(category, (category,))[0]
        if category in {"cpu_spike", "cpu_saturation"} and "instance" in anomaly.resource:
            source = "node_cpu"
        result = {}
        for row in collection.series.get(source, []):
            if not all(row.labels.get(k) == v for k, v in anomaly.resource.items() if k not in {"cluster", "environment", "metric_category", "reason", "condition", "phase"}):
                continue
            for name, duration in (("1h", 3600), ("24h", 86400), ("7d", 604800)):
                points = [(t, v) for t, v in row.points if now-duration <= t <= now]
                if points:
                    result[name] = {"samples": len(points), "observed_start": points[0][0], "observed_end": points[-1][0], "median": percentile([v for _, v in points], .5), "p95": percentile([v for _, v in points], .95), "slope_per_second": trend(points)}
            break
        return result

    def scan_categories(self, kind):
        from .prometheus import CONDITION_SCAN_CATEGORIES, TELEMETRY_SCAN_CATEGORIES, TREND_SCAN_CATEGORIES, QUERIES
        if kind == "condition":
            return CONDITION_SCAN_CATEGORIES
        if kind == "telemetry":
            return TELEMETRY_SCAN_CATEGORIES
        if kind == "trend":
            return TREND_SCAN_CATEGORIES
        return tuple(QUERIES)

    def merge_collection(self, previous, current):
        if previous is None:
            return current
        merged = current
        for category, rows in previous.series.items():
            merged.series.setdefault(category, rows)
        for category, reason in previous.failures.items():
            merged.failures.setdefault(category, reason)
        scanned = set(current.series) | set(current.failures) | set(current.unavailable)
        merged.gaps = [gap for gap in previous.gaps if gap.get("category") not in scanned] + list(current.gaps)
        return merged

    async def run(self, kind="full"):
        if self.lock.locked():
            return {"status": "already_running"}
        async with self.lock:
            now = time.time()
            started = time.perf_counter()
            try:
                categories = None if kind == "full" else self.scan_categories(kind)
                try:
                    collection = await self.collector.collect(now, categories=categories) if categories else await self.collector.collect(now)
                except TypeError:
                    collection = await self.collector.collect(now)
                collection = self.merge_collection(self.last_collection, collection)
                bind_collection(collection, self.s)
                # A scaled-away pod is not a missing telemetry source when fresh
                # kube-state identity data positively establishes current membership.
                identities = collection.series.get("identity", [])
                current_pods = {(r.labels.get("namespace"), r.labels.get("pod")) for r in identities if r.points and r.points[-1][0] >= now - 2*self.s.resolution}
                if current_pods and "identity" not in collection.failures:
                    collection.gaps = [g for g in collection.gaps if "pod" not in g["labels"] or (g["labels"].get("namespace"), g["labels"].get("pod")) in current_pods]
                collection.gaps = filter_gaps(collection, now, self.s.resolution)
                incidents = await asyncio.to_thread(self.store.list, 100000)
                retirements = await self.network.classify(collection, incidents, time.time)
                retirements.update(classify_retirements(collection, incidents, now, self.s.resolution))
                anomalies = await asyncio.to_thread(self.detector.detect, collection, now)
                if kind in {"full", "telemetry", "trend"}:
                    platform = await collect_platform(self.s, prometheus=getattr(self.collector, "client", None), now=now)
                    self.last_platform = {key: value for key, value in platform.items() if key != "anomalies"}
                    self.last_platform_anomalies = list(platform["anomalies"])
                anomalies.extend(self.last_platform_anomalies)
                persist = self.s.incident_persistence_enabled and not self.s.detector_shadow_enabled
                known = {i["fingerprint"]: i for i in incidents}
                diagnoses = {}
                calls = 0
                pending = []
                recoverable = self.recoverable(incidents, collection, now)
                if self.s.detector_shadow_enabled:
                    self.last_shadow = build_shadow_report(anomalies, incidents, recoverable, retirements, now)
                else:
                    self.last_shadow = disabled_shadow_report()
                if not persist:
                    self.last_scan = now
                    self.last_collection = collection
                    self.anomalies = anomalies
                    has_data = any(r.points for rows in collection.series.values() for r in rows)
                    self.last_error = "collection_degraded" if collection.failures else "no_metric_data" if not has_data else None
                    self.last_scan_profile = {"kind": kind, "categories": list(categories or ()), "duration_seconds": round(time.perf_counter() - started, 3), "series": {name: len(rows) for name, rows in collection.series.items()}, "failures": dict(collection.failures), "persistence": False, "shadow": bool(self.s.detector_shadow_enabled)}
                    return {"status": "degraded" if self.last_error else "completed", "detected": len(anomalies), "retired_resources": len(retirements), "failures": collection.failures, "unavailable": collection.unavailable, "at": now}
                for anomaly in sorted(anomalies, key=lambda a: a.severity != "critical"):
                    previous = known.get(anomaly.fingerprint)
                    if anomaly.category not in WORKLOAD_CATEGORIES and previous and previous["status"] == "open" and previous["anomaly"]["severity"] == anomaly.severity:
                        old_status = previous.get("diagnosis", {}).get("status")
                        budget_deferred = old_status == "scan_model_budget_exceeded"
                        transient_failure = old_status in {"model_unavailable_or_invalid", "incomplete_model_response", "unsupported_evidence_reference"}
                        due = now - previous.get("last_investigated", 0) >= 3600
                        model_configured = bool(self.s.litellm_url and self.s.litellm_model)
                        if not model_configured or not (budget_deferred or (transient_failure and due)):
                            continue
                    pending.append(anomaly)
                contexts = {}
                for anomaly, members in investigation_groups(pending):
                    workload = anomaly.category in WORKLOAD_CATEGORIES
                    if workload:
                        identity = tuple(anomaly.resource.get(k) for k in ("namespace", "pod", "container"))
                        if identity not in contexts:
                            if len(contexts) < self.s.kubernetes_max_investigations:
                                try:
                                    contexts[identity] = await asyncio.wait_for(self.kubernetes.correlate(anomaly, now), timeout=self.s.investigation_timeout)
                                except TimeoutError:
                                    contexts[identity] = {"error": "investigation_timeout"}
                            else:
                                contexts[identity] = {"error": "kubernetes_investigation_budget_exceeded"}
                        anomaly.evidence["kubernetes"] = contexts[identity]
                        anomaly.evidence["failure_metrics"] = failure_metrics(collection, anomaly.resource, contexts[identity], now)
                        assessment = assess_failure(contexts[identity])
                        old = known.get(anomaly.fingerprint)
                        previous = old.get("diagnosis", {}) if old else {}
                        same_facts = old and old["status"] == "open" and previous.get("facts_hash") == assessment["facts_hash"] and previous.get("evidence_version") == 2
                        if same_facts and previous.get("status") not in {"scan_model_budget_exceeded", "model_unavailable_or_invalid", "incomplete_model_response", "unsupported_evidence_reference"}:
                            continue
                        if same_facts and previous.get("status") != "scan_model_budget_exceeded" and now-old.get("last_investigated", 0) < 3600:
                            continue
                    self.scenarios.kube = self.kubernetes
                    anomaly.evidence["context"] = await self.scenarios.collect(anomaly, collection, now)
                    if workload and assessment["confirmed"]:
                        diagnosis = failure_diagnosis(anomaly)
                    elif workload and contexts[identity].get("container_selection") != "matched":
                        diagnosis = failure_diagnosis(anomaly, contexts[identity].get("error", "kubernetes_evidence_unavailable"))
                    elif deterministic_finding(anomaly):
                        diagnosis = fallback(anomaly, "evidence_correlated")
                    elif calls < self.s.llm_max_calls:
                        anomaly.evidence["windows"] = self.windows(anomaly, collection, now)
                        if not workload:
                            anomaly.evidence["kubernetes"] = await self.kubernetes.correlate(anomaly, now)
                        diagnosis = await self.investigator.investigate(anomaly)
                        calls += 1
                    else:
                        diagnosis = fallback(anomaly, "scan_model_budget_exceeded")
                    requests = diagnosis.get("evidence_requests", [])
                    if requests and calls < self.s.llm_max_calls:
                        if workload and any(op in requests for op in ("pod_status", "events", "previous_logs")):
                            try:
                                anomaly.evidence["kubernetes"] = await asyncio.wait_for(self.kubernetes.correlate(anomaly, now), timeout=self.s.investigation_timeout)
                            except TimeoutError:
                                anomaly.evidence["kubernetes"] = {"error": "investigation_timeout"}
                            anomaly.evidence["failure_metrics"] = failure_metrics(collection, anomaly.resource, anomaly.evidence["kubernetes"], now)
                        anomaly.evidence["context"] = await self.scenarios.collect(anomaly, collection, now, requested=requests)
                        if deterministic_finding(anomaly):
                            diagnosis = fallback(anomaly, "evidence_correlated_second_pass")
                        else:
                            diagnosis = await self.investigator.investigate(anomaly)
                            calls += 1
                        diagnosis["investigation_passes"] = 2
                    else:
                        diagnosis["investigation_passes"] = 1
                    diagnosis = attach_report(anomaly, diagnosis, now)
                    for member in members:
                        if anomaly is not member:
                            # Preserve group evidence at the same paths cited by
                            # the RCA, while retaining each member's original gap.
                            for key in ("group", "context", "windows", "kubernetes"):
                                if key in anomaly.evidence:
                                    member.evidence[key] = anomaly.evidence[key]
                        diagnoses[member.fingerprint] = member_diagnosis(diagnosis, anomaly, members)
                epoch = self.s.lifecycle_epoch or self.started_at
                await asyncio.to_thread(
                    self.store.reconcile,
                    anomalies,
                    diagnoses,
                    now,
                    recoverable,
                    retirements,
                    self.s.historical_reconciliation_enabled,
                    epoch,
                )
                correlated = await asyncio.to_thread(self.store.list, 100000)
                await asyncio.to_thread(self.store.apply_correlations, correlate(correlated, now), now)
                self.last_scan = now
                self.last_collection = collection
                self.anomalies = anomalies
                has_data = any(r.points for rows in collection.series.values() for r in rows)
                self.last_error = "collection_degraded" if collection.failures else "no_metric_data" if not has_data else None
                self.last_scan_profile = {"kind": kind, "categories": list(categories or ()), "duration_seconds": round(time.perf_counter() - started, 3), "series": {name: len(rows) for name, rows in collection.series.items()}, "failures": dict(collection.failures)}
                return {"status": "degraded" if self.last_error else "completed", "detected": len(anomalies), "retired_resources": len(retirements), "failures": collection.failures, "unavailable": collection.unavailable, "at": now}
            except asyncio.CancelledError:
                raise
            except Exception:
                # Exception strings can contain DSNs and auth-bearing URLs.
                self.last_error = "scan_failed"
                return {"status": "failed", "error": "scan_failed"}

    async def schedule(self):
        last = {"condition": 0.0, "telemetry": 0.0, "trend": 0.0}
        while True:
            now = time.monotonic()
            due = None
            if now - last["trend"] >= self.s.scan_interval:
                due = "trend"
            elif now - last["telemetry"] >= self.s.telemetry_scan_interval:
                due = "telemetry"
            elif now - last["condition"] >= self.s.condition_scan_interval:
                due = "condition"
            if due:
                # The first trend pass is a full scan so caches start complete.
                # Later trend scans refresh historical categories only.
                kind = "full" if due == "trend" and last["trend"] == 0 else due
                await self.run(kind)
                last[due] = time.monotonic()
                if due == "trend":
                    last["condition"] = last["telemetry"] = last["trend"]
            await asyncio.sleep(1)

    async def investigate_incident(self, incident_id, selection=None):
        if self.lock.locked():
            return {"status": "already_running"}
        async with self.lock:
            incident = await asyncio.to_thread(self.store.get, incident_id)
            if incident is None:
                return {"status": "not_found"}
            if incident["status"] != "open":
                return {"status": "incident_not_open"}
            now = time.time()
            self.manual_runs = {key:at for key,at in self.manual_runs.items() if 0 <= now-at < self.s.manual_investigation_interval}
            if incident_id in self.manual_runs and now-self.manual_runs[incident_id] < self.s.manual_investigation_interval:
                return {"status": "rate_limited"}
            self.manual_runs[incident_id] = now
            started = time.perf_counter()
            old = incident["anomaly"]
            from .models import Anomaly
            anomaly = Anomaly(old["category"], old["severity"], old["resource"], old["summary"], dict(old["evidence"]), old["confidence"], old["uncertainty"])
            try:
                collection = self.last_collection if self.last_scan and now-self.last_scan <= 2*self.s.scan_interval else await self.collector.collect(now)
                if anomaly.category in WORKLOAD_CATEGORIES:
                    anomaly.evidence["kubernetes"] = await asyncio.wait_for(self.kubernetes.correlate(anomaly, now), self.s.investigation_timeout)
                    anomaly.evidence["failure_metrics"] = failure_metrics(collection, anomaly.resource, anomaly.evidence["kubernetes"], now)
                self.scenarios.kube = self.kubernetes
                anomaly.evidence["context"] = await self.scenarios.collect(anomaly, collection, now)
                if self.s.loki_query_enabled:
                    from .loki import Loki, LokiError
                    try:
                        anomaly.evidence["loki"] = await Loki(self.s).query_incident(anomaly.resource, now)
                    except (PermissionError, LokiError) as exc:
                        anomaly.evidence["loki"] = {"status": str(exc), "untrusted": True}
                if deterministic_finding(anomaly):
                    diagnosis = fallback(anomaly, "evidence_correlated")
                elif self.s.llm_max_calls or (selection or {}).get("provider") in {"litellm", "grok"}:
                    diagnosis = await self.investigator.investigate(anomaly, selection)
                    if diagnosis.get("evidence_requests") and self.s.llm_max_calls >= 2:
                        if anomaly.category in WORKLOAD_CATEGORIES and any(op in diagnosis["evidence_requests"] for op in ("pod_status", "events", "previous_logs")):
                            anomaly.evidence["kubernetes"] = await asyncio.wait_for(self.kubernetes.correlate(anomaly, now), self.s.investigation_timeout)
                            anomaly.evidence["failure_metrics"] = failure_metrics(collection, anomaly.resource, anomaly.evidence["kubernetes"], now)
                        anomaly.evidence["context"] = await self.scenarios.collect(anomaly, collection, now, requested=diagnosis["evidence_requests"])
                        diagnosis = fallback(anomaly, "evidence_correlated_second_pass") if deterministic_finding(anomaly) else await self.investigator.investigate(anomaly, selection)
                        diagnosis["investigation_passes"] = 2
                else:
                    diagnosis = fallback(anomaly, "scan_model_budget_exceeded")
                diagnosis = attach_report(anomaly, diagnosis, now)
                diagnosis["duration_ms"] = round((time.perf_counter() - started) * 1000, 2)
                if getattr(self.investigator, "last_selection", None):
                    diagnosis.setdefault("provider", self.investigator.last_selection.get("provider"))
                    diagnosis.setdefault("model_name", self.investigator.last_selection.get("model"))
                if getattr(self.investigator, "last_usage", None) and not diagnosis.get("token_usage"):
                    diagnosis["token_usage"] = self.investigator.last_usage
                diagnosis["executed_actions"] = []
                return await asyncio.to_thread(self.store.reinvestigate, incident_id, diagnosis, anomaly.evidence, now)
            except TimeoutError:
                return {"status": "investigation_timeout"}
            except Exception:
                return {"status": "investigation_failed"}
