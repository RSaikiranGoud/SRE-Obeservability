import json
import subprocess
from lab import OUT

identity = "system:serviceaccount:sentinel-ai-sre:sentinel"
checks = [("get", "pods", True), ("list", "events", True), ("get", "nodes", True), ("list", "deployments.apps", True), ("get", "replicasets.apps", True), ("list", "endpointslices.discovery.k8s.io", True), ("get", "persistentvolumeclaims", True), ("get", "persistentvolumes", True), ("get", "storageclasses.storage.k8s.io", True), ("list", "ingresses.networking.k8s.io", True), ("get", "secrets", False), ("get", "configmaps", False), ("get", "pods/log", False), ("create", "pods/exec", False), ("patch", "deployments.apps", False), ("delete", "pods", False), ("create", "pods", False), ("update", "deployments.apps/scale", False)]
results = []
for verb,resource,expected in checks:
    command = ["kubectl", "auth", "can-i", verb, resource, "--as", identity, "--all-namespaces"]
    if resource == "pods/log":
        command = ["kubectl", "auth", "can-i", "get", "pods", "--subresource=log", "--as", identity, "-n", "cert-manager"]
    result = subprocess.run(command, capture_output=True, text=True)
    results.append({"verb":verb,"resource":resource,"allowed":result.stdout.strip()=="yes","expected":expected})
data = {"identity":identity,"checks":results,"status":"passed" if all(c["allowed"]==c["expected"] for c in results) else "failed"}
(OUT/"rbac-verification.json").write_text(json.dumps(data,indent=2),encoding="utf-8")
print(json.dumps(data),flush=True)
raise SystemExit(0 if data["status"]=="passed" else 1)
