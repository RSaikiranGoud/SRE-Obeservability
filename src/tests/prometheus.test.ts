import { describe, expect, it } from "vitest";
import { liveWindow, parsePrometheusMatrix } from "../services/prometheus";

describe("live Prometheus series", () => {
  it("aligns real samples to UTC and represents gaps and non-finite samples as null", () => {
    const window = { start: 120, end: 210, step: 30 };
    const data = parsePrometheusMatrix(
      {
        status: "success",
        data: {
          resultType: "matrix",
          result: [
            {
              metric: {},
              values: [
                [120, "0"],
                [180, "NaN"],
                [210, "32.1"],
              ],
            },
          ],
        },
      },
      window,
    );
    expect(data[0].values).toEqual([0, null, null, 32.1]);
    expect(data[0].times[3]).toBe("1970-01-01T00:03:30.000Z");
  });
  it("uses a bounded, aligned resolution across supported ranges", () => {
    const window = liveWindow("Last 7 days", 1796205000234);
    expect(window.end % window.step).toBe(0);
    expect(window.end - window.start).toBe(7 * 86400);
    expect((window.end - window.start) / window.step).toBe(672);
  });
});
