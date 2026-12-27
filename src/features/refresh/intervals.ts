export const REFRESH_INTERVALS = ["Off", "15s", "30s", "1m", "5m", "15m"] as const;
export type RefreshInterval = (typeof REFRESH_INTERVALS)[number];
export type RefreshStatus = "live" | "refreshing" | "paused" | "stale" | "unavailable";

const INTERVAL_MS: Record<Exclude<RefreshInterval, "Off">, number> = {
  "15s": 15_000,
  "30s": 30_000,
  "1m": 60_000,
  "5m": 300_000,
  "15m": 900_000,
};

export function normalizeRefreshInterval(value: string | undefined): RefreshInterval {
  if (value === "Paused" || value === "Off") return "Off";
  if (value === "10s") return "15s";
  if (REFRESH_INTERVALS.includes(value as RefreshInterval)) return value as RefreshInterval;
  return "30s";
}

export function refreshIntervalMs(value: string | undefined): number | false {
  const interval = normalizeRefreshInterval(value);
  return interval === "Off" ? false : INTERVAL_MS[interval];
}

export function formatRefreshTimestamp(at: number | null): string {
  if (!at) return "Not yet refreshed";
  return `${new Date(at).toISOString().slice(11, 19)} UTC`;
}

export function refreshStatusLabel(status: RefreshStatus): string {
  if (status === "live") return "Live";
  if (status === "refreshing") return "Refreshing";
  if (status === "paused") return "Paused";
  if (status === "stale") return "Stale";
  return "Unavailable";
}
