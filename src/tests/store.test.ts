import { beforeEach, describe, expect, it } from "vitest";
import { useStore } from "../stores/useStore";
import { dashboards } from "../services/mock/data";
describe("persistent operational workflows", () => {
  beforeEach(() => {
    useStore.setState({
      favorites: [],
      recent: [],
      dashboards: JSON.parse(JSON.stringify(dashboards)),
    });
  });
  it("toggles favourites and keeps recent dashboard visits unique", () => {
    const s = useStore.getState();
    s.favorite("dash-1");
    expect(useStore.getState().favorites).toEqual(["dash-1"]);
    s.favorite("dash-1");
    expect(useStore.getState().favorites).toEqual([]);
    s.visit("dash-1");
    s.visit("dash-1");
    expect(useStore.getState().recent).toEqual(["dash-1"]);
  });
  it("updates saved layout without duplicating the dashboard", () => {
    const d = {
      ...dashboards[0],
      panels: [{ ...dashboards[0].panels[0], w: 9, x: 0 }],
    };
    useStore.getState().saveDashboard(d);
    expect(useStore.getState().dashboards).toHaveLength(dashboards.length);
    expect(useStore.getState().dashboards[0].panels[0].w).toBe(9);
    expect(
      JSON.parse(localStorage.getItem("aurowise-sentinel-v1")!).state
        .dashboards[0].panels[0].w,
    ).toBe(9);
  });
  it("acknowledges alerts and preserves incident notes", () => {
    const s = useStore.getState();
    s.updateAlert("ALT-1024", { state: "Acknowledged" });
    s.updateIncident("INC-2041", {
      status: "Identified",
      notes: ["Validated memory limit"],
    });
    expect(useStore.getState().alerts[0].state).toBe("Acknowledged");
    expect(useStore.getState().incidents[0].notes).toContain(
      "Validated memory limit",
    );
  });
});
