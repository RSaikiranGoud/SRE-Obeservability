import { describe, expect, it } from "vitest";
import { applyTransforms } from "../features/dashboards/panelTransforms";
import { formatPanelValue, unitChoice } from "../features/dashboards/panelUnits";

const series = [
  {
    name: "worker-03",
    times: ["2026-12-01T09:59:00Z", "2026-12-01T10:00:00Z"],
    values: [80, 92.8],
  },
  {
    name: "worker-02",
    times: ["2026-12-01T09:59:00Z", "2026-12-01T10:00:00Z"],
    values: [60, 65.1],
  },
];

describe("studio units and transformations", () => {
  it("maps stored unit suffixes onto the standard unit list", () => {
    expect(unitChoice("%")).toBe("percent");
    expect(unitChoice("ms")).toBe("ms");
    expect(formatPanelValue(92.8, "%", 1)).toBe("92.8%");
    expect(formatPanelValue(1536, "bytes", 1)).toBe("1.5 KB");
    expect(formatPanelValue(1500, "ms", 1)).toBe("1.5 s");
    expect(formatPanelValue(120, "ms", 1)).toBe("120.0 ms");
    expect(unitChoice("bytes")).toBe("bytes");
    expect(unitChoice("short")).toBe("short");
  });
  it("renames labels and merges aligned series", () => {
    expect(
      applyTransforms(series, [{ id: "fieldsToLabels", field: "instance" }]).map(
        (item) => item.name,
      ),
    ).toEqual(["instance=worker-03", "instance=worker-02"]);
    expect(
      applyTransforms(series, [{ id: "labelsToFields", field: "prefix" }]).map(
        (item) => item.name,
      ),
    ).toEqual(["worker", "worker"]);
    expect(applyTransforms(series, [{ id: "merge" }])[0].times).toEqual(
      series[0].times,
    );
  });
  it("hides, groups and limits series", () => {
    expect(
      applyTransforms(series, [{ id: "hide", matcher: "worker-02" }]).map(
        (item) => item.name,
      ),
    ).toEqual(["worker-03"]);
    expect(
      applyTransforms(series, [
        { id: "groupBy", field: "prefix", reduction: "maximum" },
      ]),
    ).toEqual([
      {
        name: "worker",
        times: series[0].times,
        values: [80, 92.8],
      },
    ]);
    expect(applyTransforms(series, [{ id: "limit", count: 1 }])).toHaveLength(1);
  });
});
