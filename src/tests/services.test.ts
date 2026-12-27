import { describe, expect, it } from "vitest";
import {
  intelligenceService,
  seriesFor,
  telemetryService,
} from "../services/mock";
import { defaultQuery } from "../services/mock/data";
describe("coherent deterministic telemetry", () => {
  it("retains the same samples across repeated renders", () => {
    expect(seriesFor(defaultQuery)).toEqual(seriesFor(defaultQuery));
  });
  it("contains memory pressure, restart evidence and missing samples", () => {
    expect(seriesFor(defaultQuery)[0].values.slice(-1)[0]).toBeGreaterThan(85);
    expect(
      seriesFor("kube_pod_container_status_restarts_total")[0].values.slice(
        -1,
      )[0],
    ).toBe(3);
    expect(seriesFor(defaultQuery)[2].values).toContain(null);
    expect(
      seriesFor('node_memory_MemAvailable_bytes{instance="worker-03"}').map(
        (series) => series.name,
      ),
    ).toEqual(["worker-03"]);
  });
  it("changes environment and time window deterministically", () => {
    expect(seriesFor(defaultQuery, "Staging")[0].values).not.toEqual(
      seriesFor(defaultQuery)[0].values,
    );
    expect(
      seriesFor(defaultQuery, "Production", "Last 1 hour")[0].times,
    ).not.toEqual(seriesFor(defaultQuery)[0].times);
  });
  it("rejects invalid expressions and supports instant mode", async () => {
    await expect(
      telemetryService.query(
        { expression: "invalid(", mode: "range", step: 30, source: "demo" },
        "Production",
        "Last 6 hours",
      ),
    ).rejects.toThrow();
    const data = await telemetryService.query(
      { expression: defaultQuery, mode: "instant", step: 30, source: "demo" },
      "Production",
      "Last 6 hours",
    );
    expect(data[0].values).toHaveLength(1);
  });
  it("makes uncertainty and evidence explicit", async () => {
    const r = await intelligenceService.investigate(
      "Why did memory rise?",
      "worker-03",
    );
    expect(r.evidence).toHaveLength(3);
    expect(r.uncertainty).toContain("does not establish causation");
    expect(r.synopsis).toContain("worker-03");
  });
});
