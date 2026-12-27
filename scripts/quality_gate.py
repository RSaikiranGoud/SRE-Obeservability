"""Change-aware local quality gate. Extended suites stay opt-in."""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def changed_paths():
    result = subprocess.run(["git", "diff", "--name-only", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=False)
    untracked = subprocess.run(["git", "ls-files", "--others", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True, check=False)
    names = [line.strip() for line in (result.stdout + untracked.stdout).splitlines() if line.strip()]
    if not names:
        result = subprocess.run(["git", "diff", "--name-only", "HEAD~1"], cwd=ROOT, capture_output=True, text=True, check=False)
        names = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    return names


def run(command, cwd):
    print("+", " ".join(command), flush=True)
    completed = subprocess.run(command, cwd=cwd)
    if completed.returncode:
        raise SystemExit(completed.returncode)


def main():
    paths = changed_paths()
    backend = any(path.startswith("backend/") or path.startswith("charts/") for path in paths) or not paths
    frontend = any(path.startswith("src/") or path.startswith("e2e/") or path in {"package.json", "nginx.conf"} for path in paths)
    gateway = any(path.startswith("gateway/") for path in paths)
    collector = any("prometheus.py" in path or "cadence.py" in path or "cache_compaction" in path for path in paths)
    python = sys.executable
    npm = "npm.cmd" if os.name == "nt" else "npm"
    if backend:
        env = os.environ.copy()
        env.pop("SENTINEL_EXTENDED_REGRESSION", None)
        print("+", python, "-m unittest discover -s tests -q", flush=True)
        completed = subprocess.run([python, "-m", "unittest", "discover", "-s", "tests", "-q"], cwd=ROOT / "backend", env=env)
        if completed.returncode:
            raise SystemExit(completed.returncode)
        if collector or os.getenv("SENTINEL_EXTENDED_REGRESSION") == "1":
            extended = os.environ.copy()
            extended["SENTINEL_EXTENDED_REGRESSION"] = "1"
            print("+ extended cache-compaction", flush=True)
            completed = subprocess.run([python, "-m", "unittest", "tests.test_cache_compaction", "-q"], cwd=ROOT / "backend", env=extended)
            if completed.returncode:
                raise SystemExit(completed.returncode)
    if gateway or frontend:
        run([python, "-m", "unittest", "discover", "-s", "tests", "-q"], ROOT / "gateway")
    if frontend:
        run([npm, "run", "build"], ROOT)
        run([npm, "test"], ROOT)
        run([npm, "run", "test:e2e"], ROOT)
    print("quality_gate_ok", {"backend": backend, "frontend": frontend, "gateway": gateway, "collector": collector})


if __name__ == "__main__":
    main()
