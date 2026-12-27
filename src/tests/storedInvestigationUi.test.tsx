import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StoredInvestigation } from "../components/investigation/StoredInvestigation";
import { adaptInvestigation } from "../services/backend/adapters";
import {
  investigationFixture,
  rcaFixture,
} from "../services/backend/fixtures";

const probableModelInvestigation = {
  ...investigationFixture,
  status: "probable",
  rca: {
    ...rcaFixture,
    diagnosis_status: "probable" as const,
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
import { mapStoredInvestigation } from "../services/incidents/investigationView";

describe("stored investigation UI", () => {
  it("shows insufficient evidence, deterministic source, evidence and advisory actions", () => {
    render(
      <StoredInvestigation
        investigation={mapStoredInvestigation(adaptInvestigation(investigationFixture))}
      />,
    );
    expect(screen.getByText("Insufficient evidence")).toBeVisible();
    expect(screen.getByText("Deterministic finding")).toBeVisible();
    expect(screen.getByText("STORED RECORD")).toBeVisible();
    expect(screen.queryByText("VERIFIED RECORD")).not.toBeInTheDocument();
    expect(screen.getByText(rcaFixture.most_likely_root_cause)).toBeVisible();
    expect(screen.getByText("Primary root cause")).toBeVisible();
    expect(screen.getByText("evidence.recent.latest")).toBeVisible();
    expect(screen.getAllByText(/demo\/api/).length).toBeGreaterThan(0);
    expect(screen.getByText("Inspect allocation profile")).toBeVisible();
    expect(screen.getAllByText(/advisory/i).length).toBeGreaterThan(0);
    expect(screen.getByText("Executed actions: none")).toBeVisible();
    expect(screen.getByText("Model")).toBeVisible();
    expect(screen.getByText("Duration")).toBeVisible();
    expect(screen.getByText("Token usage")).toBeVisible();
    expect(screen.queryByText("INC-2041")).not.toBeInTheDocument();
    expect(screen.queryByText("SIMULATED")).not.toBeInTheDocument();
  });

  it("shows an empty state when no investigation revision exists", () => {
    render(
      <StoredInvestigation
        investigation={mapStoredInvestigation(
          adaptInvestigation({
            incident_id: investigationFixture.incident_id,
            status: "not_investigated",
            revisions: [],
            legacy_diagnosis: null,
          }),
        )}
      />,
    );
    expect(screen.getByRole("heading", { name: "No stored investigation" })).toBeVisible();
    expect(screen.queryByText("INC-2041")).not.toBeInTheDocument();
  });

  it("shows symptoms, contributing factors and correlated incidents when the RCA records them", () => {
    const relatedId = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";
    render(
      <StoredInvestigation
        investigation={mapStoredInvestigation(
          adaptInvestigation({
            ...investigationFixture,
            rca: {
              ...rcaFixture,
              underlying_cause: "The configured dependency Service has no endpoints.",
              symptoms: ["Container exited after repeated timeouts."],
              contributing_factors: ["Readiness probe failed while the dependency was empty."],
              correlated_incident_ids: [investigationFixture.incident_id, relatedId],
              primary_incident_id: investigationFixture.incident_id,
            },
          }),
        )}
      />,
    );
    expect(screen.getByText("The configured dependency Service has no endpoints.")).toBeVisible();
    expect(screen.getByText("Related symptoms")).toBeVisible();
    expect(screen.getByText("Container exited after repeated timeouts.")).toBeVisible();
    expect(screen.getByText("Contributing factors")).toBeVisible();
    expect(screen.getByText("Readiness probe failed while the dependency was empty.")).toBeVisible();
    expect(screen.getByText("Correlated incidents")).toBeVisible();
    expect(screen.getByText(relatedId)).toBeVisible();
  });

  it("labels probable LLM hypotheses as advisory", () => {
    render(
      <StoredInvestigation
        investigation={mapStoredInvestigation(adaptInvestigation(probableModelInvestigation))}
      />,
    );
    expect(screen.getByText("Probable cause")).toBeVisible();
    expect(screen.getByText("LLM-generated hypothesis")).toBeVisible();
    expect(screen.getByText("Cache retention increased working set.")).toBeVisible();
    expect(screen.queryByText("Deterministic finding")).not.toBeInTheDocument();
  });
});
