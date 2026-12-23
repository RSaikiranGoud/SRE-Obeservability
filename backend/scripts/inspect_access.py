import base64
import json
from pathlib import Path
import subprocess
import httpx
from lab import get, forward, report


def main():
    auth = get("secret", "litellm-auth", "ai-platform")["data"]
    master = base64.b64decode(auth["PROXY_MASTER_KEY"]).decode()
    with forward("ai-platform", "litellm", 4000) as port:
        response = httpx.get(f"http://127.0.0.1:{port}/v1/models", headers={"Authorization": "Bearer " + master}, timeout=20)
        report("models.json", {"status": response.status_code, "aliases": [m["id"] for m in response.json().get("data", [])] if response.status_code == 200 else []})
    config = json.loads((Path.home()/".docker"/"config.json").read_text())
    report("registry-access.json", {"credential_store": config.get("credsStore"), "auth_hosts": list(config.get("auths", {})), "helper_hosts": list(config.get("credHelpers", {}))})
    for name in ("postgresql-cluster-superuser", "postgresql-cluster-ca"):
        secret = get("secret", name, "postgresql")
        report(name + "-keys.json", {"name": name, "keys": list(secret.get("data", {}))})
    for namespace in ("monitoring", "postgresql", "ai-platform", "kube-system"):
        pods = get("pods", "", namespace)
        # Only labels needed to select egress peers are emitted.
        choices = []
        for pod in pods.get("items", []):
            if namespace != "kube-system" or pod["metadata"]["labels"].get("k8s-app") == "kube-dns":
                choices.append({"name": pod["metadata"]["name"], "labels": {k:v for k,v in pod["metadata"]["labels"].items() if k in {"app.kubernetes.io/name", "app.kubernetes.io/instance", "cnpg.io/cluster", "cnpg.io/instanceRole", "k8s-app"}}})
        report(namespace+"-peer-labels.json", choices)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__}), flush=True)
        raise SystemExit(1)
