import { describe, expect, it } from "vitest";
import { liveStep } from "../features/time/timeRange";
import { isAllowlistedLiveRequest } from "../services/live/allowlist";
import { livePanelCatalogueId, parseLiveTelemetrySeries } from "../services/telemetry/live";

describe("live telemetry catalogue", () => {
  it("keeps live steps on the nginx allowlist", () => {
    expect(liveStep(300)).toBe(30);
    expect(liveStep(900)).toBe(30);
    expect(liveStep(3600)).toBe(30);
    expect(liveStep(21600)).toBe(60);
    expect(liveStep(86400)).toBe(300);
    expect(liveStep(2592000)).toBe(900);
  });

  it("allowlists catalogue queries and rejects client PromQL", () => {
    expect(isAllowlistedLiveRequest("/api/v1/telemetry/catalogue")).toBe(true);
    expect(
      isAllowlistedLiveRequest(
        "/api/v1/telemetry/query?id=cpu&source=prometheus&mode=range&start=1700000000&end=1700003600&step=30",
      ),
    ).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/telemetry/query?query=up")).toBe(false);
    expect(isAllowlistedLiveRequest("/api/v1/query?query=up")).toBe(false);
  });

  it("maps Kubernetes Operations panels by stable identifier", () => {
    expect(livePanelCatalogueId({ id: "ready-nodes", title: "Ready nodes" })).toBe("ready-nodes");
    expect(livePanelCatalogueId({ id: "memory-capacity", title: "Renamed gauge" })).toBe("node-memory");
    expect(livePanelCatalogueId({ id: "workloads-table", title: "Affected workloads" })).toBeUndefined();
    expect(livePanelCatalogueId({ id: "custom", title: "Node CPU utilization" })).toBe("node-cpu");
  });

  it("preserves empty live results without inventing samples", () => {
    expect(parseLiveTelemetrySeries({ status: "empty", data: { result: [] } })).toEqual([]);
    expect(
      parseLiveTelemetrySeries({
        status: "ok",
        data: {
          resultType: "matrix",
          result: [{ metric: { instance: "node-a" }, values: [[1700000000, "12.5"]] }],
        },
      })[0]?.values,
    ).toEqual([12.5]);
  });
});
