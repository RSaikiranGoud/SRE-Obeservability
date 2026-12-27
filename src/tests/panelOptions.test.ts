import { describe, expect, it } from "vitest";
import {
  applyOverrides,
  overrideColors,
  paletteColors,
} from "../features/dashboards/panelOptions";

const series = [
  {
    name: "worker-03",
    times: ["2026-12-01T10:00:00Z"],
    values: [91],
  },
];

describe("panel display options", () => {
  it("renames matching series and keeps unmatched series", () => {
    expect(
      applyOverrides(series, [
        { matcher: "worker-03", displayName: "Search worker" },
      ])[0].name,
    ).toBe("Search worker");
    expect(applyOverrides(series, [{ matcher: "sql" }])[0].name).toBe(
      "worker-03",
    );
  });
  it("maps override colours onto the visible series name", () => {
    expect(
      overrideColors(series, [
        { matcher: "worker-03", displayName: "Search worker", color: "#ff0000" },
      ]),
    ).toEqual({ "Search worker": "#ff0000" });
  });
  it("returns the selected palette", () => {
    expect(paletteColors("Ocean", "dark")[0]).toBe("#3aa0c8");
  });
});
