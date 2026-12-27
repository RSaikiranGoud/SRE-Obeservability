"""Bounded live shadow observation. Does not persist incidents or call models."""
from __future__ import annotations

import json
import os
import time
import urllib.request

BASE = os.environ.get("SENTINEL_SHADOW_URL", "http://127.0.0.1:8000")
TOKEN = os.environ["SENTINEL_API_TOKEN"]
DURATION = int(os.environ.get("SENTINEL_SHADOW_SECONDS", "1200"))
INTERVAL = int(os.environ.get("SENTINEL_SHADOW_INTERVAL", "30"))


def get(path):
    request = urllib.request.Request(BASE + path, headers={"Authorization": f"Bearer {TOKEN}", "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.loads(response.read().decode())


def main():
    started = time.time()
    samples = []
    while time.time() - started < DURATION:
        shadow = get("/api/v1/detectors/shadow")
        status = get("/api/v1/metrics/status")
        sample = {
            "at": time.time(),
            "shadow_enabled": shadow.get("enabled"),
            "persisted": shadow.get("persisted"),
            "ai_calls": shadow.get("ai_calls"),
            "candidate_count": shadow.get("proposed_incidents") or 0,
            "categories": shadow.get("proposed_categories") or {},
            "gap_failures": [key for key in (status.get("failures") or {})],
            "gap_count": len(status.get("gaps") or []),
        }
        samples.append(sample)
        print(json.dumps(sample), flush=True)
        if sample["persisted"] or sample["ai_calls"]:
            raise SystemExit("shadow_safety_gate_failed")
        time.sleep(INTERVAL)
    report = {
        "duration_seconds": round(time.time() - started),
        "samples": len(samples),
        "max_gaps": max((item["gap_count"] for item in samples), default=0),
        "persisted": any(item["persisted"] for item in samples),
        "ai_calls": any(item["ai_calls"] for item in samples),
    }
    print(json.dumps({"shadow_observe_ok": report}))


if __name__ == "__main__":
    main()
