import type { BackendInvestigation } from "../backend/adapters";
import {
  compactLiveResourceLabel,
  formatBackendTimestamp,
  liveResourceLabel,
} from "./mapping";

export type DiagnosisStatus =
  | "confirmed"
  | "probable"
  | "insufficient_evidence"
  | "not_investigated";

export type FindingKind = "deterministic" | "llm_advisory" | "none";

export type StoredHypothesis = {
  cause: string;
  evidenceRefs: string[];
  confidence: number | null;
};

export type StoredEvidence = {
  reference: string;
  observedAt: string | null;
  resource: string;
  resourceCompact: string;
  value: string;
};

export type StoredRevision = {
  id: string;
  revision: number;
  createdAt: string;
  status: string;
  supersedes: string | null;
};

export type StoredInvestigationView = {
  incidentId: string;
  revision: number | null;
  revisionId: string | null;
  createdAt: string | null;
  observedAt: string | null;
  diagnosisStatus: DiagnosisStatus;
  findingKind: FindingKind;
  advisory: boolean;
  rootCause: string | null;
  confidence: number | null;
  impact: string | null;
  uncertainty: string | null;
  affectedResources: string[];
  affectedResourcesCompact: string[];
  relatedResources: string[];
  relatedResourcesCompact: string[];
  supportingEvidence: StoredEvidence[];
  missingEvidence: string[];
  hypotheses: StoredHypothesis[];
  alternativeHypotheses: string[];
  diagnosticActions: string[];
  recommendedActions: string[];
  verificationSteps: string[];
  executedActions: unknown[];
  revisions: StoredRevision[];
  provider: string | null;
  modelName: string | null;
  durationMs: number | null;
  tokenUsage: { prompt?: number; completion?: number; total?: number } | null;
  symptoms: string[];
  contributingFactors: string[];
  underlyingCause: string | null;
  correlatedIncidentIds: string[];
  primaryIncidentId: string | null;
};

const DIAGNOSIS_STATUSES = new Set<DiagnosisStatus>([
  "confirmed",
  "probable",
  "insufficient_evidence",
  "not_investigated",
]);

export const DIAGNOSIS_STATUS_LABEL: Record<DiagnosisStatus, string> = {
  confirmed: "Confirmed finding",
  probable: "Probable cause",
  insufficient_evidence: "Insufficient evidence",
  not_investigated: "Not investigated",
};

export const FINDING_KIND_LABEL: Record<Exclude<FindingKind, "none">, string> = {
  deterministic: "Deterministic finding",
  llm_advisory: "LLM-generated hypothesis",
};

function asDiagnosisStatus(value: string | undefined): DiagnosisStatus {
  if (value && DIAGNOSIS_STATUSES.has(value as DiagnosisStatus)) {
    return value as DiagnosisStatus;
  }
  return "not_investigated";
}

function resourceEntries(value: unknown): Record<string, string> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    );
    if (entries.length) return Object.fromEntries(entries);
  }
  return null;
}

function formatResource(value: unknown): string {
  const entries = resourceEntries(value);
  if (entries) return liveResourceLabel(entries);
  if (typeof value === "string" && value.trim()) return value;
  return "Unspecified resource";
}

function formatCompactResource(value: unknown): string {
  const entries = resourceEntries(value);
  if (entries) return compactLiveResourceLabel(entries);
  return formatResource(value);
}

function formatUnknown(value: unknown): string {
  if (value == null) return "Unavailable";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return "Unavailable";
  }
}

function formatObservedAt(value: number | string | null): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return formatBackendTimestamp(value);
  }
  if (typeof value === "string" && value.trim()) return value;
  return null;
}

function parseHypotheses(value: unknown[] | undefined): StoredHypothesis[] {
  if (!value) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    if (typeof row.cause !== "string" || !row.cause.trim()) return [];
    const evidenceRefs = Array.isArray(row.evidence_refs)
      ? row.evidence_refs.filter((ref): ref is string => typeof ref === "string")
      : [];
    const confidence =
      typeof row.confidence === "number" && Number.isFinite(row.confidence)
        ? row.confidence
        : null;
    return [{ cause: row.cause, evidenceRefs, confidence }];
  });
}

function findingKind(investigation: BackendInvestigation): FindingKind {
  const diagnosis = investigation.diagnosis ?? investigation.legacy_diagnosis ?? undefined;
  const rca = investigation.rca ?? diagnosis?.rca;
  if (investigation.status === "not_investigated" && !rca && !diagnosis) return "none";
  const source = investigation.model_source ?? diagnosis?.source ?? "";
  if (source === "model") return "llm_advisory";
  if (!rca && !diagnosis) return "none";
  return "deterministic";
}

export function mapStoredInvestigation(
  investigation: BackendInvestigation,
): StoredInvestigationView {
  const diagnosis = investigation.diagnosis ?? investigation.legacy_diagnosis ?? undefined;
  const rca = investigation.rca ?? diagnosis?.rca;
  const status = asDiagnosisStatus(
    rca?.diagnosis_status ?? investigation.status,
  );
  const kind = findingKind(investigation);
  const createdAt =
    investigation.created_at != null
      ? formatBackendTimestamp(investigation.created_at)
      : null;
  const observedAt =
    investigation.observed_at != null
      ? formatBackendTimestamp(investigation.observed_at)
      : rca?.observed_at != null
        ? formatBackendTimestamp(rca.observed_at)
        : null;

  return {
    incidentId: investigation.incident_id,
    revision: investigation.revision ?? null,
    revisionId: investigation.id ?? null,
    createdAt,
    observedAt,
    diagnosisStatus: status,
    findingKind: kind,
    advisory: kind === "llm_advisory",
    rootCause: rca?.most_likely_root_cause ?? null,
    confidence: rca?.root_cause_confidence ?? null,
    impact: rca?.observed_impact ?? diagnosis?.impact ?? null,
    uncertainty: rca?.uncertainty ?? diagnosis?.uncertainty ?? null,
    affectedResources: (rca?.affected_resources ?? []).map(formatResource),
    affectedResourcesCompact: (rca?.affected_resources ?? []).map(formatCompactResource),
    relatedResources: (rca?.related_resources ?? []).map(formatResource),
    relatedResourcesCompact: (rca?.related_resources ?? []).map(formatCompactResource),
    supportingEvidence: (rca?.supporting_evidence ?? []).map((row) => ({
      reference: row.reference,
      observedAt: formatObservedAt(row.observed_at),
      resource: formatResource(row.resource),
      resourceCompact: formatCompactResource(row.resource),
      value: formatUnknown(row.value),
    })),
    missingEvidence: (rca?.missing_evidence ?? []).map(formatUnknown),
    hypotheses: parseHypotheses(diagnosis?.hypotheses),
    alternativeHypotheses: rca?.alternative_hypotheses ?? diagnosis?.alternatives ?? [],
    diagnosticActions: rca?.recommended_diagnostic_actions ?? diagnosis?.investigation_steps ?? [],
    recommendedActions:
      rca?.recommended_remediation ?? diagnosis?.remediation_recommendations ?? [],
    verificationSteps: rca?.verification_steps ?? [],
    executedActions: diagnosis?.executed_actions ?? rca?.executed_actions ?? [],
    provider: diagnosis?.provider ?? investigation.model_source ?? null,
    modelName: diagnosis?.model_name ?? null,
    durationMs: diagnosis?.duration_ms ?? null,
    tokenUsage: diagnosis?.token_usage
      ? {
          prompt: diagnosis.token_usage.prompt_tokens,
          completion: diagnosis.token_usage.completion_tokens,
          total: diagnosis.token_usage.total_tokens,
        }
      : null,
    symptoms: rca?.symptoms ?? [],
    contributingFactors: rca?.contributing_factors ?? [],
    underlyingCause: rca?.underlying_cause ?? rca?.most_likely_root_cause ?? null,
    correlatedIncidentIds: rca?.correlated_incident_ids ?? [],
    primaryIncidentId: rca?.primary_incident_id ?? null,
    revisions: investigation.revisions.map((revision) => ({
      id: revision.id,
      revision: revision.revision,
      createdAt: formatBackendTimestamp(revision.created_at),
      status: revision.status,
      supersedes: revision.supersedes,
    })),
  };
}
