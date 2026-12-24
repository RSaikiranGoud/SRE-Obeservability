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

export const KUBERNETES_PANEL_QUERIES: Record<string, string> = {
  "Node CPU utilization": "node-cpu",
  "Node memory utilization": "node-memory",
  "Pod restart rate": "restarts",
};

function seriesName(metric: Record<string, string> | undefined, index: number) {
  return metric?.instance ?? metric?.node ?? metric?.pod ?? metric?.__name__ ?? `Series ${index + 1}`;
}

export function parseLiveTelemetrySeries(payload: unknown): MetricSeries[] {
  const response = payload as {
    status?: string;
    data?: { resultType?: string; result?: unknown[] };
  } | null;
  if (!response || (response.status !== "ok" && response.status !== "empty")) {
    throw new Error("Live telemetry returned an unexpected result.");
  }
  if (response.status === "empty" || !response.data?.result?.length) return [];
  return response.data.result.map((entry, index) => {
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
    return { name: seriesName(row.metric, index), times, values };
  });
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
    series: parseLiveTelemetrySeries(payload),
    payload,
  };
}
