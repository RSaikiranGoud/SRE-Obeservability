import { describe, expect, it } from "vitest";
import { alerts, incidents } from "../services/mock/data";
import {
  activeIncidents,
  affectedServices,
  commandStatus,
  firingAlerts,
  nextAction,
} from "../features/overview/commandState";

describe("command centre state", () => {
  it("prioritises P1 incidents and production firing alerts", () => {
    const active = activeIncidents(incidents);
    const firing = firingAlerts(alerts, "Production");
    expect(active[0]?.id).toBe("INC-2041");
    expect(firing.every((alert) => alert.environment === "Production")).toBe(
      true,
    );
    expect(firing[0]?.severity).toBe("Critical");
    expect(commandStatus(active, firing)).toBe("critical");
    expect(nextAction(active[0], firing).simulated).toBe(true);
    expect(affectedServices(active).map((item) => item.service)).toContain(
      "Search API",
    );
  });
  it("reports a healthy estate when nothing is open", () => {
    expect(commandStatus([], [])).toBe("healthy");
    expect(nextAction(undefined, []).path).toBe("/dashboards");
  });
  it("keeps staging alerts out of the production firing list", () => {
    expect(
      firingAlerts(alerts, "Staging").map((alert) => alert.id),
    ).toEqual(["ALT-1018"]);
  });
});
