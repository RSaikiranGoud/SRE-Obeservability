import { ContractError } from "./errors";
import {
  analysisRunSchema,
  anomalyListSchema,
  backendIncidentSchema,
  healthSchema,
  incidentListSchema,
  investigationSchema,
  metricsStatusSchema,
  readySchema,
  type BackendAnomaly,
  type BackendIncident,
  type BackendInvestigation,
} from "./schemas";

function parse<T>(
  schema: { parse: (value: unknown) => T; safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } },
  value: unknown,
  label: string,
): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ContractError(
      `Invalid ${label} payload`,
      result.error.issues.map(
        (issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      ),
    );
  }
  return result.data;
}

export function adaptHealth(value: unknown) {
  return parse(healthSchema, value, "health");
}

export function adaptReady(value: unknown) {
  return parse(readySchema, value, "ready");
}

export function adaptMetricsStatus(value: unknown) {
  return parse(metricsStatusSchema, value, "metrics status");
}

export function adaptAnomalyList(value: unknown) {
  return parse(anomalyListSchema, value, "anomaly list");
}

export function adaptIncidentList(value: unknown): BackendIncident[] {
  return parse(incidentListSchema, value, "incident list").items;
}

export function adaptIncident(value: unknown): BackendIncident {
  return parse(backendIncidentSchema, value, "incident");
}

export function adaptInvestigation(value: unknown): BackendInvestigation {
  return parse(investigationSchema, value, "investigation");
}

export function adaptAnalysisRun(value: unknown) {
  return parse(analysisRunSchema, value, "analysis run");
}

export function incidentProvenance(incident: BackendIncident) {
  return {
    id: incident.id,
    fingerprint: incident.fingerprint,
    status: incident.status,
    diagnosisStatus: incident.diagnosis?.rca?.diagnosis_status ?? incident.diagnosis?.status ?? null,
    evidenceRefs:
      incident.diagnosis?.rca?.supporting_evidence.map((row) => row.reference) ??
      [],
    executedActions: incident.diagnosis?.executed_actions ?? [],
  };
}

export function investigationProvenance(investigation: BackendInvestigation) {
  return {
    incidentId: investigation.incident_id,
    revision: investigation.revision ?? null,
    status: investigation.status,
    diagnosisStatus: investigation.rca?.diagnosis_status ?? investigation.status,
    evidenceRefs:
      investigation.rca?.supporting_evidence.map((row) => row.reference) ?? [],
    modelSource: investigation.model_source ?? investigation.diagnosis?.source ?? null,
    executedActions: investigation.diagnosis?.executed_actions ?? investigation.rca?.executed_actions ?? [],
  };
}

export type { BackendAnomaly, BackendIncident, BackendInvestigation };
