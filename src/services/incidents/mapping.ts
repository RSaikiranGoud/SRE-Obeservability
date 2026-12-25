import type { BackendAnomaly, BackendIncident } from "../backend/adapters";
import { incidentProvenance } from "../backend/adapters";

export const LIVE_UNSUPPORTED_ACTIONS = {
  owner: "Owner changes are unavailable in live mode because the backend does not store incident owners.",
  notes: "Investigation notes are unavailable in live mode because the backend does not store operator notes.",
  acknowledge:
    "Acknowledgements and console lifecycle actions are unavailable in live mode. Backend incidents use open, resolved and retired states only.",
  resolution:
    "Manual resolution is unavailable in live mode. The backend resolves or retires incidents from scan evidence.",
} as const;

export function formatBackendTimestamp(unix: number): string {
  return new Date(unix * 1000).toISOString().replace(".000Z", "Z");
}

export function liveSeverityLabel(severity: BackendAnomaly["severity"]): "Critical" | "Warning" {
  return severity === "critical" ? "Critical" : "Warning";
}

export function liveResourceLabel(resource: Record<string, string>): string {
  return Object.entries(resource)
    .map(([key, value]) => `${key}=${value}`)
    .join(", ");
}

export function compactLiveResourceLabel(resource: Record<string, string>): string {
  const namespace = resource.namespace?.trim();
  const name =
    resource.pod?.trim() ||
    resource.name?.trim() ||
    resource.deployment?.trim() ||
    resource.workload?.trim() ||
    resource.container?.trim() ||
    resource.node?.trim();
  if (namespace && name) return `${namespace}/${name}`;
  if (name) return name;
  if (namespace) return namespace;
  const first = Object.values(resource).find((value) => value.trim());
  return first ?? "Unspecified resource";
}

export function liveRecoveryStatus(incident: BackendIncident): string {
  if (incident.status === "retired") return "Retired";
  if (incident.status === "resolved") return "Recovered";
  if ((incident.absent_scans ?? 0) > 0) {
    return "Pending retirement after consecutive absent observations";
  }
  if ((incident.clean_scans ?? 0) > 0) {
    return "Recovering after consecutive clean observations";
  }
  return "Active";
}

export function mapLiveIncident(incident: BackendIncident) {
  const provenance = incidentProvenance(incident);
  return {
    id: incident.id,
    fingerprint: incident.fingerprint,
    title: incident.anomaly.summary,
    status: incident.status,
    severity: liveSeverityLabel(incident.anomaly.severity),
    backendSeverity: incident.anomaly.severity,
    category: incident.anomaly.category,
    resource: liveResourceLabel(incident.anomaly.resource),
    resourceCompact: compactLiveResourceLabel(incident.anomaly.resource),
    firstDetected: incident.first_detected,
    lastDetected: incident.last_detected,
    lastObserved: incident.last_observed ?? incident.last_detected,
    resolvedAt: incident.resolved_at ?? null,
    retiredAt: incident.retired_at ?? null,
    occurrences: incident.occurrences,
    started: formatBackendTimestamp(incident.first_detected),
    diagnosisStatus: provenance.diagnosisStatus,
    evidenceRefs: provenance.evidenceRefs,
    executedActions: provenance.executedActions,
    history: incident.history ?? [],
    anomaly: incident.anomaly,
    diagnosis: incident.diagnosis,
    correlation: incident.correlation ?? null,
    recoveryStatus: liveRecoveryStatus(incident),
    cleanScans: incident.clean_scans ?? 0,
    absentScans: incident.absent_scans ?? 0,
  };
}

export function mapLiveAnomaly(anomaly: BackendAnomaly) {
  return {
    fingerprint: anomaly.fingerprint,
    category: anomaly.category,
    severity: liveSeverityLabel(anomaly.severity),
    backendSeverity: anomaly.severity,
    resource: liveResourceLabel(anomaly.resource),
    resourceCompact: compactLiveResourceLabel(anomaly.resource),
    summary: anomaly.summary,
    confidence: anomaly.confidence,
    uncertainty: anomaly.uncertainty,
    evidence: anomaly.evidence,
  };
}

export type LiveIncidentView = ReturnType<typeof mapLiveIncident>;
export type LiveAnomalyView = ReturnType<typeof mapLiveAnomaly>;
