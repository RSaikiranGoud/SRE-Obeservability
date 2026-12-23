"""Operator-only diagnostic; output contains no prompts, responses or credentials."""
import asyncio
import json
import httpx
from pydantic import ValidationError
from sentinel.config import Settings
from sentinel.investigation import Diagnosis


async def main():
    s = Settings.from_env()
    evidence = {"category": "memory_growth", "severity": "warning", "evidence": {"recent": {"latest": 200000000, "samples": 12}, "baseline": {"median": 100000000}}}
    body = {"model": s.litellm_model, "max_tokens": 1200, "response_format": {"type": "json_object"}, "messages": [{"role": "system", "content": "Return one JSON object matching the supplied schema. Use only the numeric evidence. Hypotheses are unconfirmed. Exact evidence_refs may be evidence.recent.latest, evidence.recent.samples, evidence.baseline.median. Schema: "+json.dumps(Diagnosis.model_json_schema())}, {"role": "user", "content": json.dumps(evidence)}]}
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(s.litellm_url+"/chat/completions", headers={"Authorization": "Bearer "+s.litellm_key}, json=body)
            report = {"http_status": response.status_code}
            if response.status_code == 200:
                choice = response.json()["choices"][0]
                report["finish_reason"] = choice.get("finish_reason")
                content = choice["message"]["content"]
                try:
                    diagnosis = Diagnosis.model_validate_json(content)
                    report["schema_valid"] = True
                    report["hypotheses"] = len(diagnosis.hypotheses)
                    report["evidence_refs"] = [r for h in diagnosis.hypotheses for r in h.evidence_refs]
                except ValidationError as exc:
                    report["schema_valid"] = False
                    report["errors"] = [{"path": e["loc"], "type": e["type"]} for e in exc.errors()]
                    report["fenced_json"] = isinstance(content, str) and content.strip().startswith("```")
            else:
                error = response.json().get("error", {})
                message = str(error.get("message", "")).lower()
                report["error_classifications"] = [term for term in ("budget", "authentication", "invalid api key", "unsupported", "response_format", "not found", "rate limit", "permission", "max_tokens", "timeout") if term in message]
                report["parameter_mentions"] = [term for term in ("temperature", "response_format", "max_tokens", "max_completion_tokens", "json_object", "thinking") if term in message]
                report["error_type"] = error.get("type")
            print(json.dumps(report), flush=True)
    except Exception as exc:
        print(json.dumps({"error_type": type(exc).__name__}), flush=True)


asyncio.run(main())
