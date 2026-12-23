import type { Alert, Incident } from "../../types";

const rank: Record<string, number> = {
  P1: 0,
  Critical: 0,
  P2: 1,
  Warning: 1,
  P3: 2,
  Info: 2,
};

export type CommandStatus = "healthy" | "degraded" | "critical";

export interface NextAction {
  label: string;
  detail: string;
  path: string;
  simulated: boolean;
}

export function activeIncidents(incidents: Incident[]) {
  return incidents
    .filter((incident) => incident.status !== "Resolved")
    .sort(
      (a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9),
    );
}

export function firingAlerts(alerts: Alert[], environment: string) {
  return alerts
    .filter(
      (alert) => alert.state === "Firing" && alert.environment === environment,
    )
    .sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
}

export function affectedServices(incidents: Incident[]) {
  const services = new Map<string, Incident[]>();
  for (const incident of incidents) {
    for (const service of incident.services) {
      const linked = services.get(service) ?? [];
      linked.push(incident);
      services.set(service, linked);
    }
  }
  return [...services.entries()].map(([service, linked]) => ({
    service,
    incidents: linked,
  }));
}

export function commandStatus(
  incidents: Incident[],
  alerts: Alert[],
): CommandStatus {
  if (!incidents.length && !alerts.length) return "healthy";
  if (
    incidents.some((incident) => incident.severity === "P1") ||
    alerts.some((alert) => alert.severity === "Critical")
  )
    return "critical";
  return "degraded";
}

export function estateHealth(incidents: Incident[], alerts: Alert[]) {
  const p1 = incidents.filter((incident) => incident.severity === "P1").length;
  const critical = alerts.filter((alert) => alert.severity === "Critical").length;
  return Math.max(72, 100 - p1 * 1.1 - critical * 0.4).toFixed(1);
}

export function nextAction(
  primary: Incident | undefined,
  alerts: Alert[],
): NextAction {
  if (primary?.id === "INC-2041") {
    return {
      label: "Check heap limits",
      detail: "Compare Elasticsearch RSS with the 09:34 UTC baseline",
      path: "/explore?metric=container_memory_working_set_bytes",
      simulated: true,
    };
  }
  if (primary) {
    return {
      label: `Open ${primary.id}`,
      detail: `${primary.title} · ${primary.owner}`,
      path: `/incidents/${primary.id}`,
      simulated: false,
    };
  }
  if (alerts.length) {
    return {
      label: "Review firing alerts",
      detail: `${alerts.length} open signal${alerts.length === 1 ? "" : "s"} in this environment`,
      path: "/alerts",
      simulated: false,
    };
  }
  return {
    label: "Review dashboards",
    detail: "No active incidents or firing alerts",
    path: "/dashboards",
    simulated: false,
  };
}
