import { describe, expect, it } from "vitest";
import { mapLiveLogs } from "../services/logs/live";
import { isAllowlistedLiveRequest } from "../services/live/allowlist";

describe("live logs", () => {
  it("allowlists incident-scoped log reads and rejects LogQL", () => {
    expect(isAllowlistedLiveRequest("/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/logs")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/logs?query={job=\"x\"}")).toBe(false);
    expect(isAllowlistedLiveRequest("/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/logs", "POST")).toBe(false);
  });

  it("maps redacted Loki evidence", () => {
    const logs = mapLiveLogs({
      status: "collected",
      excerpt: "error contacting dependency",
      untrusted: true,
      signals: { error_count: 1, warning_count: 0 },
    });
    expect(logs.errorCount).toBe(1);
    expect(logs.untrusted).toBe(true);
  });
});
