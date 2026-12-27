import { describe, expect, it } from "vitest";
import {
  formatRefreshTimestamp,
  normalizeRefreshInterval,
  refreshIntervalMs,
} from "../features/refresh/intervals";

describe("refresh intervals", () => {
  it("maps legacy paused and 10s values onto the standard intervals", () => {
    expect(normalizeRefreshInterval("Paused")).toBe("Off");
    expect(normalizeRefreshInterval("10s")).toBe("15s");
    expect(normalizeRefreshInterval("30s")).toBe("30s");
    expect(normalizeRefreshInterval(undefined)).toBe("30s");
  });

  it("returns bounded polling intervals and disables Off", () => {
    expect(refreshIntervalMs("Off")).toBe(false);
    expect(refreshIntervalMs("Paused")).toBe(false);
    expect(refreshIntervalMs("15s")).toBe(15_000);
    expect(refreshIntervalMs("30s")).toBe(30_000);
    expect(refreshIntervalMs("1m")).toBe(60_000);
    expect(refreshIntervalMs("5m")).toBe(300_000);
    expect(refreshIntervalMs("15m")).toBe(900_000);
  });

  it("formats the last successful refresh timestamp", () => {
    expect(formatRefreshTimestamp(null)).toBe("Not yet refreshed");
    expect(formatRefreshTimestamp(Date.UTC(2026, 11, 26, 4, 0, 0))).toBe("04:00:00 UTC");
  });
});
