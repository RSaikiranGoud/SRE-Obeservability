import { z } from "zod";

const uuid = z.uuid();
const unixTime = z.number().finite();

export const backendIncidentStatusSchema = z.enum(["open", "resolved", "retired"]);
export const backendSeveritySchema = z.enum(["critical", "warning"]);
export const diagnosisStatusSchema = z.enum([
  "confirmed",
  "probable",
  "insufficient_evidence",
]);

export const backendAnomalySchema = z.strictObject({
  category: z.string().min(1),
  severity: backendSeveritySchema,
  resource: z.record(z.string(), z.string()),
  summary: z.string(),
  evidence: z.record(z.string(), z.unknown()),
  confidence: z.number().min(0).max(1),
  uncertainty: z.string(),
  fingerprint: z.string().min(1),
});

export const rcaEvidenceSchema = z.strictObject({
  reference: z.string().min(1),
  observed_at: z.union([unixTime, z.string()]).nullable(),
  resource: z.unknown(),
  value: z.unknown(),
});

export const rcaReportSchema = z
  .object({
    schema_version: z.string().min(1),
    incident_summary: z.string(),
    affected_resources: z.array(z.unknown()),
    related_resources: z.array(z.unknown()),
    observed_impact: z.string(),
    most_likely_root_cause: z.string(),
    supporting_evidence: z.array(rcaEvidenceSchema),
    alternative_hypotheses: z.array(z.string()),
    root_cause_confidence: z.number().min(0).max(1),
    diagnosis_status: diagnosisStatusSchema,
    confirmed: z.boolean(),
    missing_evidence: z.array(z.unknown()),
    uncertainty: z.string(),
    recommended_diagnostic_actions: z.array(z.string()),
    recommended_remediation: z.array(z.string()),
    verification_steps: z.array(z.string()),
    observed_at: unixTime,
    scenario: z.string(),
    connectivity_tests_performed: z.boolean(),
    executed_actions: z.array(z.unknown()).max(0),
    symptoms: z.array(z.string()).optional(),
    contributing_factors: z.array(z.string()).optional(),
    underlying_cause: z.string().nullable().optional(),
    correlated_incident_ids: z.array(z.string()).optional(),
    primary_incident_id: z.string().nullable().optional(),
  })
  .strict();

export const diagnosisSchema = z
  .object({
    source: z.string().min(1),
    status: z.string().min(1),
    impact: z.string().optional(),
    hypotheses: z.array(z.unknown()).optional(),
    alternatives: z.array(z.string()).optional(),
    investigation_steps: z.array(z.string()).optional(),
    remediation_recommendations: z.array(z.string()).optional(),
    uncertainty: z.string().optional(),
    executed_actions: z.array(z.unknown()).max(0),
    rca: rcaReportSchema.optional(),
    context_version: z.string().optional(),
    evidence_requests: z.array(z.string()).optional(),
    investigation_passes: z.number().int().positive().optional(),
    root_cause: z.unknown().optional(),
    evidence_version: z.number().int().optional(),
    facts_hash: z.string().optional(),
    recommendation_policy: z.string().optional(),
    provider: z.string().optional(),
    model_name: z.string().nullable().optional(),
    duration_ms: z.number().nonnegative().optional(),
    routing: z.string().optional(),
    token_usage: z
      .object({
        prompt_tokens: z.number().int().nonnegative().optional(),
        completion_tokens: z.number().int().nonnegative().optional(),
        total_tokens: z.number().int().nonnegative().optional(),
        prompt_tokens_details: z.record(z.string(), z.unknown()).optional(),
        completion_tokens_details: z.record(z.string(), z.unknown()).optional(),
      })
      .optional(),
    investigation_group: z
      .strictObject({
        id: z.string().min(1),
        scope: z.string().min(1),
        member_count: z.number().int().nonnegative(),
        individual_cause_confirmed: z.boolean(),
      })
      .optional(),
  })
  .strict();

export const backendIncidentSchema = z
  .object({
    id: uuid,
    fingerprint: z.string().min(1),
    status: backendIncidentStatusSchema,
    first_detected: unixTime,
    last_detected: unixTime,
    last_observed: unixTime.optional(),
    resolved_at: unixTime.nullable().optional(),
    retired_at: unixTime.optional(),
    clean_scans: z.number().int().nonnegative().optional(),
    occurrences: z.number().int().nonnegative(),
    anomaly: backendAnomalySchema,
    diagnosis: diagnosisSchema.optional(),
    last_investigated: unixTime.optional(),
    investigation_revision: z.number().int().positive().optional(),
    classification: z.string().optional(),
    diagnosis_status: z.string().optional(),
    retirement: z.unknown().optional(),
    absent_scans: z.number().int().nonnegative().optional(),
    correlation: z
      .strictObject({
        group_id: z.string().min(1),
        primary_id: z.string().min(1),
        role: z.enum(["primary", "symptom"]),
        related_ids: z.array(z.string().min(1)),
        reason: z.string().min(1),
        causation_claimed: z.boolean().optional(),
        confidence: z.number().min(0).max(1).optional(),
        timeline: z
          .array(
            z.strictObject({
              id: z.string().min(1),
              category: z.string().nullable().optional(),
              first_detected: unixTime.nullable().optional(),
              last_detected: unixTime.nullable().optional(),
              summary: z.string().nullable().optional(),
            }),
          )
          .optional(),
        operator_notification: z.string().optional(),
        correlated_at: unixTime.nullable().optional(),
      })
      .optional(),
    history: z
      .array(
        z.strictObject({
          at: unixTime,
          event: z.string().min(1),
          data: z.unknown(),
        }),
      )
      .optional(),
  })
  .strict();

export const incidentListSchema = z.strictObject({
  items: z.array(backendIncidentSchema),
});

export const anomalyListSchema = z.strictObject({
  items: z.array(backendAnomalySchema),
  total: z.number().int().nonnegative(),
});

export const healthSchema = z.strictObject({
  status: z.literal("alive"),
  version: z.string().min(1),
  mode: z.literal("read_only"),
});

export const readySchema = z.strictObject({
  status: z.literal("ready"),
});

export const metricsStatusSchema = z
  .object({
    last_scan: unixTime.nullable(),
    error: z.string().nullable(),
    failures: z.record(z.string(), z.string()),
    gaps: z.array(z.unknown()),
    retired_resources: z.array(z.unknown()),
    interface_inventories: z.record(z.string(), z.unknown()),
    unavailable: z.array(z.string()),
    baseline_days_requested: z.number(),
    resolution_seconds: z.number(),
  })
  .strict();

export const investigationRevisionSchema = z.strictObject({
  id: uuid,
  revision: z.number().int().positive(),
  created_at: unixTime,
  status: z.string().min(1),
  supersedes: uuid.nullable(),
});

export const investigationSchema = z
  .object({
    incident_id: uuid,
    status: z.string().min(1),
    revisions: z.array(investigationRevisionSchema),
    id: uuid.optional(),
    revision: z.number().int().positive().optional(),
    created_at: unixTime.optional(),
    supersedes: uuid.nullable().optional(),
    rca: rcaReportSchema.optional(),
    diagnosis: diagnosisSchema.optional(),
    evidence: z.record(z.string(), z.unknown()).optional(),
    model_source: z.string().nullable().optional(),
    observed_at: unixTime.optional(),
    legacy_diagnosis: diagnosisSchema.nullable().optional(),
  })
  .strict();

export const analysisRunSchema = z
  .object({
    status: z.enum(["completed", "degraded"]),
    detected: z.number().int().nonnegative(),
    retired_resources: z.number().int().nonnegative(),
    failures: z.record(z.string(), z.string()),
    unavailable: z.array(z.string()),
    at: unixTime,
  })
  .strict();

export const apiErrorSchema = z
  .object({
    detail: z.union([z.string(), z.array(z.unknown())]),
  })
  .strict();

export const liveCapabilitiesSchema = z.strictObject({
  telemetry_query: z.boolean(),
  alertmanager_query: z.boolean(),
  inventory_query: z.boolean(),
  loki_query: z.boolean(),
  live_investigate: z.boolean(),
  analysis_run: z.boolean(),
});

export const liveSessionSchema = z.strictObject({
  authenticated: z.boolean(),
  authorised: z.boolean(),
  role: z.string().nullable(),
  subject: z.string().optional(),
  name: z.string().optional(),
  capabilities: liveCapabilitiesSchema.optional(),
});

export const authConfigSchema = z.strictObject({
  configured: z.boolean(),
  providerName: z.string().min(1),
  loginPath: z.string().min(1),
});

export type BackendIncident = z.infer<typeof backendIncidentSchema>;
export type BackendAnomaly = z.infer<typeof backendAnomalySchema>;
export type BackendInvestigation = z.infer<typeof investigationSchema>;
export type BackendRcaReport = z.infer<typeof rcaReportSchema>;
