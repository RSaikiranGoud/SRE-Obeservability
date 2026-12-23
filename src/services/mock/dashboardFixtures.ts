import type { MetricSeries } from "../../types";
import { rangeSeconds } from "../../features/time/timeRange";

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
  "budget-total": [["Annual budget", 12.4]],
  "budget-spend": [["Spend to date", 8.1]],
  "budget-remaining": [["Remaining", 4.3]],
  "budget-domains": [
    ["Infrastructure", 3.2],
    ["Applications", 2.4],
    ["Data platforms", 1.6],
    ["Security", 0.9],
  ],
  "projects-active": [["Active projects", 18]],
  "projects-risk": [["At risk", 3]],
  "projects-ontrack": [["On track", 15]],
  "projects-delivery": [
    ["Search resilience", 72],
    ["Payments hardening", 64],
    ["CMDB refresh", 41],
    ["CAB workflow", 88],
  ],
  "vendors-active": [["Active suppliers", 27]],
  "vendors-sla": [["SLA breaches", 2]],
  "vendors-renewals": [["Renewals in 90 days", 5]],
  "vendors-score": [
    ["Cloud host", 96],
    ["Network carrier", 91],
    ["Database support", 84],
    ["Hardware OEM", 79],
  ],
  "cmdb-items": [["Configuration items", 1284]],
  "cmdb-stale": [["Stale records", 36]],
  "cmdb-unowned": [["Unowned items", 11]],
  "cmdb-classes": [
    ["Servers", 412],
    ["Applications", 286],
    ["Databases", 148],
    ["Network", 97],
  ],
  "assets-total": [["Tracked assets", 964]],
  "assets-due": [["Refresh due", 42]],
  "assets-spare": [["Spare stock", 58]],
  "assets-lifecycle": [
    ["In service", 812],
    ["In stock", 58],
    ["Repair", 19],
    ["Retired", 75],
  ],
  "cab-pending": [["Pending changes", 7]],
  "cab-approved": [["Approved this week", 11]],
  "cab-rejected": [["Rejected", 1]],
  "cab-queue": [
    ["Emergency", 1],
    ["Standard", 4],
    ["Normal", 2],
  ],
  "audit-controls": [["Controls in scope", 64]],
  "audit-open": [["Open findings", 5]],
  "audit-evidence": [["Evidence packs ready", 51]],
  "audit-status": [
    ["Effective", 51],
    ["Partial", 8],
    ["Gap", 5],
  ],
  "ops-incidents": [["Open incidents", 4]],
  "ops-availability": [["Service availability", 99.98]],
  "ops-changes": [["Completed changes", 11]],
  "ops-delivery": [
    ["Search API", 99.91],
    ["Payments API", 99.72],
    ["Catalogue", 99.88],
    ["Event pipeline", 99.64],
  ],
  "plan-initiatives": [["Plan initiatives", 9]],
  "plan-funded": [["Funded", 6]],
  "plan-deferred": [["Deferred", 3]],
  "plan-progress": [
    ["Customer growth", 68],
    ["Platform resilience", 54],
    ["Cost control", 47],
    ["Compliance", 73],
  ],
};
export function dashboardFixture(
  name: string,
  range: string,
): MetricSeries[] | undefined {
  return values[name]?.map(([name, value]) => ({
    name,
    values: [
      name === "Restarts" && rangeSeconds(range) >= 7 * 86400 ? 9 : value,
    ],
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
