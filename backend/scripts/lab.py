"""Deployment-operator helpers. Never imported by the Sentinel runtime."""
import contextlib
import json
import os
from pathlib import Path
import socket
import subprocess
import time
import httpx
import re

ROOT = Path(__file__).resolve().parents[1]
RELEASE = os.getenv("SENTINEL_RELEASE_VERSION", "0.1.0")
if not re.fullmatch(r"\d+\.\d+\.\d+", RELEASE):
    raise ValueError("invalid_release_version")
OUT = ROOT / "artifacts" / ("release-" + RELEASE)
OUT.mkdir(parents=True, exist_ok=True)


def run(*args, source=None):
    result = subprocess.run(args, input=source, capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(f"{args[0]} operation failed (exit {result.returncode}); output suppressed to protect credentials")
    return result.stdout


def get(kind, name, namespace):
    return json.loads(run("kubectl", "get", kind, *([name] if name else []), "-n", namespace, "-o", "json"))


@contextlib.contextmanager
def forward(namespace, service, remote):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    proc = subprocess.Popen(["kubectl", "port-forward", "-n", namespace, "svc/"+service, f"{port}:{remote}", "--address=127.0.0.1"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0)
    try:
        for _ in range(100):
            if proc.poll() is not None:
                raise RuntimeError("port_forward_failed")
            with socket.socket() as sock:
                sock.settimeout(.2)
                if sock.connect_ex(("127.0.0.1", port)) == 0:
                    break
            time.sleep(.1)
        else:
            raise RuntimeError("port_forward_timeout")
        yield port
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def report(name, data):
    (OUT / name).write_text(json.dumps(data, indent=2), encoding="utf-8")
    print(json.dumps(data), flush=True)
