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
    expect(livePanelCatalogueId({ id: "restarts-table", title: "Container restarts by pod" })).toBe("pod-restarts");
    expect(livePanelCatalogueId({ id: "cpu-trend", title: "CPU utilization over time" })).toBe("node-cpu");
    expect(livePanelCatalogueId({ id: "disk-trend", title: "Filesystem utilization over time" })).toBe("node-disk");
    expect(livePanelCatalogueId({ id: "network-trend", title: "Network throughput over time" })).toBe("node-network");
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
    expect(
      parseLiveTelemetrySeries({
        status: "ok",
        data: {
          resultType: "vector",
          result: [{ metric: { namespace: "payments", pod: "api-7d9f" }, value: [1700000000, "3"] }],
        },
      })[0]?.name,
    ).toBe("payments/api-7d9f");
  });

  it("labels node telemetry by instance and keeps the peak filesystem per node", () => {
    expect(
      parseLiveTelemetrySeries(
        {
          status: "ok",
          data: {
            resultType: "vector",
            result: [
              {
                metric: {
                  instance: "192.168.0.80:9100",
                  namespace: "monitoring",
                  pod: "node-exporter-a",
                  mountpoint: "/",
                },
                value: [1700000000, "41.2"],
              },
              {
                metric: {
                  instance: "192.168.0.80:9100",
                  namespace: "monitoring",
                  pod: "node-exporter-a",
                  mountpoint: "/var",
                },
                value: [1700000000, "76.6"],
              },
            ],
          },
        },
        "node-disk",
      ),
    ).toEqual([
      {
        name: "192.168.0.80:9100",
        times: ["2023-11-14T22:13:20.000Z"],
        values: [76.6],
      },
    ]);
  });
});
