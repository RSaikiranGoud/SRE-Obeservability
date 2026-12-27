"""Bounded Prometheus/Thanos reads. No infrastructure write methods."""
import asyncio
import json
import math
import ssl
import time
import httpx
from .cadence import OPTIONAL_ABSENCE_CATEGORIES, category_query_step, record_cadence, series_gap_reason
from .config import Settings
from .models import Series, Collection


class QueryError(Exception):
    pass


class Prometheus:
    def __init__(self, settings: Settings, transport=None):
        self.settings = settings
        headers = {"Authorization": f"Bearer {settings.prometheus_token}"} if settings.prometheus_token else {}
        auth = (settings.prometheus_username, settings.prometheus_password) if settings.prometheus_username else None
        verify = ssl.create_default_context(cafile=settings.prometheus_ca or None)
        self.client = httpx.AsyncClient(headers=headers, auth=auth, verify=verify, timeout=settings.query_timeout, transport=transport, follow_redirects=False)
        self.semaphore = asyncio.Semaphore(settings.concurrency)

    async def close(self):
        await self.client.aclose()

    async def get(self, path, params=None, base=None):
        url = (base or self.settings.prometheus_url)
        if not url:
            raise QueryError("endpoint_not_configured")
        async with self.semaphore:
            for attempt in range(self.settings.query_retries + 1):
                try:
                    async with self.client.stream("GET", url + path, params=params) as response:
                        response.raise_for_status()
                        body = bytearray()
                        async for chunk in response.aiter_bytes():
                            body.extend(chunk)
                            if len(body) > self.settings.max_response_bytes:
                                raise QueryError("response_byte_budget_exceeded")
                        data = json.loads(body)
                    if data.get("status") not in (None, "success"):
                        raise QueryError("prometheus_query_error")
                    if data.get("warnings"):
                        raise QueryError("partial_or_warned_response")
                    return data.get("data", data)
                except httpx.HTTPStatusError as exc:
                    if exc.response.status_code not in (429, 500, 502, 503, 504) or attempt == self.settings.query_retries:
                        raise QueryError(f"http_{exc.response.status_code}") from None
                except (httpx.TimeoutException, httpx.NetworkError):
                    if attempt == self.settings.query_retries:
                        raise QueryError("transport_unavailable") from None
                except (ValueError, TypeError):
                    raise QueryError("invalid_json_response") from None
                await asyncio.sleep(min(.2 * 2**attempt, 2))

    def parse(self, data):
        if not isinstance(data, dict) or data.get("resultType") not in {"matrix", "vector"}:
            raise QueryError("invalid_result_type")
        rows = data.get("result", [])
        if not isinstance(rows, list) or len(rows) > self.settings.max_series:
            raise QueryError("series_budget_exceeded")
        result, count = [], 0
        try:
            for row in rows:
                values = row.get("values", [row["value"]] if "value" in row else [])
                points = []
                for ts, value in values:
                    count += 1
                    ts, value = float(ts), float(value)
                    if math.isfinite(ts) and math.isfinite(value):
                        points.append((ts, value))
                if count > self.settings.max_samples:
                    raise QueryError("sample_budget_exceeded")
                labels = row["metric"]
                if not isinstance(labels, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in labels.items()):
                    raise ValueError()
                result.append(Series(labels, sorted(set(points))))
        except (KeyError, ValueError, TypeError):
            raise QueryError("invalid_series") from None
        return result

    async def instant(self, query, at=None, base=None):
        params = {"query": query, "timeout": f"{self.settings.query_timeout}s"}
        if at is not None:
            params["time"] = at
        return self.parse(await self.get("/api/v1/query", params, base=base))

    async def range(self, query, start, end, step=None, base=None):
        step = step or self.settings.resolution
        if end < start or step <= 0:
            raise ValueError("invalid range")
        # Stay below the common 11k sample-per-series API limit.
        chunk_span = step * 2000
        merged = {}
        cursor = start
        total = 0
        while cursor <= end:
            stop = min(end, cursor + chunk_span)
            rows = self.parse(await self.get("/api/v1/query_range", {"query": query, "start": cursor, "end": stop, "step": step, "timeout": f"{self.settings.query_timeout}s"}, base=base))
            for row in rows:
                key = tuple(sorted(row.labels.items()))
                merged.setdefault(key, {}).update(row.points)
                total += len(row.points)
            if total > self.settings.max_samples or len(merged) > self.settings.max_series:
                raise QueryError("range_budget_exceeded")
            cursor = stop + step
        return [Series(dict(key), sorted(points.items())) for key, points in merged.items()]


HISTORICAL_CATEGORIES = frozenset({"cpu", "node_cpu", "memory", "disk", "network_traffic"})
CONDITION_SCAN_CATEGORIES = (
    "identity", "restarts", "oom", "pod_error", "container_creating", "workload_unavailable",
    "pod_pending", "pod_succeeded", "pod_unschedulable", "pod_not_ready",
    "node_not_ready", "node_pressure", "pvc_failure",
)
TELEMETRY_SCAN_CATEGORIES = ("identity", "targets", "pg_up")
TREND_SCAN_CATEGORIES = (
    "cpu", "node_cpu", "cpu_limit", "throttling", "memory", "memory_limit", "memory_cache",
    "disk", "network_traffic", "network_errors", "network_packets",
    "pg_connections", "pg_max_connections", "pg_deadlocks",
)


def align_timestamp(ts, step):
    """Snap a timestamp to a step grid with half-up rounding."""
    return math.floor(ts / step + 0.5) * step


def _keep_nearest(buckets, aligned, ts, value):
    previous = buckets.get(aligned)
    if previous is None or abs(ts - aligned) < abs(previous[0] - aligned) or (abs(ts - aligned) == abs(previous[0] - aligned) and ts < previous[0]):
        buckets[aligned] = (ts, value)


def compact_points(points, now, cutoff, resolution, baseline_resolution, historical):
    """Retain mixed-resolution samples: resolution for the latest 24h, baseline_resolution before that.

    Recent timestamps snap to the scan resolution grid. Historical timestamps snap
    to an epoch-aligned baseline grid so the retained set stays stable between
    scans. The nearest observation wins; equal distance keeps the earlier
    timestamp. Compaction is idempotent and does not invent values for empty buckets.
    """
    recent_start = now - 86400
    recent, historical_buckets = {}, {}
    for ts, value in points.items():
        if ts < cutoff or ts > now or not math.isfinite(ts) or not math.isfinite(value):
            continue
        if not historical or ts >= recent_start:
            aligned = align_timestamp(ts, resolution)
            if cutoff <= aligned <= now and (not historical or aligned >= recent_start):
                _keep_nearest(recent, aligned, ts, value)
            continue
        aligned = align_timestamp(ts, baseline_resolution)
        if cutoff <= aligned < recent_start and aligned <= now:
            _keep_nearest(historical_buckets, aligned, ts, value)
    retained = {aligned: value for aligned, (_, value) in historical_buckets.items()}
    retained.update({aligned: value for aligned, (_, value) in recent.items()})
    return retained


def incremental_compact(points, now, cutoff, previous_now, resolution, baseline_resolution, historical):
    """Advance an already compacted cache without rebuilding every historical bucket."""
    if not historical or previous_now is None:
        return compact_points(points, now, cutoff, resolution, baseline_resolution, historical)
    recent_start = now - 86400
    previous_recent = previous_now - 86400
    previous_cutoff = previous_now - (now - cutoff)
    expired = align_timestamp(previous_cutoff, baseline_resolution)
    while expired < cutoff:
        points.pop(expired, None)
        expired += baseline_resolution
    buckets = {}
    for ts in [ts for ts in points if previous_recent <= ts < recent_start]:
        value = points.pop(ts)
        aligned = align_timestamp(ts, baseline_resolution)
        if cutoff <= aligned < recent_start:
            _keep_nearest(buckets, aligned, ts, value)
    for aligned, (_, value) in buckets.items():
        if aligned not in points:
            points[aligned] = value
    return points


# rate/increase account for counter resets. Aggregation retains pod and namespace identity.
QUERIES = {
    "cpu": 'sum by (namespace,pod,container) (rate(container_cpu_usage_seconds_total{container!="",container!="POD"}[5m]))',
    "node_cpu": '1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m]))',
    "cpu_limit": 'sum by (namespace,pod,container) (kube_pod_container_resource_limits{resource="cpu"})',
    "throttling": 'sum by (namespace,pod,container) (rate(container_cpu_cfs_throttled_periods_total[5m])) / clamp_min(sum by (namespace,pod,container) (rate(container_cpu_cfs_periods_total[5m])), 0.001)',
    "memory": 'max by (namespace,pod,container) (container_memory_working_set_bytes{container!="",container!="POD"})',
    "memory_limit": 'max by (namespace,pod,container) (kube_pod_container_resource_limits{resource="memory"})',
    "memory_cache": 'max by (namespace,pod,container) (container_memory_cache{container!="",container!="POD"})',
    "restarts": 'max by (namespace,pod,container) (increase(kube_pod_container_status_restarts_total[1h]))',
    "identity": 'max by (namespace,pod,container,uid,container_id) (kube_pod_container_info)',
    "disk": '1 - node_filesystem_avail_bytes{fstype!~"tmpfs|overlay|squashfs"} / node_filesystem_size_bytes{fstype!~"tmpfs|overlay|squashfs"}',
    "network_traffic": 'sum by (instance,device) (rate(node_network_receive_bytes_total{device!="lo"}[5m]) + rate(node_network_transmit_bytes_total{device!="lo"}[5m]))',
    "network_errors": 'sum by (instance,device) (rate(node_network_receive_errs_total[5m]) + rate(node_network_transmit_errs_total[5m]))',
    "network_packets": 'sum by (instance,device) (rate(node_network_receive_packets_total[5m]) + rate(node_network_transmit_packets_total[5m]))',
    "pod_error": 'max by (namespace,pod,container,reason) (kube_pod_container_status_waiting_reason{reason=~"CrashLoopBackOff|CreateContainerConfigError|CreateContainerError|ErrImagePull|ImagePullBackOff|InvalidImageName|RunContainerError"})',
    "container_creating": 'max by (namespace,pod,container,reason) (kube_pod_container_status_waiting_reason{reason="ContainerCreating"})',
    "oom": 'max by (namespace,pod,container,reason) (kube_pod_container_status_last_terminated_reason{reason="OOMKilled"})',
    "workload_unavailable": 'max by (namespace,deployment) (kube_deployment_status_replicas_unavailable)',
    "pod_pending": 'max by (namespace,pod,phase) (kube_pod_status_phase{phase="Pending"})',
    "pod_succeeded": 'max by (namespace,pod,phase) (kube_pod_status_phase{phase="Succeeded"})',
    "pod_unschedulable": 'max by (namespace,pod) (kube_pod_status_unschedulable)',
    "pod_not_ready": 'max by (namespace,pod,condition) (kube_pod_status_ready{condition="false"})',
    "node_not_ready": 'kube_node_status_condition{condition="Ready",status="false"}',
    "node_pressure": 'kube_node_status_condition{condition=~"MemoryPressure|DiskPressure|PIDPressure",status="true"}',
    "pvc_failure": 'kube_persistentvolumeclaim_status_phase{phase="Lost"}',
    "targets": 'up',
    "pg_up": 'pg_up',
    "pg_connections": 'sum by (instance) (pg_stat_database_numbackends)',
    "pg_max_connections": 'pg_settings_max_connections',
    "pg_deadlocks": 'sum by (instance) (increase(pg_stat_database_deadlocks[1h]))',
}


class Collector:
    def __init__(self, client: Prometheus):
        self.client = client
        self.cache = {}
        self.last_success = {}
        self.compacted = set()
        self.cadence = {}
        self.query_steps = {}

    def query(self, category):
        query = QUERIES[category]
        # Restrict vector selectors through an intersection, avoiding arbitrary API query input.
        if self.client.settings.metric_filter:
            selector = self.client.settings.metric_filter
            import re
            query = re.sub(r'\{([^{}]*)\}', lambda m: '{' + m.group(1) + ',' + selector + '}', query)
            # Bare metrics also need selectors. The configured filter is intended for
            # source labels common to exporters (for example cluster="lab").
            bare = re.compile(r'\b((?:container_|node_|kube_|pg_)[a-zA-Z0-9_]+|up)\b')
            # Apply only outside existing selectors, whose string values may contain metric names.
            parts = re.split(r'(\{[^{}]*\})', query)
            output = []
            for i, part in enumerate(parts):
                if part.startswith('{'):
                    output.append(part)
                    continue
                def replace(match):
                    if match.end() == len(part) and i + 1 < len(parts) and parts[i+1].startswith('{'):
                        return match.group(0)
                    return match.group(0) + '{' + selector + '}'
                output.append(bare.sub(replace, part))
            query = ''.join(output)
        return query

    async def collect(self, now=None, categories=None):
        raw_now = float(now if now is not None else time.time())
        selected = tuple(categories or ())
        lightweight = bool(selected) and set(selected) <= set(CONDITION_SCAN_CATEGORIES + TELEMETRY_SCAN_CATEGORIES)
        output = Collection()
        categories = categories or self.client.settings.categories or tuple(QUERIES)

        async def fetch(category):
            if category not in QUERIES:
                output.failures[category] = "unknown_category"
                return
            step = category_query_step(category, lightweight, self.client.settings)
            now = raw_now // step * step
            historical = category in HISTORICAL_CATEGORIES
            window = self.client.settings.baseline_days * 86400 if historical else 86400 if category == "identity" else 3600
            cutoff = now - window
            start = max(cutoff, self.last_success.get(category, cutoff) - 2 * step)
            recent_start = now - 86400
            baseline_resolution = self.client.settings.baseline_resolution
            try:
                if historical and start < recent_start:
                    rows = []
                    historical_end = recent_start - step
                    if start <= historical_end:
                        rows = await self.client.range(self.query(category), start, historical_end, baseline_resolution)
                    rows += await self.client.range(self.query(category), max(start, recent_start), now, step)
                else:
                    rows = await self.client.range(self.query(category), start, now, step)
                current_keys = {tuple(sorted(r.labels.items())) for r in rows}
                existing = {k: dict(v) for k, v in self.cache.get(category, {}).items()}
                for row in rows:
                    key = tuple(sorted(row.labels.items()))
                    existing.setdefault(key, {}).update(row.points)
                    if not row.points and category not in OPTIONAL_ABSENCE_CATEGORIES:
                        output.gaps.append({"category": category, "labels": row.labels, "reason": "no_finite_samples"})
                previous_now = self.last_success.get(category)
                if historical and category in self.compacted and previous_now is not None:
                    existing = {key: incremental_compact(points, now, cutoff, previous_now, step, baseline_resolution, historical) for key, points in existing.items()}
                else:
                    existing = {key: compact_points(points, now, cutoff, step, baseline_resolution, historical) for key, points in existing.items()}
                existing = {key: points for key, points in existing.items() if points}
                if len(existing) > self.client.settings.max_series or sum(len(p) for p in existing.values()) > self.client.settings.max_samples:
                    raise QueryError("cache_budget_exceeded")
                total_cached = sum(len(p) for c, entries in self.cache.items() if c != category for p in entries.values())
                if total_cached + sum(len(p) for p in existing.values()) > self.client.settings.max_cache_samples:
                    raise QueryError("total_cache_budget_exceeded")
                epochs = record_cadence(self.cadence.get(category), now, step)
                prior = self.query_steps.get(category, step)
                self.cache[category] = existing
                self.last_success[category] = now
                self.compacted.add(category)
                self.cadence[category] = epochs
                self.query_steps[category] = step
                output.series[category] = [Series(dict(key), sorted(points.items())) for key, points in existing.items()]
                if not rows:
                    output.unavailable.append(category)
                for row in output.series[category]:
                    recent = [(t, v) for t, v in row.points if t >= now - 3600]
                    reason = series_gap_reason(
                        recent,
                        now,
                        epochs,
                        step,
                        prior,
                        tuple(sorted(row.labels.items())) in current_keys,
                        category,
                    )
                    if reason:
                        output.gaps.append({"category": category, "labels": row.labels, "reason": reason, "last_sample_at": row.points[-1][0] if row.points else None, "query_step": step})
            except QueryError as exc:
                output.failures[category] = str(exc)

        await asyncio.gather(*(fetch(category) for category in categories))
        return output

    async def discover(self, now=None):
        now = now or time.time()
        report = {"checked_at": now, "endpoint_configured": bool(self.client.settings.prometheus_url), "checks": {}, "history": {}, "retention": "unknown"}
        for name, path in (("build", "/api/v1/status/buildinfo"), ("flags", "/api/v1/status/flags"), ("targets", "/api/v1/targets")):
            try:
                data = await self.client.get(path)
                if name == "flags":
                    # Only explicitly allowlisted retention flags leave discovery.
                    data = {k: v for k, v in data.items() if k in {"storage.tsdb.retention.time", "storage.tsdb.retention.size"}}
                elif name == "targets":
                    targets = data.get("activeTargets", [])
                    data = {"active": len(targets), "healthy": sum(t.get("health") == "up" for t in targets)}
                else:
                    data = {k: data[k] for k in ("version", "revision") if k in data}
                report["checks"][name] = data
            except QueryError as exc:
                report["checks"][name] = {"error": str(exc)}
        for days in (1, 7, 30):
            try:
                # A probe checks actual samples at the requested boundary. It proves
                # availability for up, not continuous retention for every metric.
                rows = await self.client.instant("up", now - days * 86400)
                report["history"][f"{days}d"] = {"available": any(r.points for r in rows), "scope": "up boundary probe only"}
            except QueryError as exc:
                report["history"][f"{days}d"] = {"available": None, "error": str(exc)}
        try:
            rows = await self.client.instant('count by (__name__) ({__name__=~"kube_pod_info|kube_node_info|container_cpu_usage_seconds_total|pg_up|thanos_build_info"})')
            report["checks"]["metric_families"] = [r.labels.get("__name__", "unknown") for r in rows]
        except QueryError as exc:
            report["checks"]["metric_families"] = {"error": str(exc)}
        # Alertmanager has independent auth configuration; do not forward Prometheus credentials.
        if self.client.settings.alertmanager_url:
            try:
                async with httpx.AsyncClient(timeout=self.client.settings.query_timeout, follow_redirects=False) as client:
                    response = await client.get(self.client.settings.alertmanager_url + "/-/ready")
                    report["checks"]["alertmanager"] = {"ready": response.status_code == 200}
            except httpx.HTTPError:
                report["checks"]["alertmanager"] = {"error": "transport_unavailable"}
        else:
            report["checks"]["alertmanager"] = {"configured": False}
        return report
