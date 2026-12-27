import { describe, expect, it } from "vitest";
import { mapLiveAlerts } from "../services/alerts/live";
import { isAllowlistedLiveRequest } from "../services/live/allowlist";

describe("live alerts", () => {
  it("allowlists the read-only alerts path", () => {
    expect(isAllowlistedLiveRequest("/api/v1/alerts")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/alerts", "POST")).toBe(false);
  });

  it("maps Alertmanager payloads into the Sentinel alert contract", () => {
    const alerts = mapLiveAlerts({
      status: "ok",
      items: [
        {
          id: "abc123",
          name: "KubePodCrashLooping",
          resource: "demo/api",
          severity: "Critical",
          environment: "aurowise",
          firstSeen: "2026-12-01T10:00:00Z",
          state: "Firing",
          incidentId: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          value: "Pod is crash looping",
        },
      ],
    });
    expect(alerts[0]?.resource).toBe("demo/api");
    expect(alerts[0]?.incidentId).toBe("3fa85f64-5717-4562-b3fc-2c963f66afa6");
  });
});
