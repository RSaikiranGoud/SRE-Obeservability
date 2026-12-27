import { describe, expect, it } from "vitest";
import { seriesFor } from "../services/mock";
import { defaultQuery } from "../services/mock/data";
import {
  encodeCustomRange,
  parseRange,
  rangeSeconds,
} from "../features/time/timeRange";
import { liveWindow } from "../services/prometheus";

describe("time range windows", () => {
  it("keeps short, long and custom windows distinct", () => {
    expect(parseRange("Last 5 minutes").minutes).toBe(5);
    expect(parseRange("Last 30 days").minutes).toBe(43200);
    expect(rangeSeconds("Last 6 hours")).toBe(21600);
    const custom = encodeCustomRange(
      Date.parse("2026-12-01T08:00:00Z"),
      Date.parse("2026-12-01T09:30:00Z"),
    );
    expect(parseRange(custom).minutes).toBe(90);
    expect(
      seriesFor(defaultQuery, "Production", "Last 5 minutes")[0].times[0],
    ).not.toEqual(
      seriesFor(defaultQuery, "Production", "Last 30 days")[0].times[0],
    );
    const week = liveWindow("Last 7 days", 1796205000234);
    expect(week.end - week.start).toBe(7 * 86400);
  });
});
