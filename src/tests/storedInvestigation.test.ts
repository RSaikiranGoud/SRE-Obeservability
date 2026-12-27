import { describe, expect, it } from "vitest";
import {
  diagnosisFixture,
  INCIDENT_ID,
  INVESTIGATION_ID,
  investigationFixture,
  rcaFixture,
} from "../services/backend/fixtures";
import { adaptInvestigation } from "../services/backend/adapters";
import { mapStoredInvestigation } from "../services/incidents/investigationView";

const confirmedFixture = {
  ...investigationFixture,
  status: "confirmed",
  rca: {
    ...rcaFixture,
    diagnosis_status: "confirmed",
    confirmed: true,
    most_likely_root_cause: "Container exited with a recorded CrashLoopBackOff waiting reason.",
    root_cause_confidence: 0.9,
  },
  diagnosis: {
    ...investigationFixture.diagnosis,
    source: "deterministic",
    status: "evidence_backed",
  },
  model_source: "deterministic",
};

const probableModelFixture = {
  ...investigationFixture,
  status: "probable",
  rca: {
    ...rcaFixture,
    diagnosis_status: "probable",
    confirmed: false,
    most_likely_root_cause: "Memory growth is the most likely contributor.",
    root_cause_confidence: 0.7,
  },
  diagnosis: {
    ...investigationFixture.diagnosis,
    source: "model",
    status: "unverified_advisory",
    hypotheses: [
      {
        cause: "Cache retention increased working set.",
        evidence_refs: ["evidence.recent.latest"],
        confidence: 0.7,
      },
    ],
  },
  model_source: "model",
};

describe("stored investigation mapping", () => {
  it("preserves backend UUID, revision history and insufficient-evidence status", () => {
    const view = mapStoredInvestigation(adaptInvestigation(investigationFixture));
    expect(view.incidentId).toBe(INCIDENT_ID);
    expect(view.revision).toBe(1);
    expect(view.revisionId).toBe(INVESTIGATION_ID);
    expect(view.diagnosisStatus).toBe("insufficient_evidence");
    expect(view.findingKind).toBe("deterministic");
    expect(view.executedActions).toEqual([]);
    expect(view.revisions).toHaveLength(1);
    expect(view.supportingEvidence[0]?.reference).toBe("evidence.recent.latest");
    expect(view.supportingEvidence[0]?.resourceCompact).toBe("demo/api");
    expect(view.affectedResourcesCompact).toEqual(["demo/api"]);
  });

  it("marks confirmed deterministic findings separately from probable LLM hypotheses", () => {
    const confirmed = mapStoredInvestigation(adaptInvestigation(confirmedFixture));
    const probable = mapStoredInvestigation(adaptInvestigation(probableModelFixture));
    expect(confirmed.diagnosisStatus).toBe("confirmed");
    expect(confirmed.findingKind).toBe("deterministic");
    expect(confirmed.advisory).toBe(false);
    expect(confirmed.rootCause).toContain("CrashLoopBackOff");
    expect(probable.diagnosisStatus).toBe("probable");
    expect(probable.findingKind).toBe("llm_advisory");
    expect(probable.hypotheses[0]?.cause).toContain("Cache retention");
    expect(probable.advisory).toBe(true);
  });

  it("maps a not_investigated payload without inventing RCA", () => {
    const view = mapStoredInvestigation(
      adaptInvestigation({
        incident_id: INCIDENT_ID,
        status: "not_investigated",
        revisions: [],
        legacy_diagnosis: null,
      }),
    );
    expect(view.diagnosisStatus).toBe("not_investigated");
    expect(view.rootCause).toBeNull();
    expect(view.supportingEvidence).toEqual([]);
    expect(view.findingKind).toBe("none");
  });

  it("maps a legacy diagnosis when no investigation revision exists", () => {
    const view = mapStoredInvestigation(
      adaptInvestigation({
        incident_id: INCIDENT_ID,
        status: "not_investigated",
        revisions: [],
        legacy_diagnosis: diagnosisFixture,
      }),
    );
    expect(view.diagnosisStatus).toBe("insufficient_evidence");
    expect(view.rootCause).toBe(rcaFixture.most_likely_root_cause);
    expect(view.findingKind).toBe("deterministic");
    expect(view.executedActions).toEqual([]);
  });
});
