"""Evidence correlation, never shell evaluation or infrastructure mutation."""
import hashlib
import json
import math
import re
from datetime import datetime

WORKLOAD_CATEGORIES = frozenset({"pod_error", "pod_restarts", "oom_killed", "pod_not_ready", "container_creating"})
EVIDENCE_VERSION = 2


def timestamp(value):
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() if value else None
    except (ValueError, TypeError, AttributeError):
        return None


def explicit_exit_one(command, args):
    """Recognize only a narrow, straight-line shell program ending in exit 1.

    Quoted echo text, conditional branches, pipelines, substitutions, wrappers
    and image-default entrypoints are not execution evidence.
    """
    if not command:
        return False
    argv = command + args
    if argv[0].rsplit("/", 1)[-1] not in {"sh", "bash", "dash", "ash"} or len(argv) != 3 or argv[1] != "-c":
        return False
    script = argv[2]
    if any(symbol in script for symbol in ("$", "`", "{", "}", "(", ")")) or len(script) > 8192:
        return False
    # Preserve quoting in the grammar. A quote-stripping token parser would
    # confuse `echo ';' exit 1` with an actual shell command separator.
    word = r'''(?:'[^']*'|"[^"$`]*"|[^ \t\r\n;|&<>(){}$`\\'"#]+)'''
    prefix = rf"(?:echo|printf|true|:)(?:[ \t]+{word})*[ \t]*(?:;|\n)[ \t]*"
    return bool(re.fullmatch(rf"[ \t]*(?:{prefix})*exit[ \t]+1[ \t]*;?[ \t]*(?:#[^\n]*)?[ \t\n]*", script))


def failure_metrics(collection, resource, context, now):
    selected = context.get("container", {})
    name = selected.get("name") or resource.get("container")
    identity = {"namespace": resource.get("namespace"), "pod": resource.get("pod"), "container": name}
    if not all(identity.values()):
        return {"available": False, "reason": "container_identity_unknown"}
    def matches(row):
        return all(row.labels.get(k) == v for k, v in identity.items())
    pod_uid = context.get("pod_uid")
    identities = [r for r in collection.series.get("identity", []) if matches(r) and any(now-600 <= t <= now for t, _ in r.points)]
    known_uids = {r.labels.get("uid") for r in identities if r.labels.get("uid")}
    if known_uids and pod_uid and pod_uid not in known_uids:
        return {"available": False, "reason": "pod_uid_mismatch"}
    finish = timestamp(selected.get("previous_termination", {}).get("finished_at"))
    anchor = finish if finish is not None and finish <= now else now
    created = timestamp(context.get("pod_created_at")) or 0
    start, end = max(created, anchor-900), min(now, anchor+300)
    result = {"available": False, "window_start": start, "window_end": end, "failure_time_known": finish is not None, "pod_identity_verified": bool(known_uids and pod_uid in known_uids)}
    for category in ("cpu", "memory", "cpu_limit", "memory_limit"):
        points = [(t,v) for row in collection.series.get(category, []) if matches(row) for t,v in row.points if start <= t <= end and math.isfinite(v)]
        points.sort()
        if points:
            result[category] = {"samples": len(points), "observed_start": points[0][0], "observed_end": points[-1][0], "latest": points[-1][1], "peak": max(v for _,v in points), "gaps": any(b[0]-a[0] > 600 for a,b in zip(points, points[1:]))}
            if category in {"cpu", "memory"}:
                result["available"] = True
    return result


def assess_failure(context):
    container = context.get("container", {})
    waiting = container.get("waiting", {})
    previous = container.get("previous_termination", {})
    signals = context.get("failure_signals", {})
    logs = context.get("previous_logs", {}).get("signals", {})
    code = previous.get("exit_code")
    reason = previous.get("reason")
    evidence_refs = []
    category, confirmed, confidence = "unknown", False, .3
    explanation = "Available evidence does not establish why the container is failing."
    recommendation = "Inspect the selected container's status, sanitized startup configuration, timestamped events and permitted previous logs before changing the workload."
    if reason == "OOMKilled":
        category, confirmed, confidence = "oom_kill", True, .95
        explanation = "Kubernetes records the previous container termination as OOMKilled."
        evidence_refs = ["evidence.kubernetes.container.previous_termination.reason"]
        recommendation = "Investigate allocation growth and compare failure-window working set with the configured limit. Determine the cause before changing memory sizing."
    elif container.get("startup", {}).get("explicit_exit_1") is True and code == 1:
        category, confirmed, confidence = "intentional_exit", True, .99
        explanation = "The container is deliberately terminating with exit code 1 because its startup command explicitly executes exit 1."
        evidence_refs = ["evidence.kubernetes.container.startup.explicit_exit_1", "evidence.kubernetes.container.previous_termination.exit_code"]
        recommendation = "Remove the deliberate failure from the workload command or remove the test workload after validation."
    elif waiting.get("reason") in {"ErrImagePull", "ImagePullBackOff", "InvalidImageName"} or signals.get("image_error"):
        category, confirmed, confidence = "image_error", True, .9
        explanation = "The current waiting state or a container-scoped event reports an image pull or image reference error."
        evidence_refs = ["evidence.kubernetes.container.waiting.reason"] if waiting.get("reason") in {"ErrImagePull", "ImagePullBackOff", "InvalidImageName"} else ["evidence.kubernetes.failure_signals.image_error"]
        recommendation = "Verify the observed image reference, its availability and the workload's approved image-pull configuration. Do not expose pull credentials."
    elif signals.get("missing_configuration"):
        category, confirmed, confidence = "missing_configuration", True, .9
        explanation = "The selected container's waiting message or a matching event explicitly reports missing required configuration."
        evidence_refs = ["evidence.kubernetes.failure_signals.missing_configuration"]
        recommendation = "Have the workload owner verify the referenced configuration object/key and required mount or environment references; do not disclose secret contents."
    elif signals.get("probe_caused_termination"):
        category, confirmed, confidence = "failed_probe", True, .9
        explanation = "A matching kubelet event explicitly attributes the container restart to its configured liveness or startup probe."
        evidence_refs = ["evidence.kubernetes.failure_signals.probe_caused_termination"]
        recommendation = "Compare the failed probe's observed response with the configured check and actual application startup/health behavior before proposing a probe adjustment."
    elif code is not None and code != 0 and any(logs.get(k, 0) > 0 for k in ("connection_refused", "dns_failure", "timeout")):
        category, confidence = "dependency_failure", .65
        explanation = f"The previous container exited with code {code}; permitted previous logs contain dependency-connection failure signals. Their causal role remains unconfirmed."
        evidence_refs = ["evidence.kubernetes.container.previous_termination.exit_code", "evidence.kubernetes.previous_logs.signals"]
        recommendation = "Verify the reported dependency's availability and the application's connection configuration using read-only checks; confirm causality before changing infrastructure."
    elif code is not None:
        category, confidence = "application_exit", .8
        explanation = f"The previous container exited with code {code}. The exit code alone does not establish an OOM, probe or dependency cause."
        evidence_refs = ["evidence.kubernetes.container.previous_termination.exit_code"]
        recommendation = "Inspect application error handling and sanitized previous logs when permitted, and compare them with the exact startup command and failure timestamp."
    signature = {"pod_uid": context.get("pod_uid"), "container": {k:container.get(k) for k in ("name", "image", "command", "args", "startup", "probes")}, "waiting_reason": waiting.get("reason"), "termination": {"reason": reason, "exit_code": code}, "signals": signals, "log_signals": logs}
    facts_hash = hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()
    return {"category": category, "confirmed": confirmed, "confidence": confidence, "explanation": explanation, "evidence_refs": evidence_refs,
            "recommendation": recommendation, "facts_hash": facts_hash, "evidence_version": EVIDENCE_VERSION}


def failure_diagnosis(anomaly, reason="evidence_correlated"):
    assessment = assess_failure(anomaly.evidence.get("kubernetes", {}))
    return {"source": "deterministic", "status": "evidence_backed" if assessment["confirmed"] else reason,
            "impact": assessment["explanation"], "root_cause": assessment,
            "hypotheses": [{"cause": assessment["explanation"], "evidence_refs": assessment["evidence_refs"], "confidence": assessment["confidence"]}] if assessment["evidence_refs"] else [],
            "alternatives": [] if assessment["confirmed"] else ["The initiating application failure is not yet established."],
            "investigation_steps": ["Review the selected container's waiting/termination state, startup command, scoped events and failure-window CPU/memory evidence."],
            "remediation_recommendations": [assessment["recommendation"]],
            "uncertainty": "The recorded exit mechanism is established; unrelated conditions are not claimed as causes." if assessment["confirmed"] else "Cause beyond the observed signals is uncertain; missing evidence is not a negative finding.",
            "evidence_version": EVIDENCE_VERSION, "facts_hash": assessment["facts_hash"], "executed_actions": []}
