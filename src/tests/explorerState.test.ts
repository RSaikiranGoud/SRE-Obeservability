import { describe, expect, it } from "vitest";
import {
  explorerResultState,
  sourceIsAvailable,
} from "../features/explorer/explorerState";

describe("explorer result states", () => {
  it("treats missing or unreachable sources as unavailable", () => {
    expect(
      sourceIsAvailable(
        [{ name: "Prometheus / prod", status: "Demo available" }],
        "Prometheus / prod",
      ),
    ).toBe(true);
    expect(
      sourceIsAvailable(
        [{ name: "Prometheus / prod", status: "Demo available" }],
        "Thanos",
      ),
    ).toBe(false);
    expect(
      sourceIsAvailable(
        [{ name: "Thanos", status: "Unavailable" }],
        "Thanos",
      ),
    ).toBe(false);
  });

  it("distinguishes unavailable, error, loading, empty and ready", () => {
    expect(
      explorerResultState({
        sourceAvailable: false,
        error: true,
        loading: false,
        seriesCount: 3,
      }),
    ).toBe("unavailable");
    expect(
      explorerResultState({
        sourceAvailable: true,
        error: true,
        loading: false,
        seriesCount: 0,
      }),
    ).toBe("error");
    expect(
      explorerResultState({
        sourceAvailable: true,
        error: false,
        loading: true,
        seriesCount: 0,
      }),
    ).toBe("loading");
    expect(
      explorerResultState({
        sourceAvailable: true,
        error: false,
        loading: false,
        seriesCount: 0,
      }),
    ).toBe("empty");
    expect(
      explorerResultState({
        sourceAvailable: true,
        error: false,
        loading: false,
        seriesCount: 3,
      }),
    ).toBe("ready");
  });
});
