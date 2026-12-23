import type { MetricSeries } from "../types";

export const liveMetrics = [
  {
    id: "memory",
    name: "Node memory usage",
    unit: "%",
    description:
      "Used memory as a share of total memory across Kubernetes nodes.",
  },
  {
    id: "cpu",
    name: "Node CPU usage",
    unit: "%",
    description:
      "Non-idle CPU time across Kubernetes nodes, averaged over five minutes.",
  },
  {
    id: "ready-nodes",
    name: "Ready nodes",
    unit: "nodes",
    description: "Kubernetes nodes whose Ready condition is true.",
  },
  {
    id: "running-pods",
    name: "Running pods",
    unit: "pods",
    description: "Pods whose current phase is Running across all namespaces.",
  },
  {
    id: "restarts",
    name: "Container restarts",
    unit: "restarts/h",
    description:
      "Estimated counter increase over the preceding hour. Prometheus may return fractions.",
  },
  {
    id: "scrape-health",
    name: "Healthy scrape targets",
    unit: "%",
    description:
      "Percentage of configured Prometheus targets responding to scrapes.",
  },
] as const;
export type LiveMetric = (typeof liveMetrics)[number]["id"];

const resolution: Record<string, { seconds: number; step: number }> = {
  "Last 1 hour": { seconds: 3600, step: 30 },
  "Last 6 hours": { seconds: 21600, step: 60 },
  "Last 24 hours": { seconds: 86400, step: 300 },
  "Last 7 days": { seconds: 604800, step: 900 },
};

export function liveWindow(range: string, now = Date.now()) {
  const { seconds, step } = resolution[range] ?? resolution["Last 6 hours"];
  const end = Math.floor(now / 1000 / step) * step;
  return { start: end - seconds, end, step };
}

export function parsePrometheusMatrix(
  payload: unknown,
  window: ReturnType<typeof liveWindow>,
): MetricSeries[] {
  const response = payload as {
    status?: string;
    data?: { resultType?: string; result?: unknown[] };
  } | null;
  if (
    response?.status !== "success" ||
    response.data?.resultType !== "matrix" ||
    !Array.isArray(response.data.result)
  ) {
    throw new Error("Prometheus returned an unexpected result.");
  }
  const timestamps = Array.from(
    { length: Math.floor((window.end - window.start) / window.step) + 1 },
    (_, index) => window.start + index * window.step,
  );
  return response.data.result.map((entry, index) => {
    const row = entry as {
      metric?: Record<string, string>;
      values?: unknown[];
    } | null;
    if (!Array.isArray(row?.values))
      throw new Error("Prometheus returned an invalid series.");
    const samples = new Map<number, number | null>();
    for (const sample of row.values) {
      if (
        !Array.isArray(sample) ||
        typeof sample[0] !== "number" ||
        typeof sample[1] !== "string"
      )
        throw new Error("Prometheus returned an invalid sample.");
      if (sample[1].trim() === "") continue;
      const value = Number(sample[1]);
      samples.set(sample[0], Number.isFinite(value) ? value : null);
    }
    return {
      name: row.metric?.node ?? row.metric?.__name__ ?? `Series ${index + 1}`,
      times: timestamps.map((time) => new Date(time * 1000).toISOString()),
      values: timestamps.map((time) => samples.get(time) ?? null),
    };
  });
}

export async function queryLivePrometheus(
  metric: LiveMetric,
  range: string,
  signal?: AbortSignal,
) {
  const window = liveWindow(range);
  const params = new URLSearchParams({
    metric,
    start: String(window.start),
    end: String(window.end),
    step: String(window.step),
  });
  const response = await fetch(`/api/telemetry/live?${params}`, {
    signal,
    cache: "no-store",
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("application/json")
  ) {
    throw new Error(
      "Live Prometheus is unavailable. Check the cluster connection and retry.",
    );
  }
  const series = parsePrometheusMatrix(await response.json(), window);
  return { series, window };
}
