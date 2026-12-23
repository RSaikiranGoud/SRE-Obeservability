"""On-demand bounded historical windows; no long-range background refetch."""
import argparse
import asyncio
import json
import time
from .config import Settings
from .prometheus import Prometheus, Collector, QUERIES, QueryError
from .detectors import percentile

WINDOWS = {"1h": 3600, "24h": 86400, "7d": 604800, "30d": 2592000}


async def inspect_window(client, category, window, now=None):
    now = now or time.time()
    query = Collector(client).query(category)
    start = now - WINDOWS[window]
    # Check the requested metric itself; up retention does not establish its retention.
    boundary = await client.instant(query, start)
    if not any(row.points for row in boundary):
        return {"category": category, "window": window, "status": "boundary_data_unavailable", "series": []}
    rows = await client.range(query, start, now)
    result = []
    for row in rows:
        vals = [v for _, v in row.points]
        if vals:
            result.append({"labels": row.labels, "samples": len(vals), "observed_start": row.points[0][0], "observed_end": row.points[-1][0], "median": percentile(vals, .5), "p95": percentile(vals, .95)})
    return {"category": category, "window": window, "status": "observed", "continuous_retention_proven": False, "series": result}


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--category", choices=QUERIES, required=True)
    parser.add_argument("--window", choices=WINDOWS, required=True)
    args = parser.parse_args()
    client = Prometheus(Settings.from_env())
    try:
        try:
            result = await inspect_window(client, args.category, args.window)
        except QueryError as exc:
            result = {"status": "failed", "error": str(exc)}
        print(json.dumps(result, indent=2))
    finally:
        await client.close()


if __name__ == "__main__":
    asyncio.run(main())
