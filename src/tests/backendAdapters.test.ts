import { describe, expect, it } from "vitest";
import {
  adaptIncident,
  adaptIncidentList,
  adaptInvestigation,
  incidentProvenance,
  investigationProvenance,
} from "../services/backend/adapters";
import { ContractError } from "../services/backend/errors";
import {
  incidentDetailFixture,
  incidentFixture,
  investigationFixture,
  INCIDENT_ID,
} from "../services/backend/fixtures";

describe("backend contract adapters", () => {
  it("preserves backend UUIDs, lifecycle states and RCA provenance", () => {
    const incident = adaptIncident(incidentDetailFixture);
    expect(incident.id).toBe(INCIDENT_ID);
    expect(incident.status).toBe("open");
    expect(incident.diagnosis?.rca?.supporting_evidence[0]?.reference).toBe(
      "evidence.recent.latest",
    );
    expect(incident.diagnosis?.executed_actions).toEqual([]);
    expect(incidentProvenance(incident)).toMatchObject({
      id: INCIDENT_ID,
      status: "open",
      diagnosisStatus: "insufficient_evidence",
      evidenceRefs: ["evidence.recent.latest"],
      executedActions: [],
    });
  });

  it("rejects demo incident identifiers and rewritten lifecycle states", () => {
    expect(() =>
      adaptIncident({ ...incidentFixture, id: "INC-2041" }),
    ).toThrow(ContractError);
    expect(() =>
      adaptIncident({ ...incidentFixture, status: "Investigating" }),
    ).toThrow(ContractError);
  });

  it("rejects unknown incident fields and executed remediation", () => {
    expect(() =>
      adaptIncident({ ...incidentFixture, owner: "Alex Morgan" }),
    ).toThrow(ContractError);
    expect(() =>
      adaptIncident({
        ...incidentFixture,
        diagnosis: {
          ...incidentFixture.diagnosis,
          executed_actions: ["restarted pod"],
        },
      }),
    ).toThrow(ContractError);
  });

  it("keeps investigation revisions bound to the backend incident UUID", () => {
    const investigation = adaptInvestigation(investigationFixture);
    expect(investigation.incident_id).toBe(INCIDENT_ID);
    expect(investigation.rca?.diagnosis_status).toBe("insufficient_evidence");
    expect(investigationProvenance(investigation).evidenceRefs).toEqual([
      "evidence.recent.latest",
    ]);
  });

  it("validates incident list envelopes", () => {
    expect(adaptIncidentList({ items: [incidentFixture] })).toHaveLength(1);
    expect(() => adaptIncidentList({ items: [incidentFixture], total: 1 })).toThrow(
      ContractError,
    );
  });

  it("accepts current backend diagnosis fields without rewriting provenance", () => {
    const incident = adaptIncident({
      ...incidentDetailFixture,
      diagnosis: {
        ...incidentDetailFixture.diagnosis,
        investigation_passes: 2,
        recommendation_policy: "scenario_evidence_playbook",
      },
    });
    expect(incident.diagnosis?.investigation_passes).toBe(2);
    expect(incident.diagnosis?.rca?.supporting_evidence[0]?.reference).toBe(
      "evidence.recent.latest",
    );
  });

  it("accepts Stage F routing and LiteLLM token usage details", () => {
    const incident = adaptIncident({
      ...incidentDetailFixture,
      diagnosis: {
        ...incidentDetailFixture.diagnosis,
        routing: "missing_critical_telemetry",
        provider: "litellm",
        model_name: "gemini/gemini-3.5-flash-lite",
        duration_ms: 2562.67,
        token_usage: {
          prompt_tokens: 1001,
          completion_tokens: 299,
          total_tokens: 1300,
          prompt_tokens_details: { text_tokens: 1001 },
          completion_tokens_details: { text_tokens: 299 },
        },
      },
    });
    expect(incident.diagnosis?.routing).toBe("missing_critical_telemetry");
    expect(incident.diagnosis?.token_usage?.total_tokens).toBe(1300);
    expect(incident.diagnosis?.executed_actions).toEqual([]);
  });
});
