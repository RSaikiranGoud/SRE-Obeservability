import { describe, expect, it } from "vitest";
import { dashboards, upgradeBundledDashboards } from "../services/mock/data";
import { seriesFor } from "../services/mock";

describe("platform dashboard templates", () => {
  it("uses technology-specific demonstration panels", () => {
    const postgres = dashboards.find((dashboard) => dashboard.id === "dash-6");
    const elasticsearch = dashboards.find((dashboard) => dashboard.id === "dash-8");
    const kafka = dashboards.find((dashboard) => dashboard.id === "dash-9");
    expect(postgres?.panels.map((panel) => panel.title)).toEqual([
      "Available databases",
      "Active sessions",
      "Blocked sessions",
      "Blocking by database",
      "Active sessions over time",
      "Databases to investigate",
    ]);
    expect(elasticsearch?.title).toBe("Elasticsearch / OpenSearch");
    expect(elasticsearch?.panels.map((panel) => panel.title)).toContain(
      "Unassigned shards",
    );
    expect(kafka?.panels.map((panel) => panel.title)).toContain("Consumer lag");
    expect(postgres?.panels.some((panel) => panel.title === "Node CPU utilization")).toBe(
      false,
    );
  });

  it("keeps demonstration series labelled by the queried technology", () => {
    expect(seriesFor("pg_stat_activity_count")[0]?.name).toBe("pg-prod-02");
    expect(seriesFor("elasticsearch_jvm_memory_used_bytes")[0]?.name).toBe(
      "elasticsearch-0",
    );
    expect(seriesFor("kafka_consumergroup_lag")[0]?.name).toBe("orders-consumer");
  });

  it("upgrades saved generic platform dashboards to the specialised templates", () => {
    const postgres = dashboards.find((dashboard) => dashboard.id === "dash-6")!;
    const saved = {
      ...postgres,
      panels: [
        "Node CPU utilization",
        "Node memory utilization",
        "Pod restart rate",
        "Request latency",
      ].map((title, index) => ({
        ...postgres.panels[0],
        id: `p-${index}`,
        title,
        h: 4,
        y: index < 2 ? 0 : 4,
      })),
    };
    expect(
      upgradeBundledDashboards([saved]).find((dashboard) => dashboard.id === "dash-6")
        ?.panels[0]?.title,
    ).toBe("Available databases");
  });

  it("renames the saved Elasticsearch dashboard to identify OpenSearch honestly", () => {
    const elasticsearch = dashboards.find((dashboard) => dashboard.id === "dash-8")!;
    const saved = { ...elasticsearch, title: "Elasticsearch" };
    expect(
      upgradeBundledDashboards([saved]).find((dashboard) => dashboard.id === "dash-8")
        ?.title,
    ).toBe("Elasticsearch / OpenSearch");
  });
});

