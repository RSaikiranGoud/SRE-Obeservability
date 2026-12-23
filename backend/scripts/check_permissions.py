import json
import subprocess
from lab import report


identity = "system:serviceaccount:sentinel-ai-sre:sentinel"
checks = [("get", "pods", True), ("list", "events", True), ("list", "services", True), ("get", "secrets", False), ("patch", "deployments.apps", False), ("delete", "pods", False), ("create", "pods/exec", False), ("update", "deployments.apps/scale", False), ("create", "pods", False)]
results = []
for verb, resource, expected in checks:
    process = subprocess.run(["kubectl", "auth", "can-i", verb, resource, "--as", identity, "--all-namespaces"], capture_output=True, text=True)
    allowed = process.stdout.strip() == "yes"
    results.append({"verb": verb, "resource": resource, "allowed": allowed, "expected": expected})
report("rbac-verification.json", {"identity": identity, "checks": results, "status": "passed" if all(r["allowed"] == r["expected"] for r in results) else "failed"})
raise SystemExit(0 if all(r["allowed"] == r["expected"] for r in results) else 1)
