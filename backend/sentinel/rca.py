"""Evidence-backed RCA reports. Model confidence never confirms a root cause."""
import copy
import hashlib
import json
import re
from .workload_investigation import assess_failure, WORKLOAD_CATEGORIES

ABSENCE_VALUES = {
    "not_found",
    "unavailable",
    "unavailable_or_unmapped",
    "no_validated_volume_metric_mapping",
    "no_validated_workload_latency_or_error_mapping",
    "missing",
    "stale",
    "false",
}
UNSUPPORTED_ABSENCE_CAUSE = re.compile(
    r"\b(?:removed|cordoned|descheduled|registration issue|disconnected|connectivity|attachment (?:is )?hindered|node loss|node down|missing or disconnected)\b",
    re.I,
)
CONFIRMED_LEAK = re.compile(r"\bconfirmed (?:memory )?leak\b|\bmemory leak confirmed\b", re.I)
RESOURCE_IDENTITY = re.compile(r"\bk8s-[\w-]+\b", re.I)
CONTRADICTION = ("no abnormal", "consistent with normal baseline", "consistent with historical baseline", "normal baseline operations", "showing no abnormal")


def scenario_for(anomaly):
    category = anomaly.category
    if category in WORKLOAD_CATEGORIES:
        return "crashloop"
    if category in {"workload_unavailable", "deployment_failure"}:
        return "deployment"
    if category in {"oom_risk", "memory_growth"}:
        return "memory"
    if category in {"cpu_spike", "cpu_saturation", "throttling"}:
        return "cpu"
    if category in {"disk_capacity", "pvc_failure"}:
        return "storage"
    if category in {"dependency_failure", "pg_up", "pg_connections", "pg_deadlocks"}:
        return "dependency"
    if category.startswith("postgresql_"):
        return "postgresql"
    if category.startswith("sqlserver_"):
        return "sqlserver"
    if category.startswith("kafka_"):
        return "kafka"
    if category.startswith("elasticsearch_"):
        return "elasticsearch"
    if category.startswith("tracing_"):
        return "tracing"
    if category in {"service_failure", "ingress_failure", "network_errors", "network_traffic"}:
        return "network"
    if category in {"node_pressure", "node_not_ready", "pod_pending", "pod_unschedulable"}:
        return "node"
    if category in {"pod_not_ready", "container_creating"}:
        return "deployment"
    return "telemetry"


def evidence_index(value, resource, observed_at, prefix="evidence"):
    rows = []
    if isinstance(value, dict):
        resource = value.get("resource", resource)
        observed_at = value.get("observed_at", value.get("at", observed_at))
        for k,v in value.items():
            rows += evidence_index(v, resource, observed_at, prefix+"."+k)
    elif isinstance(value, list):
        for i,v in enumerate(value):
            rows += evidence_index(v, resource, observed_at, prefix+"."+str(i))
    else:
        rows.append({"reference": prefix, "observed_at": observed_at, "resource": resource, "value": value})
    return rows


def cited_rows(anomaly, refs, now=0):
    index = evidence_index(anomaly.evidence, anomaly.resource, now)
    rows = []
    for ref in refs:
        rows.extend(row for row in index if row["reference"] == ref or row["reference"].startswith(str(ref) + "."))
    return rows


def invented_identities(anomaly, cause):
    blob = json.dumps({"resource": anomaly.resource, "evidence": anomaly.evidence}, default=str).lower()
    return [name for name in RESOURCE_IDENTITY.findall(str(cause)) if name.lower() not in blob]


def absence_only(rows):
    if not rows:
        return True
    for row in rows:
        value = row.get("value")
        ref = str(row.get("reference", ""))
        text = str(value).lower()
        if text in ABSENCE_VALUES or value is False:
            continue
        if ref.endswith(".reason") or ".unavailable" in ref or ref.endswith(".available"):
            continue
        if ref.endswith((".csi_driver", ".name", ".node", ".kind", ".namespace", ".uid")):
            continue
        return False
    return True


def unsupported_hypothesis(anomaly, hypothesis):
    cause = str(hypothesis.get("cause", ""))
    refs = hypothesis.get("evidence_refs") or []
    if not refs or any(not str(ref).startswith("evidence.") for ref in refs):
        return True
    if invented_identities(anomaly, cause):
        return True
    if CONFIRMED_LEAK.search(cause) and anomaly.evidence.get("leak_confirmed") is not True:
        return True
    rows = cited_rows(anomaly, refs)
    if UNSUPPORTED_ABSENCE_CAUSE.search(cause) and absence_only(rows):
        return True
    return False


def independent_causal_support(anomaly, hypothesis):
    refs = [str(ref) for ref in hypothesis.get("evidence_refs") or []]
    if anomaly.category in WORKLOAD_CATEGORIES:
        return any(token in ref for ref in refs for token in ("previous_termination", "waiting", "failure_signals", "explicit_exit", "previous_logs"))
    if anomaly.evidence.get("leak_confirmed") is True:
        return True
    if any(item.get("confirmed") for item in anomaly.evidence.get("context", {}).get("findings") or []):
        return True
    blob = json.dumps(cited_rows(anomaly, refs), default=str).lower()
    return "failedmount" in blob or "mountvolume" in blob


def promotable_hypothesis(anomaly, hypothesis):
    cause = str(hypothesis.get("cause", "")).lower()
    if any(token in cause for token in CONTRADICTION):
        return False
    if unsupported_hypothesis(anomaly, hypothesis):
        return False
    return independent_causal_support(anomaly, hypothesis)


def deterministic_finding(anomaly):
    context = anomaly.evidence.get("context", {})
    if anomaly.category in WORKLOAD_CATEGORIES:
        root = assess_failure(anomaly.evidence.get("kubernetes", {}))
        if root["confirmed"]:
            return {"category": root["category"], "confirmed": True, "confidence": root["confidence"], "statement": root["explanation"], "evidence_refs": root["evidence_refs"], "recommendation": root["recommendation"]}
    preferred = ("image_error", "oom_kill", "missing_configuration", "failed_probe", "failed_readiness_probe", "unmatched_scheduling_constraint", "insufficient_resources", "unschedulable", "no_ready_endpoints", "intentional_exit")
    confirmed = [finding for finding in context.get("findings", []) if finding.get("confirmed")]
    for category in preferred:
        match = next((finding for finding in confirmed if finding.get("category") == category), None)
        if match:
            return match
    platform = _platform_finding(anomaly)
    if platform:
        return platform
    return confirmed[0] if confirmed else None


def _platform_finding(anomaly):
    evidence = anomaly.evidence or {}
    statements = {
        "sqlserver_blocking": ("Blocking chains are present on the monitored SQL Server instance.", "Review the blocking session evidence with the database owner; do not kill sessions from Sentinel."),
        "sqlserver_deadlocks": ("Deadlock activity was recorded on the monitored SQL Server instance.", "Inspect deadlock frequency with the database owner; Sentinel does not change isolation or indexes."),
        "sqlserver_waits": ("Wait statistics show I/O or log pressure.", "Compare wait types with storage and log throughput before proposing capacity changes."),
        "sqlserver_pressure": ("CPU or memory pressure is high on the SQL Server instance.", "Confirm host pressure with the database owner before resizing."),
        "sqlserver_long_queries": ("Long-running queries are active.", "Identify the owning application with the database owner; SQL text is not collected."),
        "sqlserver_capacity": ("Database or transaction log capacity is high.", "Ask the database owner to review file and log capacity; Sentinel does not grow files."),
        "sqlserver_unavailable": ("The SQL Server availability check failed.", "Confirm listener, authentication and network path with the database owner."),
        "sqlserver_ag_health": ("An Availability Group replica is not healthy.", "Ask the database owner to inspect replica connectivity and synchronization; Sentinel does not fail over replicas."),
        "kafka_consumer_lag": ("Consumer lag is elevated.", "Inspect consumer group health with the application owner; offsets are not modified."),
        "kafka_consumer_availability": ("No consumers are available.", "Confirm consumer deployment health with the application owner."),
        "kafka_broker_health": ("One or more Kafka brokers are offline or unreported.", "Confirm broker membership with the Kafka owner; broker settings are not changed."),
        "kafka_partition_distribution": ("Partition distribution is skewed.", "Review partition assignment with the Kafka owner."),
        "kafka_under_replicated": ("Under-replicated partitions are present.", "Confirm replica health with the Kafka owner; allocation is not changed."),
        "kafka_throughput": ("Throughput dropped against the recent baseline.", "Compare producer and broker metrics with the application owner."),
        "kafka_missing_consumers": ("Topics are present and no consumer groups are available.", "Confirm expected consumers with the application owner."),
        "kafka_offline_partitions": ("Offline partitions are present.", "Confirm partition leadership with the Kafka owner; topics and offsets are not modified."),
        "kafka_unhealthy_consumers": ("One or more consumer groups are empty or unhealthy.", "Confirm consumer membership with the application owner; offsets are not modified."),
        "elasticsearch_cluster_health": ("Cluster health is degraded.", "Inspect unassigned shards with the search owner; allocation is not changed."),
        "elasticsearch_jvm": ("JVM heap pressure is high.", "Compare heap and query load with the search owner."),
        "elasticsearch_disk": ("Disk watermark pressure is high.", "Ask the search owner to review disk watermarks; indices are not deleted."),
        "elasticsearch_latency": ("Search or indexing latency is elevated.", "Compare latency with thread-pool and disk evidence."),
        "elasticsearch_thread_pool": ("Thread-pool saturation is present.", "Inspect rejected operations with the search owner."),
        "elasticsearch_gc": ("Garbage collection activity is elevated.", "Compare GC counts with heap pressure."),
        "elasticsearch_node_availability": ("One or more Elasticsearch nodes did not report stats.", "Confirm node membership with the search owner."),
        "elasticsearch_unavailable": ("Elasticsearch collection failed.", "Confirm the cluster URL, TLS and credentials with the search owner."),
        "elasticsearch_allocation": ("Shard allocation is relocating or initializing.", "Inspect allocation progress with the search owner; allocation rules are not changed."),
        "postgresql_unavailable": ("The PostgreSQL availability check failed.", "Confirm listener, authentication and network path with the database owner."),
        "postgresql_connections": ("PostgreSQL connection saturation is high.", "Ask the database owner to review connection pooling; Sentinel does not terminate sessions."),
        "postgresql_blocking": ("PostgreSQL blocking chains are present.", "Review the blocking session evidence with the database owner; do not terminate sessions from Sentinel."),
        "postgresql_long_transactions": ("Long-running PostgreSQL transactions are active.", "Identify the owning application with the database owner; SQL text is not collected."),
        "postgresql_deadlocks": ("PostgreSQL deadlocks were recorded.", "Inspect deadlock frequency with the database owner; Sentinel does not change isolation."),
        "postgresql_replication_lag": ("PostgreSQL replication lag is elevated.", "Confirm replica health with the database owner; failover is not executed."),
        "postgresql_checkpoint_pressure": ("Requested checkpoints indicate checkpoint pressure.", "Compare checkpoint and WAL evidence with the database owner."),
        "postgresql_xid_age": ("Transaction ID age is high.", "Ask the database owner to review vacuum freeze; Sentinel does not run VACUUM."),
        "postgresql_autovacuum": ("Autovacuum health is degraded.", "Ask the database owner to review autovacuum; Sentinel does not change autovacuum settings."),
        "postgresql_replication_slots": ("Inactive replication slots are present.", "Ask the database owner to review unused slots; slots are not dropped."),
        "tracing_error_spans": ("Error spans were observed in the queried traces.", "Inspect the external tracing platform with the service owner; Sentinel does not store traces."),
        "tracing_slow_spans": ("Slow spans were observed in the queried traces.", "Compare span duration with downstream latency evidence."),
        "tracing_unavailable": ("Tracing query failed.", "Confirm the Jaeger or Tempo query endpoint with the platform owner."),
    }
    if anomaly.category not in statements or not evidence:
        return None
    statement, recommendation = statements[anomaly.category]
    refs = [f"evidence.{key}" for key in list(evidence)[:4]]
    if not refs:
        return None
    return {"category": anomaly.category, "confirmed": True, "confidence": 0.86, "statement": statement, "evidence_refs": refs, "recommendation": recommendation}


def rca_report(anomaly, diagnosis, now):
    finding = deterministic_finding(anomaly)
    index = evidence_index(anomaly.evidence, anomaly.resource, now)
    allowed = {e["reference"] for e in index}
    supported = []
    for h in diagnosis.get("hypotheses", []):
        refs = h.get("evidence_refs", [])
        if refs and all(ref in allowed or any(e.startswith(ref+".") for e in allowed) for ref in refs) and promotable_hypothesis(anomaly, h):
            supported.append(h)
    if finding:
        status, confidence = "confirmed", min(finding.get("confidence", .9), 1)
        root = finding["statement"]
        references = finding.get("evidence_refs", [])
        remediation = [finding["recommendation"]]
    elif anomaly.category in {"telemetry_gap", "collection_failure"}:
        status, confidence = "insufficient_evidence", .3
        root, references = "Telemetry is missing or stale; no independent infrastructure failure is established by this evidence.", []
        remediation = diagnosis.get("remediation_recommendations", [])
    elif supported and max(h.get("confidence", 0) for h in supported) >= .5:
        probable = max(supported, key=lambda h:h.get("confidence", 0))
        status, confidence = "probable", min(.8, probable["confidence"])
        root, references = probable["cause"], probable["evidence_refs"]
        remediation = diagnosis.get("remediation_recommendations", [])
    else:
        status, confidence = "insufficient_evidence", .3
        root = "The observed anomaly is established; its initiating cause is not established by the available evidence."
        references = []
        remediation = diagnosis.get("remediation_recommendations", [])
    supporting = [row for row in index if row["reference"] in references or any(row["reference"].startswith(r+".") for r in references)]
    missing = copy.deepcopy(anomaly.evidence.get("context", {}).get("unavailable", []))
    context = anomaly.evidence.get("kubernetes", {})
    metrics = anomaly.evidence.get("failure_metrics")
    if metrics is not None and not metrics.get("available"):
        missing.append({"operation": "failure_window_cpu_memory", "reason": metrics.get("reason", "no_time_aligned_samples")})
    for name, metric in anomaly.evidence.get("context", {}).get("metrics", {}).items():
        if metric.get("available") is False:
            missing.append({"operation": "metric:"+name, "reason": metric.get("reason", "unavailable_or_unmapped")})
    if context.get("previous_logs", {}).get("status") != "collected" and anomaly.category in WORKLOAD_CATEGORIES:
        missing.append({"operation": "previous_logs", "reason": context.get("previous_logs", {}).get("status", "not_available")})
    verification = {
        "crashloop": ["Observe two subsequent five-minute scans with stable restart count, a Ready container and no repeat of the recorded termination cause."],
        "deployment": ["Verify available replicas reach desired replicas and the relevant rollout condition becomes healthy."],
        "network": ["Verify expected EndpointSlices report ready backends and route references resolve; perform a separately permitted path test before claiming end-to-end connectivity."],
        "storage": ["Verify the claim is Bound, mount-failure events stop and filesystem capacity remains sufficient."],
        "memory": ["Verify no new OOM termination and compare working-set trend with limits across subsequent scans."],
        "cpu": ["Verify CPU/throttling return within the observed historical envelope and any available latency/error signals improve."],
        "dependency": ["Verify dependency endpoint readiness, application errors and available database saturation measurements after the approved corrective action."],
        "node": ["Verify the observed Node/Pod scheduling conditions recover; missing telemetry alone is not recovery."],
        "sqlserver": ["Verify blocking, waits, capacity and availability measurements recover on a subsequent bounded collection."],
        "kafka": ["Verify broker membership, consumer lag and under-replicated partitions recover without offset or topic changes."],
        "elasticsearch": ["Verify cluster health, shard allocation, heap and disk measurements recover without index or allocation changes."],
    }.get(scenario_for(anomaly), ["Verify fresh telemetry coverage and resource lifecycle before closing the incident."])
    related = anomaly.evidence.get("context", {}).get("graph", {}).get("nodes", [])
    affected = [anomaly.resource]+[item["resource"] for item in anomaly.evidence.get("context", {}).get("related_failures", [])]
    return {"schema_version": "0.2.0", "incident_summary": anomaly.summary, "affected_resources": affected, "related_resources": [node["resource"] for node in related[:20]],
            "observed_impact": diagnosis.get("impact", anomaly.summary), "most_likely_root_cause": root,
            "supporting_evidence": supporting[:40], "alternative_hypotheses": diagnosis.get("alternatives", []),
            "root_cause_confidence": confidence, "diagnosis_status": status, "confirmed": status == "confirmed",
            "missing_evidence": missing, "uncertainty": diagnosis.get("uncertainty", anomaly.uncertainty),
            "recommended_diagnostic_actions": diagnosis.get("investigation_steps", []), "recommended_remediation": remediation,
            "verification_steps": verification, "observed_at": now, "scenario": scenario_for(anomaly),
            "connectivity_tests_performed": False, "executed_actions": [],
            "symptoms": [anomaly.summary],
            "contributing_factors": [finding["statement"] for finding in anomaly.evidence.get("context", {}).get("findings", []) if finding.get("statement") and finding.get("statement") != root][:5],
            "underlying_cause": root if status != "insufficient_evidence" else None}


def attach_report(anomaly, diagnosis, now):
    output = copy.deepcopy(diagnosis)
    output["rca"] = rca_report(anomaly, output, now)
    output["context_version"] = "0.2.0"
    return output


def scenario_actions(anomaly):
    scene = scenario_for(anomaly)
    target = "/".join(str(anomaly.resource.get(k)) for k in ("namespace", "pod", "deployment", "service", "node", "instance") if anomaly.resource.get(k)) or "the affected resource"
    actions = {
        "cpu": ("Compare failure-window CPU, configured requests/limits, throttling and the cached baseline for ", "Capture a workload profile and identify the measured hot path before proposing capacity or application changes."),
        "memory": ("Compare working-set slope, observed limit, restart boundaries and any recorded OOM reason for ", "Confirm allocation retention or a recorded OOM cause before proposing an application/cache or sizing correction; growth alone does not establish a leak."),
        "deployment": ("Inspect desired/available replicas, owned ReplicaSets, template revisions and selected Pod readiness for ", "Correct only the blocking configuration/application issue supported by the owned Pod evidence; rollout history alone does not justify rollback."),
        "network": ("Compare the selector, named targetPort, ready EndpointSlices and referenced routes for ", "Reconcile only a demonstrated selector/port/backend-reference defect with the workload owner; no policy/path fault is established without additional evidence."),
        "storage": ("Inspect the specific claim/PV/class, mount events and available filesystem/volume health for ", "Have the storage owner diagnose the recorded binding/mount/capacity condition before any volume lifecycle or capacity change."),
        "dependency": ("Compare the explicit dependency Service references, ready backends, aligned application errors and available PG saturation for ", "Confirm which dependency is failing before changing the application or dependency configuration; do not infer network-policy or DNS failure from a timeout alone."),
        "node": ("Inspect authoritative node/scheduling conditions, requests and allocatable capacity for ", "Resolve the evidence-confirmed scheduling or node condition through the owner; collector restarts are not justified by missing telemetry."),
        "sqlserver": ("Compare blocking, waits, capacity and availability evidence for ", "Ask the database owner to diagnose the recorded SQL Server condition; Sentinel does not execute corrective SQL."),
        "kafka": ("Compare broker, consumer-group and partition evidence for ", "Ask the Kafka owner to diagnose the recorded condition; topics, offsets and broker settings are not modified."),
        "elasticsearch": ("Compare cluster health, shard, JVM, disk and thread-pool evidence for ", "Ask the search owner to diagnose the recorded condition; indices and allocation rules are not modified."),
    }
    step, recommendation = actions.get(scene, ("Compare current resource identity, lifecycle and fresh telemetry coverage for ", "Collect the missing evidence before proposing an infrastructure change."))
    return [step+target+"."], [recommendation]
