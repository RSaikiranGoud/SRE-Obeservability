import { liveBackendService } from "../live/client";
import { requireLiveSession } from "../live/session";
import {
  loadLiveTelemetryCatalogue,
  queryLiveTelemetry,
} from "../telemetry/live";

export type EstateHealth = {
  readyNodes: number | null;
  cpuPercent: number | null;
  memoryPercent: number | null;
  inventoryNodes: number | null;
};

function lastValue(series: { values: (number | null)[] }[]) {
  const values = series[0]?.values ?? [];
  const value = values.length ? values[values.length - 1] : null;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function instant(id: string) {
  try {
    const result = await queryLiveTelemetry(id, "Last 15 minutes", { mode: "instant" });
    return lastValue(result.series);
  } catch {
    return null;
  }
}

export async function loadLiveEstateHealth(): Promise<EstateHealth> {
  const catalogue = await loadLiveTelemetryCatalogue();
  if (!catalogue.enabled) {
    throw new Error("Live telemetry catalogue is disabled.");
  }
  const session = await requireLiveSession();
  const [readyNodes, cpuPercent, memoryPercent, inventory] = await Promise.all([
    instant("ready-nodes"),
    instant("cpu"),
    instant("memory"),
    liveBackendService
      .inventory({ kind: "nodes" }, session)
      .then((payload) => {
        const body = payload as { status?: string; items?: unknown[] };
        if (!body || (body.status !== "ok" && body.status !== "empty") || !Array.isArray(body.items)) {
          return null;
        }
        return body.items.length;
      })
      .catch(() => null),
  ]);
  if (readyNodes === null && cpuPercent === null && memoryPercent === null && inventory === null) {
    throw new Error("Estate telemetry sources are unavailable.");
  }
  return { readyNodes, cpuPercent, memoryPercent, inventoryNodes: inventory };
}

export function formatEstateHealth(health: EstateHealth | undefined, state: "loading" | "error" | "ready") {
  if (state === "loading") return "…";
  if (state === "error" || !health) return "Unavailable";
  const parts = [
    health.readyNodes === null ? "ready nodes Unavailable" : `${Math.round(health.readyNodes)} ready`,
    health.cpuPercent === null ? "CPU Unavailable" : `CPU ${health.cpuPercent.toFixed(0)}%`,
    health.memoryPercent === null ? "memory Unavailable" : `memory ${health.memoryPercent.toFixed(0)}%`,
    health.inventoryNodes === null ? "inventory Unavailable" : `${health.inventoryNodes} nodes`,
  ];
  return parts.join(" · ");
}
