"""Cluster and environment identity for telemetry, incidents and investigations.

Tenant isolation is not claimed. This module only binds records to the
administrator-configured cluster and environment and rejects mixed labels.
"""
from __future__ import annotations

from .models import Collection, Series

IDENTITY_KEYS = ("cluster", "environment")
FINGERPRINT_EXCLUDE = {"uid", "container_id", "image", "reason", "phase", "condition", "environment"}


def stamp_labels(labels, settings):
    bound = dict(labels or {})
    bound["cluster"] = settings.cluster
    bound["environment"] = settings.environment
    return bound


def labels_conflict(labels, settings):
    cluster = (labels or {}).get("cluster")
    environment = (labels or {}).get("environment")
    if cluster and cluster != settings.cluster:
        return True
    if environment and environment != settings.environment:
        return True
    return False


def bind_collection(collection: Collection, settings) -> int:
    rejected = 0
    bound = {}
    for category, rows in collection.series.items():
        kept = []
        for row in rows:
            if labels_conflict(row.labels, settings):
                rejected += 1
                continue
            kept.append(Series(stamp_labels(row.labels, settings), row.points))
        bound[category] = kept
    collection.series = bound
    filtered_gaps = []
    for gap in collection.gaps:
        labels = gap.get("labels") or {}
        if labels_conflict(labels, settings):
            rejected += 1
            continue
        gap = dict(gap)
        gap["labels"] = stamp_labels(labels, settings)
        filtered_gaps.append(gap)
    collection.gaps = filtered_gaps
    if rejected:
        collection.failures["identity"] = "cross_environment_series_rejected"
    return rejected


def resource_identity(resource, settings):
    bound = stamp_labels(resource, settings)
    return bound
