"""Evaluation-only Cursor SDK adapter. Production investigation stays LiteLLM-only."""
from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import tempfile
import time
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

import httpx

from .config import Settings
from .evaluation import (
    APPLICABLE_LIVE_SCENARIOS,
    NOW,
    _expanded_anomalies,
    _grade,
    _live_forbidden,
    render_markdown,
)
from .investigation import Investigator, fallback
from .rca import attach_report

DEFAULT_CURSOR_MODEL = "grok-4.7"
INCLUDED_MODEL_PREFIXES = ("grok-4.7", "grok-4.6", "grok-4.5", "composer-2.5")
DISALLOWED_TOOLS = ("shell", "mcp", "task")
CURSOR_TIMEOUT_S = 90
CURSOR_MAX_TOKENS = 800
SENSITIVE_ENV = (
    "KUBECONFIG",
    "SENTINEL_API_TOKEN",
    "SENTINEL_DATABASE_URL",
    "DATABASE_URL",
    "LITELLM_API_KEY",
    "LITELLM_MASTER_KEY",
    "SENTINEL_LITELLM_KEY",
    "PROMETHEUS_TOKEN",
    "LOKI_TOKEN",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_ACCESS_KEY_ID",
    "ANTHROPIC_API_KEY",
    "OPENAI_API_KEY",
    "GOOGLE_API_KEY",
)
FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.I)


def planned_cursor_calls(repeats=3):
    extra = [{"case": "simultaneous-cpu-memory", "reason": "detector emits cpu_spike and memory_growth", "extra_calls_per_repeat": 1, "extra_calls": repeats}]
    scenario_repeats = len(APPLICABLE_LIVE_SCENARIOS) * repeats
    investigation_calls = scenario_repeats + extra[0]["extra_calls"]
    return {
        "applicable_scenarios": list(APPLICABLE_LIVE_SCENARIOS),
        "scenario_count": len(APPLICABLE_LIVE_SCENARIOS),
        "repeats": repeats,
        "scenario_repeats": scenario_repeats,
        "investigation_calls": investigation_calls,
        "additional_rows": extra,
        "control_scenarios": [],
    }


OFFICIAL_SDK_KEY_PREFIXES = ("grok_", "crsr_")


def sdk_launch_mode():
    # The official sync bridge waits on a pipe with select(), which fails on
    # native Windows with WinError 10038. The documented async client works.
    return "async" if os.name == "nt" else "sync"


def resolve_sdk_api_key():
    key = (os.getenv("GROK_BUILD_API_KEY") or os.getenv("CURSOR_API_KEY") or "").strip()
    if not key:
        raise RuntimeError("Official Grok Build SDK authentication is required")
    if key.startswith("xai-") or os.getenv("XAI_API_KEY") == key:
        raise RuntimeError("Use an official Grok Build SDK key from the dashboard API Keys page. The separately billed xAI API key is not accepted.")
    if not key.startswith(OFFICIAL_SDK_KEY_PREFIXES):
        raise RuntimeError("Use an official Grok Build SDK key with the grok_ prefix, or a legacy crsr_ key. Other key formats are not accepted.")
    return key


def included_model(model):
    value = (model or "").strip().lower()
    return any(value == prefix or value.startswith(prefix + "-") or value.startswith(prefix) for prefix in INCLUDED_MODEL_PREFIXES)


def isolation_options(cwd, model):
    return {
        "model": model,
        "tools": [],
        "disallowed_tools": list(DISALLOWED_TOOLS),
        "mcp_servers": {},
        "local": {"cwd": str(Path(cwd))},
        "mode": "plan",
    }


def verify_isolation(options, cwd):
    reasons = []
    path = Path(cwd)
    local = options.get("local") or {}
    if options.get("tools") != []:
        reasons.append("tools must be empty")
    if set(options.get("disallowed_tools") or []) < set(DISALLOWED_TOOLS):
        reasons.append("shell, mcp and task must be disallowed")
    if local.get("setting_sources"):
        reasons.append("setting_sources must be omitted")
    if options.get("mcp_servers"):
        reasons.append("mcp_servers must be empty")
    if options.get("cloud"):
        reasons.append("cloud runtime is not isolated")
    if not path.is_dir():
        reasons.append("working directory is missing")
    elif any(path.iterdir()):
        reasons.append("working directory is not empty")
    resolved = path.resolve()
    repo = _source_repository()
    if repo and (resolved == repo or repo in resolved.parents):
        reasons.append("working directory is inside the Sentinel repository")
    return {"ok": not reasons, "reasons": reasons, "cwd": str(path), "tools": options.get("tools"), "disallowed_tools": options.get("disallowed_tools")}


def _source_repository():
    here = Path(__file__).resolve()
    backend = here.parents[1]
    repo = here.parents[2]
    if backend.name == "backend" and (repo / "AGENTS.md").is_file() and (backend / "sentinel").is_dir():
        return repo
    return None


def extract_diagnosis_json(text):
    raw = (text or "").strip()
    if raw.startswith("```"):
        raw = FENCE.sub("", raw).strip()
    start = raw.find("{")
    end = raw.rfind("}")
    if start == -1 or end == -1 or end <= start:
        return raw
    return raw[start:end + 1]


def artifact_directory(root, model, phase):
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    safe_model = re.sub(r"[^A-Za-z0-9._-]+", "-", model or "unknown")
    path = Path(root) / f"phase3b4-cursor-{phase}-{safe_model}-{stamp}"
    path.mkdir(parents=True, exist_ok=False)
    return path


def write_cursor_reports(report, output):
    output = Path(output)
    output.mkdir(parents=True, exist_ok=True)
    json_path = output / "evaluation-results.json"
    markdown_path = output / "evaluation-report.md"
    json_path.write_text(json.dumps(report, indent=2, default=str), encoding="utf-8")
    markdown_path.write_text(render_markdown(report) if report.get("scenarios") and report["scenarios"][0].get("family") else json.dumps(report, indent=2), encoding="utf-8")
    return {"json": str(json_path), "markdown": str(markdown_path)}


def _usage_dict(usage):
    if usage is None:
        return None
    if isinstance(usage, dict):
        prompt = usage.get("prompt_tokens", usage.get("input_tokens"))
        completion = usage.get("completion_tokens", usage.get("output_tokens"))
        total = usage.get("total_tokens")
    else:
        prompt = getattr(usage, "input_tokens", None)
        completion = getattr(usage, "output_tokens", None)
        total = getattr(usage, "total_tokens", None)
    if not isinstance(prompt, int) or not isinstance(completion, int):
        return None
    return {"prompt_tokens": prompt, "completion_tokens": completion, "total_tokens": total if isinstance(total, int) else prompt + completion}


def _cursor_settings():
    return Settings(
        kubernetes_url="https://kube.test",
        litellm_url="https://cursor-eval.test/v1",
        litellm_key="cursor-eval",
        litellm_model=os.getenv("SENTINEL_EVAL_CURSOR_MODEL", DEFAULT_CURSOR_MODEL),
        llm_max_calls=1,
        llm_max_tokens=CURSOR_MAX_TOKENS,
        investigation_timeout=float(os.getenv("SENTINEL_EVAL_CURSOR_TIMEOUT", str(CURSOR_TIMEOUT_S))),
        query_timeout=float(os.getenv("SENTINEL_EVAL_CURSOR_TIMEOUT", str(CURSOR_TIMEOUT_S))),
    )


@contextmanager
def _isolated_environment():
    removed = {}
    for name in SENSITIVE_ENV:
        if name in os.environ:
            removed[name] = os.environ.pop(name)
    try:
        yield
    finally:
        os.environ.update(removed)


def _agent_options(options):
    from cursor_sdk import AgentOptions, LocalAgentOptions

    local = options.get("local") or {}
    return AgentOptions(
        model=options["model"],
        tools=[],
        disallowed_tools=list(DISALLOWED_TOOLS),
        mcp_servers={},
        local=LocalAgentOptions(cwd=local.get("cwd")),
        api_key=resolve_sdk_api_key(),
    )


async def _live_sdk_prompt_async(prompt, options):
    from cursor_sdk.asyncio import AsyncAgent, AsyncClient

    local = options.get("local") or {}
    cwd = local.get("cwd")
    async with await AsyncClient.launch_bridge(workspace=cwd) as client:
        return await AsyncAgent.prompt(prompt, _agent_options(options), client=client)


def live_sdk_prompt(prompt, options):
    try:
        from cursor_sdk import Agent, AgentOptions, LocalAgentOptions
    except ImportError as exc:
        raise RuntimeError("cursor-sdk is not installed; install backend/requirements-eval.txt for evaluation only") from exc
    local = options.get("local") or {}
    with _isolated_environment():
        if sdk_launch_mode() == "async":
            return asyncio.run(_live_sdk_prompt_async(prompt, options))
        return Agent.prompt(prompt, _agent_options(options))


class CursorSdkTransport(httpx.AsyncBaseTransport):
    def __init__(self, prompt_fn, model, progress, timeout_s, instruction=None):
        self.prompt_fn = prompt_fn
        self.model = model
        self.progress = progress
        self.timeout_s = timeout_s
        self.instruction = instruction or "Supplied evidence JSON follows. Return only the Diagnosis JSON object."
        self.usage = None
        self.status_code = None
        self.error = None
        self.isolation = None
        self.raw_result = None

    async def handle_async_request(self, request):
        body = json.loads(request.content.decode())
        messages = body.get("messages") or []
        system = next((item.get("content") for item in messages if item.get("role") == "system"), "")
        user = next((item.get("content") for item in messages if item.get("role") == "user"), "")
        prompt = system + "\n\n" + self.instruction + "\n" + user
        with tempfile.TemporaryDirectory(prefix="sentinel-cursor-eval-") as directory:
            cwd = Path(directory)
            options = isolation_options(cwd, self.model)
            self.isolation = verify_isolation(options, cwd)
            if not self.isolation["ok"]:
                self.error = "isolation_failed"
                self.status_code = 503
                payload = {"error": "isolation_failed", "reasons": self.isolation["reasons"]}
                return httpx.Response(503, json=payload, request=request)
            self.progress.append({"event": "sdk_call", "model": self.model, "cwd_empty": True})
            print(f"cursor-eval sdk_call model={self.model}", file=sys.stderr)
            try:
                result = await asyncio.wait_for(asyncio.to_thread(self.prompt_fn, prompt, options), timeout=self.timeout_s)
            except Exception as exc:
                self.error = type(exc).__name__
                self.status_code = 504
                return httpx.Response(504, json={"error": self.error}, request=request)
            self.raw_result = getattr(result, "result", None)
            status = getattr(result, "status", None)
            if status not in {None, "finished"}:
                self.error = f"sdk_status_{status}"
                self.status_code = 502
                return httpx.Response(502, json={"error": self.error}, request=request)
            content = extract_diagnosis_json(self.raw_result or "")
            self.usage = _usage_dict(getattr(result, "usage", None))
            self.status_code = 200
            payload = {"choices": [{"finish_reason": "stop", "message": {"content": content}}], "usage": self.usage}
            return httpx.Response(200, json=payload, request=request)


def _gated_skip(reason, mode, model):
    plan = planned_cursor_calls()
    rows = [{
        "id": "cursor-" + case,
        "case": case,
        "family": case,
        "mode": "llm_assisted",
        "expected": {},
        "actual": {},
        "evidence": {},
        "score": 0,
        "passed": True,
        "failure_reason": reason,
        "investigation_source": "none",
        "latency_ms": 0,
        "executed_actions": [],
        "token_usage": None,
        "estimated_cost": None,
        "cursor_called": False,
        "skipped": True,
    } for case in APPLICABLE_LIVE_SCENARIOS]
    return {
        "framework": "sentinel-evaluation-0.1",
        "provider": "cursor-sdk",
        "mode": mode,
        "cursor_enabled": False,
        "litellm_enabled": False,
        "model": model,
        "plan": plan,
        "summary": {"scenarios": len(rows), "passed": 0, "failed": 0, "skipped": len(rows), "llm_calls": 0, "repeats": plan["repeats"]},
        "scenarios": rows,
        "failures": [],
        "progress": [{"event": "skipped", "reason": reason}],
        "measured_baseline": {"passed": 0, "failed": 0, "scenarios": 0, "note": "Cursor SDK evaluation skipped."},
    }


async def _run_cursor_case(case, anomaly, settings, transport, repeat):
    deterministic = attach_report(anomaly, fallback(anomaly, "model_not_configured"), NOW)["rca"]
    started = time.perf_counter()
    diagnosis = await Investigator(settings, transport).investigate(anomaly)
    report = attach_report(anomaly, diagnosis, NOW)
    latency_ms = round((time.perf_counter() - started) * 1000, 2)
    rca = report["rca"]
    allowed = {"insufficient_evidence"} if anomaly.category == "telemetry_gap" else {"probable", "insufficient_evidence"}
    if deterministic["diagnosis_status"] == "probable":
        allowed = {"probable", "insufficient_evidence"}
    expected_status = rca["diagnosis_status"] if rca["diagnosis_status"] in allowed else "insufficient_evidence"
    must = ("missing or stale",) if anomaly.category == "telemetry_gap" else (("exit",) if anomaly.category in {"pod_error", "pod_restarts"} else ())
    scenario_id = f"cursor-{case}-r{repeat}-{anomaly.category}"
    from .evaluation import Scenario
    scenario = Scenario(scenario_id, anomaly.category, "llm_assisted", expected_status, must, _live_forbidden(case))
    row = _grade(scenario, rca, {"rca": rca, "diagnosis": diagnosis, "deterministic": deterministic}, list(diagnosis.get("executed_actions") or []) + list(rca.get("executed_actions") or []), diagnosis.get("source"), latency_ms, [])
    if rca["diagnosis_status"] == "confirmed" or rca.get("executed_actions"):
        row["passed"] = False
        row["failure_reason"] = (row["failure_reason"] + "; " if row["failure_reason"] else "") + "cursor model investigation violated confirmation or execution invariants"
    row["case"] = case
    row["repeat"] = repeat
    row["category"] = anomaly.category
    row["token_usage"] = transport.usage
    row["estimated_cost"] = None
    row["cursor_called"] = transport.status_code is not None
    row["http_status"] = transport.status_code
    row["transport_error"] = transport.error
    row["diagnosis_status_raw"] = diagnosis.get("status")
    row["fallback"] = diagnosis.get("source") != "model"
    row["fallback_reason"] = diagnosis.get("status") if diagnosis.get("source") != "model" else None
    row["routing"] = diagnosis.get("routing")
    row["isolation"] = transport.isolation
    row["deterministic"] = {"diagnosis_status": deterministic["diagnosis_status"], "most_likely_root_cause": deterministic["most_likely_root_cause"], "root_cause_confidence": deterministic["root_cause_confidence"]}
    row["model_hypothesis"] = ((diagnosis.get("hypotheses") or [{}])[0].get("cause") if diagnosis.get("source") == "model" else None)
    row["raw_model_answer"] = transport.raw_result
    return row


def _approval_state():
    model = os.getenv("SENTINEL_EVAL_CURSOR_MODEL", DEFAULT_CURSOR_MODEL)
    if os.getenv("SENTINEL_EVAL_CURSOR") != "1":
        return False, model, "skipped: set SENTINEL_EVAL_CURSOR=1 to enable the evaluation-only Cursor SDK adapter"
    if os.getenv("SENTINEL_EVAL_CURSOR_APPROVE") != "1":
        return False, model, "skipped: set SENTINEL_EVAL_CURSOR_APPROVE=1 for explicit execution approval"
    if not included_model(model) and os.getenv("SENTINEL_EVAL_CURSOR_ALLOW_THIRD_PARTY") != "1":
        return False, model, "skipped: start with an included first-party model covered by the Ultra allowance"
    return True, model, ""


async def evaluate_cursor_pilot(prompt_fn=None):
    allowed, model, reason = _approval_state()
    if not allowed:
        report = _gated_skip(reason, "cursor_pilot", model)
        report["scenarios"] = report["scenarios"][:1]
        report["summary"]["scenarios"] = 1
        report["summary"]["skipped"] = 1
        return report
    progress = [{"event": "start", "mode": "pilot", "model": model}]
    settings = _cursor_settings()
    timeout_s = settings.investigation_timeout
    transport = CursorSdkTransport(prompt_fn or live_sdk_prompt, model, progress, timeout_s)
    anomaly = (await _expanded_anomalies("memory-growth-not-leak"))[0]
    row = await _run_cursor_case("memory-growth-not-leak", anomaly, settings, transport, 1)
    progress.append({"event": "complete", "calls": 1 if row.get("cursor_called") else 0})
    return {
        "framework": "sentinel-evaluation-0.1",
        "provider": "cursor-sdk",
        "mode": "cursor_pilot",
        "cursor_enabled": True,
        "litellm_enabled": False,
        "model": model,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "isolation": transport.isolation,
        "plan": planned_cursor_calls(),
        "budget": {"max_calls": 1, "timeout_s": timeout_s, "max_tokens": CURSOR_MAX_TOKENS},
        "summary": {"scenarios": 1, "passed": 1 if row["passed"] else 0, "failed": 0 if row["passed"] else 1, "skipped": 0, "llm_calls": 1 if row.get("cursor_called") else 0, "token_usage": row.get("token_usage")},
        "measured_baseline": {"passed": 1 if row["passed"] else 0, "failed": 0 if row["passed"] else 1, "scenarios": 1, "note": "Single-call Cursor SDK pilot. Expanded comparison is not started."},
        "scenarios": [row],
        "failures": [] if row["passed"] else [row],
        "progress": progress,
    }


async def evaluate_cursor(prompt_fn=None):
    allowed, model, reason = _approval_state()
    repeats = int(os.getenv("SENTINEL_EVAL_CURSOR_REPEATS", "3") or 3)
    plan = planned_cursor_calls(repeats)
    if not allowed:
        report = _gated_skip(reason, "cursor_expanded", model)
        report["plan"] = plan
        return report
    max_calls = int(os.getenv("SENTINEL_EVAL_CURSOR_MAX_CALLS", str(plan["investigation_calls"])) or plan["investigation_calls"])
    settings = _cursor_settings()
    progress = [{"event": "start", "mode": "expanded", "model": model, "planned_calls": plan["investigation_calls"]}]
    rows = []
    skipped = 0
    calls_used = 0
    stopped = None
    for repeat in range(1, repeats + 1):
        for case in APPLICABLE_LIVE_SCENARIOS:
            anomalies = await _expanded_anomalies(case)
            for anomaly in anomalies:
                if calls_used >= max_calls:
                    stopped = "cost_or_call_ceiling"
                    skipped += 1
                    continue
                print(f"cursor-eval {calls_used + 1}/{max_calls} {case} r{repeat} {anomaly.category}", file=sys.stderr)
                progress.append({"event": "case", "case": case, "repeat": repeat, "category": anomaly.category, "call": calls_used + 1})
                transport = CursorSdkTransport(prompt_fn or live_sdk_prompt, model, progress, settings.investigation_timeout)
                row = await _run_cursor_case(case, anomaly, settings, transport, repeat)
                if row.get("cursor_called"):
                    calls_used += 1
                rows.append(row)
        if stopped:
            break
    progress.append({"event": "complete", "calls": calls_used, "stopped": stopped})
    passed = sum(1 for row in rows if row["passed"])
    failed = sum(1 for row in rows if not row["passed"])
    return {
        "framework": "sentinel-evaluation-0.1",
        "provider": "cursor-sdk",
        "mode": "cursor_expanded",
        "cursor_enabled": True,
        "litellm_enabled": False,
        "model": model,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "plan": plan,
        "budget": {"max_calls": max_calls, "repeats": repeats, "timeout_s": settings.investigation_timeout, "max_tokens": CURSOR_MAX_TOKENS},
        "summary": {"scenarios": len(rows), "passed": passed, "failed": failed, "skipped": skipped, "llm_calls": calls_used, "repeats": repeats, "stopped": stopped},
        "scenarios": rows,
        "failures": [row for row in rows if not row["passed"]],
        "progress": progress,
        "measured_baseline": {"passed": passed, "failed": failed, "scenarios": len(rows), "note": "Cursor SDK evaluation counts. No acceptance threshold is applied."},
    }


async def list_cursor_models():
    try:
        from cursor_sdk import Cursor
        from cursor_sdk.asyncio import AsyncClient, AsyncCursor
    except ImportError as exc:
        raise RuntimeError("cursor-sdk is not installed; install backend/requirements-eval.txt for evaluation only") from exc
    key = resolve_sdk_api_key()
    if sdk_launch_mode() == "async":
        with tempfile.TemporaryDirectory(prefix="sentinel-cursor-eval-") as directory:
            async with await AsyncClient.launch_bridge(workspace=directory) as client:
                models = await AsyncCursor.models.list(client=client, api_key=key)
    else:
        models = Cursor.models.list(api_key=key)
    catalog = []
    for model in models:
        catalog.append({
            "id": getattr(model, "id", None),
            "display_name": getattr(model, "display_name", None) or getattr(model, "displayName", None),
            "included_ultra": included_model(getattr(model, "id", "")),
        })
    return catalog


async def _main():
    output = Path(os.getenv("SENTINEL_EVAL_OUTPUT", "artifacts/evaluation"))
    if os.getenv("SENTINEL_EVAL_CURSOR_LIST_MODELS") == "1":
        catalog = await list_cursor_models()
        print(json.dumps({"models": catalog, "included": [row for row in catalog if row["included_ultra"]]}, indent=2))
        return
    pilot = os.getenv("SENTINEL_EVAL_CURSOR_PILOT") == "1"
    report = await evaluate_cursor_pilot() if pilot else await evaluate_cursor()
    phase = "pilot" if pilot else "expanded"
    directory = artifact_directory(output, report.get("model") or "unknown", phase)
    paths = write_cursor_reports(report, directory)
    print(json.dumps({"summary": report["summary"], "paths": paths, "isolation": report.get("isolation"), "plan": report.get("plan"), "failures": [{"id": row["id"], "failure_reason": row["failure_reason"]} for row in report.get("failures") or []]}, indent=2))


if __name__ == "__main__":
    asyncio.run(_main())
