import { describe, expect, it } from "vitest";
import { adaptIncident } from "../services/backend/adapters";
import { incidentFixture } from "../services/backend/fixtures";
import { compactLiveResourceLabel, mapLiveIncident } from "../services/incidents/mapping";
import {
  affectedLiveResources,
  currentLiveFaults,
  historicalReviewIncidents,
  liveCommandStatus,
  liveNextAction,
  priorityLiveIncidentSlice,
  priorityLiveIncidents,
} from "../features/overview/liveCommandState";

const warning = mapLiveIncident(adaptIncident(incidentFixture));
const critical = mapLiveIncident(
  adaptIncident({
    ...incidentFixture,
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    last_detected: 1800000400,
    fingerprint: "critical-fingerprint",
    anomaly: {
      ...incidentFixture.anomaly,
      fingerprint: "critical-fingerprint",
      severity: "critical",
      summary: "Crash looping",
    },
  }),
);

describe("live command centre state", () => {
  it("compacts Kubernetes resource labels without dropping the full identity", () => {
    expect(
      compactLiveResourceLabel({
        namespace: "payments",
        pod: "api-7d9f",
        container: "api",
      }),
    ).toBe("payments/api-7d9f");
    expect(warning.resource).toContain("namespace=demo");
    expect(warning.resourceCompact).toBe("demo/api");
  });

  it("prioritises critical live incidents and keeps the command centre list short", () => {
    const ranked = priorityLiveIncidents([warning, critical]);
    expect(ranked[0]?.id).toBe(critical.id);
    expect(priorityLiveIncidentSlice(Array.from({ length: 9 }, () => warning))).toHaveLength(6);
    expect(liveCommandStatus(ranked, [])).toBe("critical");
    expect(affectedLiveResources(ranked).map((item) => item.resource)).toContain("demo/api");
    expect(liveNextAction(critical).path).toBe(`/incidents/${critical.id}`);
    expect(liveNextAction(undefined, 52).path).toBe("/incidents");
  });

  it("separates current detector faults from historical review incidents", () => {
    const anomaly = {
      fingerprint: warning.fingerprint,
      category: warning.category,
      severity: warning.severity,
      backendSeverity: warning.backendSeverity,
      resource: warning.resource,
      resourceCompact: warning.resourceCompact,
      summary: warning.title,
      confidence: 0.9,
      uncertainty: "",
      evidence: warning.anomaly.evidence,
    };
    expect(currentLiveFaults([warning, critical], [anomaly]).map((item) => item.id)).toEqual([
      warning.id,
    ]);
    expect(historicalReviewIncidents([warning, critical], [anomaly]).map((item) => item.id)).toEqual([
      critical.id,
    ]);
    expect(liveCommandStatus([], [])).toBe("healthy");
  });
});
