import { describe, expect, it } from "vitest";
import { liveRuntimeBanner, liveRuntimeFooter } from "../services/live/runtimeStatus";
import { formatEstateHealth } from "../services/overview/estateHealth";

describe("live runtime status", () => {
  it("reports actual integration flags instead of outdated disabled copy", () => {
    const capabilities = {
      telemetry_query: true,
      alertmanager_query: true,
      inventory_query: true,
      loki_query: true,
      live_investigate: false,
      analysis_run: false,
    };
    expect(liveRuntimeBanner(capabilities, false, "Operator")).toContain("Prometheus catalogue on");
    expect(liveRuntimeBanner(capabilities, false, "Operator")).toContain("Investigation writes disabled");
    expect(liveRuntimeFooter(capabilities, false)).toContain("catalogue on");
    expect(liveRuntimeFooter(capabilities, false)).not.toContain("flags remain off");
  });

  it("formats estate health from live source values and keeps missing sources unavailable", () => {
    expect(
      formatEstateHealth(
        { readyNodes: 6, cpuPercent: 29.4, memoryPercent: 42.2, inventoryNodes: 6 },
        "ready",
      ),
    ).toBe("6 ready · CPU 29% · memory 42% · 6 nodes");
    expect(
      formatEstateHealth(
        { readyNodes: null, cpuPercent: 29, memoryPercent: null, inventoryNodes: 6 },
        "ready",
      ),
    ).toContain("ready nodes Unavailable");
    expect(formatEstateHealth(undefined, "error")).toBe("Unavailable");
  });
});
