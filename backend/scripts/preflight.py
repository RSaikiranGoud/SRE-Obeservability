import asyncio
import base64
import json
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lab import get, forward, report, run
from sentinel.config import Settings
from sentinel.prometheus import Collector, Prometheus, QUERIES


async def metrics(port):
    client = Prometheus(Settings(prometheus_url=f"http://127.0.0.1:{port}", max_series=5000))
    try:
        result = await Collector(client).discover()
        result["cardinality"] = {}
        for category, query in QUERIES.items():
            try:
                rows = await client.instant("count(" + query + ")")
                result["cardinality"][category] = sum(r.points[-1][1] for r in rows if r.points)
            except Exception:
                result["cardinality"][category] = "query_failed"
        report("metrics-preflight.json", result)
    finally:
        await client.close()


def main():
    dep = get("deployment", "litellm", "ai-platform")
    config = get("configmap", "litellm-config", "ai-platform")
    # Existing config contains provider references and potentially secret material;
    # only extract explicitly safe model aliases and source key names.
    import re
    aliases = []
    for text in config.get("data", {}).values():
        aliases.extend(re.findall(r"model_name:\s*['\"]?([\w.\-/]+)", text))
    refs = dep["spec"]["template"]["spec"]["containers"][0].get("envFrom", [])
    secret_keys = {}
    for ref in refs:
        if "secretRef" in ref:
            name = ref["secretRef"]["name"]
            secret_keys[name] = list(get("secret", name, "ai-platform").get("data", {}))
    report("gateway-preflight.json", {"model_aliases": aliases, "secret_keys": secret_keys})
    cnpg = get("cluster.postgresql.cnpg.io", "postgresql-cluster", "postgresql")
    report("database-preflight.json", {"ready_instances": cnpg.get("status", {}).get("readyInstances"), "primary": cnpg.get("status", {}).get("currentPrimary"), "superuser_enabled": cnpg["spec"].get("enableSuperuserAccess", False), "superuser_secret_name": cnpg.get("spec", {}).get("superuserSecret", {}).get("name"), "managed_role_names": [r["name"] for r in cnpg.get("spec", {}).get("managed", {}).get("roles", [])]})
    with forward("monitoring", "monitoring-kube-prometheus-prometheus", 9090) as port:
        asyncio.run(metrics(port))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"status": "failed", "error_type": type(exc).__name__}), flush=True)
        raise SystemExit(1)
