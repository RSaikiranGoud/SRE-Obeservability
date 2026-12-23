export const INCIDENT_ID = "3fa85f64-5717-4562-b3fc-2c963f66afa6";
export const INVESTIGATION_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

export const healthFixture = {
  status: "alive",
  version: "0.2.1",
  mode: "read_only",
};

export const anomalyFixture = {
  category: "memory_growth",
  severity: "warning",
  resource: { namespace: "demo", pod: "api" },
  summary: "Memory growing",
  evidence: { recent: { latest: 200, samples: 12 } },
  confidence: 0.65,
  uncertainty: "Metrics indicate a probable condition; cause is unconfirmed.",
  fingerprint: "abc123",
};

export const rcaFixture = {
  schema_version: "0.2.0",
  incident_summary: "Memory growing",
  affected_resources: [{ namespace: "demo", pod: "api" }],
  related_resources: [],
  observed_impact: "Memory pressure may affect availability.",
  most_likely_root_cause:
    "The observed anomaly is established; its initiating cause is not established by the available evidence.",
  supporting_evidence: [
    {
      reference: "evidence.recent.latest",
      observed_at: 1800000000,
      resource: { namespace: "demo", pod: "api" },
      value: 200,
    },
  ],
  alternative_hypotheses: ["Cache growth"],
  root_cause_confidence: 0.3,
  diagnosis_status: "insufficient_evidence",
  confirmed: false,
  missing_evidence: [],
  uncertainty: "Allocation profile not supplied",
  recommended_diagnostic_actions: ["Inspect allocation profile"],
  recommended_remediation: ["Review retention after confirming allocations"],
  verification_steps: [
    "Verify no new OOM termination and compare working-set trend with limits across subsequent scans.",
  ],
  observed_at: 1800000000,
  scenario: "memory",
  connectivity_tests_performed: false,
  executed_actions: [],
};

export const diagnosisFixture = {
  source: "deterministic",
  status: "evidence_backed",
  impact: "Memory growing",
  hypotheses: [],
  alternatives: ["Workload variation", "Telemetry or exporter fault"],
  investigation_steps: ["Inspect allocation profile"],
  remediation_recommendations: ["Review retention after confirming allocations"],
  uncertainty: "Metrics indicate a probable condition; cause is unconfirmed.",
  executed_actions: [],
  rca: rcaFixture,
  context_version: "0.2.0",
  investigation_passes: 1,
};

export const incidentFixture = {
  id: INCIDENT_ID,
  fingerprint: "abc123",
  status: "open",
  first_detected: 1800000000,
  last_detected: 1800000300,
  last_observed: 1800000300,
  resolved_at: null,
  clean_scans: 0,
  occurrences: 2,
  anomaly: anomalyFixture,
  diagnosis: diagnosisFixture,
  last_investigated: 1800000300,
  investigation_revision: 1,
};

export const incidentDetailFixture = {
  ...incidentFixture,
  history: [
    {
      at: 1800000000,
      event: "detected",
      data: { anomaly: anomalyFixture },
    },
  ],
};

export const investigationFixture = {
  incident_id: INCIDENT_ID,
  id: INVESTIGATION_ID,
  revision: 1,
  created_at: 1800000300,
  status: "insufficient_evidence",
  supersedes: null,
  rca: rcaFixture,
  diagnosis: diagnosisFixture,
  evidence: { recent: { latest: 200, samples: 12 } },
  model_source: "deterministic",
  observed_at: 1800000300,
  revisions: [
    {
      id: INVESTIGATION_ID,
      revision: 1,
      created_at: 1800000300,
      status: "insufficient_evidence",
      supersedes: null,
    },
  ],
};
