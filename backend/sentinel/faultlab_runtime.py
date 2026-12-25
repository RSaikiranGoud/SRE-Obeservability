"""Independent fault-lab runtime deadline and cleanup planning.

This module never talks to the cluster unless an approved caller supplies a
read-only or delete function. Default operation is a dry-run plan.
"""
from __future__ import annotations

MAX_RUNTIME_SECONDS = 1800
NAMESPACE = "sentinel-fault-lab"


class ScenarioDeadline:
    def __init__(self, scenario, started_at, limit=MAX_RUNTIME_SECONDS):
        self.scenario = scenario
        self.started_at = float(started_at)
        self.limit = int(limit)
        self.cleaned = False

    def elapsed(self, now):
        return max(0.0, float(now) - self.started_at)

    def overdue(self, now):
        return self.elapsed(now) > self.limit

    def remaining(self, now):
        return max(0.0, self.limit - self.elapsed(now))


def cleanup_plan(scenario, workloads):
    names = [item for item in workloads if item]
    return {
        "namespace": NAMESPACE,
        "scenario": scenario,
        "dry_run": True,
        "delete_workloads": names,
        "preserve": ["ResourceQuota", "LimitRange", "NetworkPolicy", "PodSecurity"],
        "delete_namespace": False,
    }


def enforce(deadline, now, workloads, delete_workload=None):
    """Return the cleanup plan when overdue. Execute deletes only if a deleter is supplied."""
    plan = cleanup_plan(deadline.scenario, workloads)
    plan["elapsed_seconds"] = deadline.elapsed(now)
    plan["overdue"] = deadline.overdue(now)
    plan["remaining_seconds"] = deadline.remaining(now)
    if not plan["overdue"]:
        plan["action"] = "continue"
        return plan
    plan["action"] = "cleanup"
    if delete_workload is None:
        plan["dry_run"] = True
        return plan
    deleted = []
    for name in plan["delete_workloads"]:
        delete_workload(name)
        deleted.append(name)
    deadline.cleaned = True
    plan["dry_run"] = False
    plan["deleted"] = deleted
    return plan
