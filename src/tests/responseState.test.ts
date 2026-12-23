import { describe, expect, it } from "vitest";
import { alerts, incidents } from "../services/mock/data";
import {
  compareSeverity,
  firingFirst,
} from "../features/response/responseState";

describe("alert and incident response sorting", () => {
  it("ranks critical alerts and P1 incidents first", () => {
    const rankedAlerts = [...alerts].sort((a, b) =>
      compareSeverity(a.severity, b.severity),
    );
    const rankedIncidents = [...incidents].sort((a, b) =>
      compareSeverity(a.severity, b.severity),
    );
    expect(rankedAlerts[0]?.severity).toBe("Critical");
    expect(rankedIncidents[0]?.id).toBe("INC-2041");
  });
  it("places firing alerts ahead of acknowledged alerts", () => {
    expect(firingFirst("Firing", "Acknowledged")).toBeLessThan(0);
    expect(firingFirst("Acknowledged", "Firing")).toBeGreaterThan(0);
  });
});
