import type { MetricSeries } from "../../types";

const at = "2026-12-01T10:00:00Z";
const values: Record<string, [string, number | null][]> = {
  "ready-nodes": [["Ready nodes", 36]],
  "unavailable-workloads": [["Unavailable workloads", 2]],
  "window-restarts": [["Restarts", 3]],
  "node-capacity": [
    ["worker-03", 92.8],
    ["worker-02", 65.1],
    ["worker-01", 48.4],
  ],
  "reporting-sql": [["Reporting SQL instances", 12]],
  "blocked-sql": [["Blocked sessions", 8]],
  "total-sql": [["SQL load", 186]],
  "sql-load": [
    ["sql-prod-02", 88],
    ["sql-prod-01", 62],
    ["sql-prod-03", 36],
  ],
  "target-health": [
    ["Reporting", 1280],
    ["Unavailable", 4],
  ],
};
export function dashboardFixture(
  name: string,
  range: string,
): MetricSeries[] | undefined {
  return values[name]?.map(([name, value]) => ({
    name,
    values: [name === "Restarts" && range === "Last 7 days" ? 9 : value],
    times: [at],
  }));
}

export const workloadRows = [
  ["prod-eu-01", "search", "elasticsearch-0", 3, "09:44 UTC", "Critical"],
  ["prod-eu-01", "search", "elasticsearch-1", 0, "09:42 UTC", "Warning"],
  ["prod-eu-01", "search", "search-api-2", 0, "09:43 UTC", "Warning"],
] as const;
export const sqlRows = [
  ["sql-prod-02", "LCK_M_X", 74, 8, "Critical"],
  ["sql-prod-01", "PAGEIOLATCH_SH", 42, 0, "Warning"],
  ["sql-prod-03", "CXPACKET", 22, 0, "Healthy"],
] as const;
