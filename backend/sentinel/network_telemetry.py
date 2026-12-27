import asyncio
import copy
import hashlib
from .models import Anomaly
from .network_inventory import NETWORK_CATEGORIES, is_network_gap, retirement_evidence


def gap_anomaly(gap, cluster):
    return Anomaly("telemetry_gap", "warning", {**gap["labels"], "cluster": cluster, "metric_category": gap["category"]}, "Metrics have missing or stale samples; recovery cannot be established.", gap, .9)


class NetworkTelemetry:
    def __init__(self, settings, reader, kubernetes):
        self.s, self.reader, self.kubernetes = settings, reader, kubernetes

    async def classify(self, collection, incidents, now_fn):
        candidates = [(gap_anomaly(g, self.s.cluster), g) for g in collection.gaps if is_network_gap(g)]
        seen = {a.fingerprint for a, _ in candidates}
        # Reevaluate persisted v0.1.0 incidents even after the historical cache has
        # expired or the process has restarted. Original fingerprints stay stable.
        for incident in incidents:
            old = incident["anomaly"]
            labels = old["resource"]
            if incident["status"] != "open" or old["category"] != "telemetry_gap" or labels.get("metric_category") not in NETWORK_CATEGORIES:
                continue
            gap = {"category": labels["metric_category"], "labels": {k:v for k,v in labels.items() if k not in {"cluster", "metric_category"}}}
            candidate = gap_anomaly(gap, self.s.cluster)
            if is_network_gap(gap) and candidate.fingerprint not in seen:
                candidates.append((candidate, gap))
                seen.add(candidate.fingerprint)
        instances = {gap["labels"]["instance"] for _, gap in candidates}
        snapshots = await self.reader.read(instances)
        now = now_fn()
        # One bounded lifecycle lookup per node, not one per interface/metric.
        nodes = {s.node for s in snapshots.values() if s.complete and s.healthy and s.node}
        semaphore = asyncio.Semaphore(self.s.concurrency)
        async def lifecycle(node):
            async with semaphore:
                return node, await self.kubernetes.node_lifecycle(node, now-self.s.baseline_days*86400, now)
        context = dict(await asyncio.gather(*(lifecycle(node) for node in nodes)))
        for snapshot in snapshots.values():
            snapshot.lifecycle = context.get(snapshot.node, {"available": False, "scope": "node_only"})
        retirements = {}
        for anomaly, gap in candidates:
            snapshot = snapshots.get(gap["labels"]["instance"])
            evidence = retirement_evidence(gap["labels"], snapshot, collection, now, 2*self.s.scan_interval)
            if evidence:
                retirements[anomaly.fingerprint] = {**evidence, "resource": anomaly.resource}
        retained = []
        for gap in collection.gaps:
            if is_network_gap(gap):
                anomaly = gap_anomaly(gap, self.s.cluster)
                if anomaly.fingerprint in retirements:
                    continue
                snapshot = snapshots.get(gap["labels"]["instance"])
                gap["inventory"] = snapshot.evidence() if snapshot else {"complete": False, "error": "inventory_unavailable"}
                gap["interface_present"] = bool(snapshot and snapshot.complete and snapshot.healthy and gap["labels"]["device"] in snapshot.devices)
            retained.append(gap)
        collection.gaps = retained
        collection.retired_resources = list(retirements.values())
        collection.interface_inventories = {i: s.evidence() for i, s in snapshots.items()}
        return retirements


def investigation_groups(anomalies):
    groups, singles = {}, []
    for anomaly in anomalies:
        if anomaly.category == "telemetry_gap" and anomaly.resource.get("metric_category") in NETWORK_CATEGORIES and anomaly.resource.get("instance"):
            key = (anomaly.resource.get("cluster", ""), anomaly.resource["instance"])
            groups.setdefault(key, []).append(anomaly)
        else:
            singles.append((anomaly, [anomaly]))
    for (cluster, instance), members in groups.items():
        devices = {m.resource.get("device") for m in members}
        categories = {category: sum(m.resource.get("metric_category") == category for m in members) for category in sorted(NETWORK_CATEGORIES)}
        # Only aggregate numeric evidence enters the model. No interface/pod labels
        # or arbitrary host exposition/message strings are shared.
        present = sum(m.evidence.get("interface_present") is True for m in members)
        known = sum(m.evidence.get("inventory", {}).get("complete") is True for m in members)
        evidence = {"group": {"gap_count": len(members), "interface_count": len(devices), "active_interface_gaps": present, "inventory_known_gaps": known, "metric_categories": categories}}
        grouped = Anomaly("telemetry_gap", "warning", {"cluster": cluster, "instance": instance}, "Related network telemetry gaps on one node; cause is unconfirmed.", evidence, .9)
        singles.append((grouped, members))
    return sorted(singles, key=lambda group: group[0].severity != "critical")


def member_diagnosis(diagnosis, group, members):
    result = copy.deepcopy(diagnosis)
    if group.category == "telemetry_gap" and any(m.resource.get("metric_category") in NETWORK_CATEGORIES for m in members):
        group_id = hashlib.sha256((group.resource.get("cluster", "")+"\0"+group.resource["instance"]).encode()).hexdigest()
        result["investigation_group"] = {"id": group_id, "scope": "node_network_telemetry", "member_count": len(members), "individual_cause_confirmed": False}
    return result
