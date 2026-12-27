"""Per-query sample cadence for mixed-resolution collector caches.

Condition scans may query at 60s after a 300s full scan. Gap detection must use
the cadence that produced each cache region. Coarse historical samples are not
missing high-resolution samples.
"""
from __future__ import annotations

CONDITION_QUERY_CATEGORIES = frozenset({
    "identity", "restarts", "oom", "pod_error", "container_creating", "workload_unavailable",
    "pod_pending", "pod_succeeded", "pod_unschedulable", "pod_not_ready",
    "node_not_ready", "node_pressure", "pvc_failure",
})
TELEMETRY_QUERY_CATEGORIES = frozenset({"identity", "targets", "pg_up"})
OPTIONAL_ABSENCE_CATEGORIES = frozenset({
    "pod_error",
    "container_creating",
    "oom",
    "workload_unavailable",
    "pod_pending",
    "pod_succeeded",
    "pod_unschedulable",
    "pod_not_ready",
    "node_not_ready",
    "node_pressure",
    "pvc_failure",
})
CADENCE_EPOCH_LIMIT = 8


def category_query_step(category, lightweight, settings):
    """Return the PromQL step for this category on the current scan."""
    if category == "identity":
        return settings.resolution
    if lightweight and category in CONDITION_QUERY_CATEGORIES:
        return min(settings.resolution, settings.condition_scan_interval)
    if lightweight and category in TELEMETRY_QUERY_CATEGORIES:
        return min(settings.resolution, settings.telemetry_scan_interval)
    return settings.resolution


def record_cadence(epochs, now, step, limit=CADENCE_EPOCH_LIMIT):
    history = list(epochs or [])
    if not history or history[-1][1] != step:
        history.append((float(now), int(step)))
    return history[-limit:]


def step_at(epochs, ts, fallback):
    if not epochs:
        return fallback
    if ts < epochs[0][0]:
        return epochs[0][1]
    step = epochs[0][1]
    for start, value in epochs:
        if ts + 1e-9 >= start:
            step = value
        else:
            break
    return step


def freshness_step(recent, now, current_step, prior_step):
    """Use the coarser prior cadence until a fine sample covers the current window."""
    if not prior_step or prior_step <= current_step:
        return current_step
    if not recent or recent[-1][0] < now - 2 * current_step:
        return prior_step
    return current_step


def has_cadence_holes(recent, epochs, current_step):
    for earlier, later in zip(recent, recent[1:]):
        allowed = 2 * max(step_at(epochs, earlier[0], current_step), step_at(epochs, later[0], current_step))
        if later[0] - earlier[0] > allowed:
            return True
    return False


def series_gap_reason(recent, now, epochs, current_step, prior_step, in_current_query, category):
    """Return a gap reason, or None when the series is healthy for this cadence."""
    optional = category in OPTIONAL_ABSENCE_CATEGORIES
    if optional and not in_current_query:
        return None
    if not recent:
        return None if optional else "missing_or_stale_samples"
    step = freshness_step(recent, now, current_step, prior_step)
    missing = recent[-1][0] < now - 2 * step
    holes = has_cadence_holes(recent, epochs, current_step)
    absent = (not in_current_query) and not optional
    if missing or holes or absent:
        return "missing_or_stale_samples"
    return None
