"""Private Harbor project and dedicated pull-only robot; no credentials printed."""
import base64
import json
from pathlib import Path
import ssl
import subprocess
import tempfile
import httpx
from lab import report, run, forward, get, RELEASE

HOST = "harbor.k8s.ad.aurowise.com"


class HarborClient(httpx.Client):
    def request(self, method, url, **kwargs):
        result = super().request(method, url, **kwargs)
        if result.status_code == 403 and self.headers.get("X-Harbor-CSRF-Token"):
            result = super().request(method, url, **kwargs)
        return result


def main():
    config = json.loads((Path.home()/".docker"/"config.json").read_text())
    helper = config.get("credHelpers", {}).get(HOST, config.get("credsStore"))
    if helper:
        credentials = json.loads(run("docker-credential-"+helper, "get", source=HOST))
        username, password = credentials["Username"], credentials["Secret"]
    else:
        username, password = base64.b64decode(config["auths"][HOST]["auth"]).decode().split(":", 1)
    print(json.dumps({"saved_registry_identity": username}), flush=True)
    with forward("harbor", "harbor-core", 80) as port, HarborClient(base_url=f"http://127.0.0.1:{port}/api/v2.0", headers={"Host": HOST}, auth=(username, password), timeout=30, trust_env=False) as client:
        def csrf(response):
            token = response.headers.get("X-Harbor-CSRF-Token")
            if token:
                client.headers["X-Harbor-CSRF-Token"] = token
        client.event_hooks["response"] = [csrf]
        def tunnel_cookies(request):
            # Harbor marks cookies Secure for its normal HTTPS ingress. This
            # loopback HTTP hop is carried inside the encrypted Kubernetes tunnel.
            if request.url.host == "127.0.0.1" and client.cookies:
                request.headers["Cookie"] = "; ".join(c.name+"="+c.value for c in client.cookies.jar)
        client.event_hooks["request"] = [tunnel_cookies]
        # The CSRF token is issued on the initial unauthenticated challenge,
        # before the subsequent authenticated API requests.
        bootstrap = client.get("/users/current", auth=None)
        print(json.dumps({"csrf_bootstrap_status": bootstrap.status_code, "csrf_header_available": bool(client.headers.get("X-Harbor-CSRF-Token")), "cookie_names": list(client.cookies.keys())}), flush=True)
        result = client.get("/projects", params={"name": "sentinel"})
        if result.status_code >= 400:
            try:
                errors = result.json().get("errors", [])
                print(json.dumps({"harbor_status": result.status_code, "error_codes": [e.get("code") for e in errors], "error_messages": [e.get("message", "")[:200] for e in errors]}), flush=True)
            except ValueError:
                print(json.dumps({"harbor_status": result.status_code, "response_type": result.headers.get("content-type")}), flush=True)
        result.raise_for_status()
        matches = [p for p in result.json() if p["name"] == "sentinel"]
        if not matches:
            result = client.post("/projects", json={"project_name": "sentinel", "metadata": {"public": "false"}})
            result.raise_for_status()
        elif matches[0].get("metadata", {}).get("public") == "true":
            raise RuntimeError("existing_sentinel_project_public_refusing_to_publish")
        exists = run("kubectl", "get", "secret", "sentinel-registry", "-n", "sentinel-ai-sre", "--ignore-not-found", "-o", "name")
        if not exists.strip():
            result = client.post("/robots", json={"name": "sentinel-pull", "description": "Sentinel private deployment pull-only identity", "level": "project", "duration": -1, "permissions": [{"kind": "project", "namespace": "sentinel", "access": [{"resource": "repository", "action": "pull"}]}]})
            result.raise_for_status()
            robot = result.json()
            docker_config = {"auths": {HOST: {"username": robot["name"], "password": robot["secret"], "auth": base64.b64encode((robot["name"]+":"+robot["secret"]).encode()).decode()}}}
            secret = {"apiVersion": "v1", "kind": "Secret", "metadata": {"name": "sentinel-registry", "namespace": "sentinel-ai-sre"}, "type": "kubernetes.io/dockerconfigjson", "stringData": {".dockerconfigjson": json.dumps(docker_config)}}
            print(run("kubectl", "create", "-f", "-", source=json.dumps(secret)).strip(), flush=True)
        report("registry-provisioning.json", {"project": "sentinel", "private": True, "pull_secret": "sentinel-registry", "pull_robot_permissions": ["repository:pull"]})
        # Push through a distinct project-scoped robot and an ephemeral Docker
        # configuration, preserving the workstation's existing registry login.
        response = client.post("/robots", json={"name": "sentinel-release-push", "description": "Short-lived Sentinel release push", "level": "project", "duration": 1, "permissions": [{"kind": "project", "namespace": "sentinel", "access": [{"resource": "repository", "action": "pull"}, {"resource": "repository", "action": "push"}]}]})
        response.raise_for_status()
        robot = response.json()
        endpoint = run("docker", "context", "inspect", "desktop-linux", "--format", "{{.Endpoints.docker.Host}}").strip()
        try:
            with tempfile.TemporaryDirectory(prefix="sentinel-docker-") as directory:
                auth = base64.b64encode((robot["name"]+":"+robot["secret"]).encode()).decode()
                Path(directory, "config.json").write_text(json.dumps({"auths": {HOST: {"auth": auth}}}), encoding="utf-8")
                output = run("docker", "--config", directory, "--host", endpoint, "push", HOST+"/sentinel/sentinel:"+RELEASE)
                lines = [line for line in output.splitlines() if "digest:" in line]
                report("image-push.json", {"image": HOST+"/sentinel/sentinel:"+RELEASE, "result": lines, "credential": "ephemeral project push robot"})
        finally:
            client.delete("/robots/"+str(robot["id"])).raise_for_status()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        if isinstance(exc, httpx.HTTPStatusError):
            try:
                print(json.dumps({"error_codes": [e.get("code") for e in exc.response.json().get("errors", [])], "error_messages": [e.get("message", "")[:200] for e in exc.response.json().get("errors", [])]}), flush=True)
            except ValueError:
                pass
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__, "http_status": exc.response.status_code if isinstance(exc, httpx.HTTPStatusError) else None, "path": exc.request.url.path if isinstance(exc, httpx.HTTPStatusError) else None}), flush=True)
        raise SystemExit(1)
