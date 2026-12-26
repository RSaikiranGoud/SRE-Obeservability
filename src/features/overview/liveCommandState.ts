import type { LiveAnomalyView, LiveIncidentView } from "../../services/incidents/mapping";
import type { CommandStatus } from "./commandState";

const PRIORITY_LIMIT = 6;

export function priorityLiveIncidents(incidents: LiveIncidentView[]) {
  return [...incidents]
    .filter((incident) => incident.status === "open")
    .sort((left, right) => {
      const rank = (severity: string) => (severity === "Critical" ? 0 : 1);
      return (
        rank(left.severity) - rank(right.severity) ||
        right.lastDetected - left.lastDetected
      );
    });
}

export function currentLiveFaults(
  incidents: LiveIncidentView[],
  anomalies: LiveAnomalyView[],
) {
  const fingerprints = new Set(anomalies.map((anomaly) => anomaly.fingerprint));
  return priorityLiveIncidents(incidents).filter((incident) =>
    fingerprints.has(incident.fingerprint),
  );
}

export function historicalReviewIncidents(
  incidents: LiveIncidentView[],
  anomalies: LiveAnomalyView[],
) {
  const fingerprints = new Set(anomalies.map((anomaly) => anomaly.fingerprint));
  return priorityLiveIncidents(incidents).filter(
    (incident) => !fingerprints.has(incident.fingerprint),
  );
}

export function liveCommandStatus(
  incidents: LiveIncidentView[],
  anomalies: LiveAnomalyView[],
): CommandStatus {
  if (!incidents.length && !anomalies.length) return "healthy";
  if (
    incidents.some((incident) => incident.severity === "Critical") ||
    anomalies.some((anomaly) => anomaly.severity === "Critical")
  )
    return "critical";
  return "degraded";
}

export function affectedLiveResources(incidents: LiveIncidentView[]) {
  const resources = new Map<string, LiveIncidentView[]>();
  for (const incident of incidents) {
    const linked = resources.get(incident.resourceCompact) ?? [];
    linked.push(incident);
    resources.set(incident.resourceCompact, linked);
  }
  return [...resources.entries()].map(([resource, linked]) => ({
    resource,
    incidents: linked,
  }));
}

export function liveNextAction(
  primary: LiveIncidentView | undefined,
  reviewCount = 0,
) {
  if (primary) {
    return {
      label: "Open priority incident",
      detail: `${primary.title} · ${primary.resourceCompact}`,
      path: `/incidents/${primary.id}`,
    };
  }
  if (reviewCount) {
    return {
      label: "Review historical incidents",
      detail: `${reviewCount} open incident${reviewCount === 1 ? "" : "s"} remain for historical review.`,
      path: "/incidents",
    };
  }
  return {
    label: "Review current anomalies",
    detail: "No current verified faults. Detector output remains available for review.",
    path: "/copilot?view=anomalies",
  };
}

export function priorityLiveIncidentSlice(incidents: LiveIncidentView[]) {
  return priorityLiveIncidents(incidents).slice(0, PRIORITY_LIMIT);
}
