import type { MetricSeries } from "../../types";
import { liveBackendService } from "../live/client";
import { requireLiveSession } from "../live/session";
import { liveStep, parseRange } from "../../features/time/timeRange";

export type LiveTelemetryCatalogue = {
  enabled: boolean;
  environment: string;
  sources: { id: string; configured: boolean }[];
  queries: { id: string; name: string; unit: string }[];
  panel_map: Record<string, string>;
  steps: number[];
};

export const KUBERNETES_PANEL_IDS: Record<string, string> = {
  "ready-nodes": "ready-nodes",
  "running-pods": "running-pods",
  "window-restarts": "restarts",
  "unavailable-workloads": "workload-unavailable",
  "memory-capacity": "node-memory",
  "memory-ranking": "node-memory",
  "memory-trend": "node-memory",
  "cpu-ranking": "node-cpu",
  "cpu-trend": "node-cpu",
  "disk-ranking": "node-disk",
  "disk-trend": "node-disk",
  "network-trend": "node-network",
  "restarts-table": "pod-restarts",
  "pending-pods": "pending-pods",
  "nodes-not-ready": "node-not-ready",
  "scrape-health": "scrape-health",
  "p-0": "node-cpu",
  "p-1": "node-memory",
  "p-2": "restarts",
};

export const KUBERNETES_PANEL_QUERIES: Record<string, string> = {
  "Node CPU utilization": "node-cpu",
  "Node memory utilization": "node-memory",
  "Pod restart rate": "restarts",
  "Ready nodes": "ready-nodes",
  "Running pods": "running-pods",
  "Restarts in selected window": "restarts",
  "Unavailable workloads": "workload-unavailable",
  "Peak node memory utilization": "node-memory",
  "Memory utilization by node": "node-memory",
  "Memory pressure over time": "node-memory",
  "CPU utilization by node": "node-cpu",
  "CPU utilization over time": "node-cpu",
  "Filesystem utilization by node": "node-disk",
  "Filesystem utilization over time": "node-disk",
  "Network throughput over time": "node-network",
  "Container restarts by pod": "pod-restarts",
  "Pending pods": "pending-pods",
  "Nodes not ready": "node-not-ready",
  "Healthy scrape targets": "scrape-health",
};

export function livePanelCatalogueId(panel?: { id?: string; title?: string }) {
  if (!panel) return undefined;
  if (panel.id && KUBERNETES_PANEL_IDS[panel.id]) return KUBERNETES_PANEL_IDS[panel.id];
  if (panel.title && KUBERNETES_PANEL_QUERIES[panel.title])
    return KUBERNETES_PANEL_QUERIES[panel.title];
  return undefined;
}

const NODE_SERIES_QUERIES = new Set([
  "cpu",
  "memory",
  "node-cpu",
  "node-memory",
  "node-disk",
  "node-network",
]);

function seriesName(
  metric: Record<string, string> | undefined,
  index: number,
  queryId?: string,
) {
  if (queryId && NODE_SERIES_QUERIES.has(queryId)) {
    return (
      metric?.node ??
      metric?.nodename ??
      metric?.instance ??
      metric?.pod ??
      `Series ${index + 1}`
    );
  }
  if (metric?.namespace && metric?.pod) return `${metric.namespace}/${metric.pod}`;
  if (metric?.namespace && metric?.deployment)
    return `${metric.namespace}/${metric.deployment}`;
  return metric?.instance ?? metric?.node ?? metric?.pod ?? metric?.__name__ ?? `Series ${index + 1}`;
}

function collapsePeakByName(series: MetricSeries[]): MetricSeries[] {
  const groups = new Map<string, MetricSeries[]>();
  for (const item of series) {
    const list = groups.get(item.name) ?? [];
    list.push(item);
    groups.set(item.name, list);
  }
  return [...groups.entries()].map(([name, items]) => {
    const times = [...new Set(items.flatMap((item) => item.times))].sort();
    const values = times.map((time) => {
      const samples = items
        .map((item) => {
          const index = item.times.indexOf(time);
          return index >= 0 ? item.values[index] : null;
        })
        .filter((value): value is number => value !== null && Number.isFinite(value));
      return samples.length ? Math.max(...samples) : null;
    });
    return { name, times, values };
  });
}

export function parseLiveTelemetrySeries(payload: unknown, queryId?: string): MetricSeries[] {
  const response = payload as {
    status?: string;
    data?: { resultType?: string; result?: unknown[] };
  } | null;
  if (!response || (response.status !== "ok" && response.status !== "empty")) {
    throw new Error("Live telemetry returned an unexpected result.");
  }
  if (response.status === "empty" || !response.data?.result?.length) return [];
  const series = response.data.result.map((entry, index) => {
    const row = entry as {
      metric?: Record<string, string>;
      values?: unknown[];
      value?: unknown;
    };
    const samples = Array.isArray(row.values)
      ? row.values
      : Array.isArray(row.value)
        ? [row.value]
        : [];
    const times: string[] = [];
    const values: (number | null)[] = [];
    for (const sample of samples) {
      if (!Array.isArray(sample) || sample.length < 2) continue;
      const ts = Number(sample[0]);
      const value = Number(sample[1]);
      if (!Number.isFinite(ts)) continue;
      times.push(new Date(ts * 1000).toISOString());
      values.push(Number.isFinite(value) ? value : null);
    }
    return { name: seriesName(row.metric, index, queryId), times, values };
  });
  return queryId === "node-disk" ? collapsePeakByName(series) : series;
}

export async function loadLiveTelemetryCatalogue() {
  const session = await requireLiveSession();
  return (await liveBackendService.telemetryCatalogue(session)) as LiveTelemetryCatalogue;
}

export async function queryLiveTelemetry(
  id: string,
  range: string,
  options: { source?: string; mode?: "range" | "instant"; environment?: string } = {},
) {
  const session = await requireLiveSession();
  const window = parseRange(range, Date.now());
  const seconds = Math.max(1, Math.round((window.end - window.start) / 1000));
  const step = liveStep(seconds);
  const end = Math.floor(window.end / 1000);
  const start = Math.floor(window.start / 1000);
  const mode = options.mode ?? "range";
  const params: Record<string, string> = {
    id,
    source: options.source ?? "prometheus",
    mode,
    environment: options.environment ?? "",
  };
  if (mode === "instant") params.time = String(end);
  else {
    params.start = String(start);
    params.end = String(end);
    params.step = String(step);
  }
  if (!params.environment) delete params.environment;
  const payload = await liveBackendService.telemetryQuery(params, session);
  return {
    series: parseLiveTelemetrySeries(payload, id),
    payload,
  };
}
