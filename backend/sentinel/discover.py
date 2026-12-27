"""Run with python -m sentinel.discover. Prints credential-free discovery only."""
import asyncio
import json
from .config import Settings
from .prometheus import Prometheus, Collector
from .kubernetes import KubernetesEvidence


async def main():
    client = Prometheus(Settings.from_env())
    try:
        report = await Collector(client).discover()
        report["kubernetes"] = await KubernetesEvidence(client.settings).discover()
        print(json.dumps(report, indent=2))
    finally:
        await client.close()


if __name__ == "__main__":
    asyncio.run(main())
