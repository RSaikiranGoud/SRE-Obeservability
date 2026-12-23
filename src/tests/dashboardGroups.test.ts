import { describe, expect, it } from "vitest";
import { dashboardGroup, dashboardGroups } from "../features/dashboards/dashboardGroups";
import {
  dashboards,
  isUserDashboard,
  upgradeBundledDashboards,
} from "../services/mock/data";

describe("catalogue groups and dashboard origin", () => {
  it("gives every workspace group at least one predefined dashboard", () => {
    for (const group of dashboardGroups) {
      expect(
        dashboards.some((dashboard) => dashboardGroup(dashboard)?.id === group.id),
      ).toBe(true);
    }
  });
  it("treats created dashboards as user dashboards and restores missing bundled ones", () => {
    expect(isUserDashboard({ ...dashboards[0], id: "dash-custom" })).toBe(true);
    expect(isUserDashboard(dashboards[0])).toBe(false);
    const saved = dashboards.filter((dashboard) => dashboard.id !== "dash-15");
    expect(
      upgradeBundledDashboards(saved).some(
        (dashboard) => dashboard.id === "dash-15",
      ),
    ).toBe(true);
  });
  it("raises short bundled time-series panels so the chart can breathe", () => {
    const current = dashboards.find((dashboard) => dashboard.id === "dash-1")!;
    const saved = {
      ...current,
      panels: current.panels.map((panel) =>
        panel.id === "memory-trend"
          ? { ...panel, h: 4 }
          : panel.id === "workloads-table"
            ? { ...panel, y: 11 }
            : panel,
      ),
    };
    const upgraded = upgradeBundledDashboards([saved]).find(
      (dashboard) => dashboard.id === "dash-1",
    )!;
    expect(upgraded.panels.find((panel) => panel.id === "memory-trend")?.h).toBe(
      7,
    );
    expect(
      upgraded.panels.find((panel) => panel.id === "workloads-table")?.y,
    ).toBe(11);
  });
  it("compacts bundled stat panels that still use the previous height", () => {
    const current = dashboards.find((dashboard) => dashboard.id === "dash-1")!;
    const saved = {
      ...current,
      panels: current.panels.map((panel) =>
        panel.visualization === "Stat"
          ? { ...panel, h: 3 }
          : panel.y > 0
            ? { ...panel, y: panel.y + 1 }
            : panel,
      ),
    };
    const upgraded = upgradeBundledDashboards([saved]).find(
      (dashboard) => dashboard.id === "dash-1",
    )!;
    expect(upgraded.panels.find((panel) => panel.id === "ready-nodes")?.h).toBe(
      2,
    );
    expect(
      upgraded.panels.find((panel) => panel.id === "memory-capacity")?.y,
    ).toBe(2);
    expect(
      upgraded.panels.find((panel) => panel.id === "workloads-table")?.y,
    ).toBe(11);
  });
});
