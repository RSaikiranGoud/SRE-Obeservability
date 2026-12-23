import { describe, expect, it } from "vitest";
import { readGrafana, convertGrafana } from "../features/dashboards/grafana";
import { importSchema } from "../features/dashboards/Catalogue";
import { panelRequests, reduceSeries } from "../features/dashboards/panelData";
import { interpolate } from "../features/dashboards/promql";
import { telemetryService } from "../services/mock";
import { sources } from "../services/mock/data";

const grafana = {
  uid: "migration-regression",
  title: "Migration regression",
  schemaVersion: 39,
  __inputs: [{ name: "DS_PROM", type: "datasource", label: "Telemetry" }],
  datasource: "${DS_PROM}",
  templating: {
    list: [
      {
        name: "rel",
        type: "custom",
        query: "stable,canary",
        current: { value: "stable" },
      },
      {
        name: "sl",
        type: "query",
        query: 'label_values(up{rel="$rel"},sl)',
        includeAll: true,
        allValue: ".*",
        multi: true,
        current: { value: "$__all" },
        options: [{ value: "eu.1" }, { value: "us-2" }],
      },
    ],
  },
  panels: [
    {
      title: "Node memory",
      type: "timeseries",
      targets: [
        {
          refId: "A",
          expr: 'node_memory_MemAvailable_bytes{rel="$rel",sl=~"${sl:regex}"}',
          legendFormat: "{{instance}}",
          range: true,
        },
        {
          refId: "B",
          expr: "unknown_metric",
          datasource: { uid: "remote-thanos" },
          instant: true,
          range: true,
        },
        { refId: "C", expr: "untouched_expression[$__unknown]", hide: true },
      ],
    },
    ...[
      "stat",
      "gauge",
      "bargauge",
      "table",
      "barchart",
      "piechart",
      "unavailable-plugin",
    ].map((type) => ({
      type,
      title: type,
      targets: [{ expr: "unknown_metric" }],
    })),
    {
      type: "row",
      title: "Details",
      collapsed: true,
      panels: [
        { type: "text", title: "Row contents", options: { content: "Notes" } },
      ],
    },
  ],
};
describe("Grafana classic dashboard migration", () => {
  it("validates supported versions and resolves mixed sources without mutating PromQL", () => {
    expect(() =>
      readGrafana(JSON.stringify({ ...grafana, schemaVersion: 99 })),
    ).toThrow("16–42");
    const preview = readGrafana(JSON.stringify({ dashboard: grafana }));
    expect([...preview.required.keys()]).toEqual([
      "${DS_PROM}",
      "remote-thanos",
    ]);
    expect(
      preview.reports.find((p) => p.panel.title === "unavailable-plugin")
        ?.status,
    ).toBe("Unsupported");
    expect(() => convertGrafana(preview, new Map(), "example")).toThrow(
      "Map these data sources",
    );
    const dashboard = convertGrafana(
      preview,
      new Map([
        ["${DS_PROM}", "Prometheus / prod"],
        ["remote-thanos", "Thanos"],
      ]),
      "example",
    );
    expect(dashboard.panels[0].targets?.[2]).toMatchObject({
      hidden: true,
      expression: "untouched_expression[$__unknown]",
    });
    expect(dashboard.variables[1].dependencies).toEqual(["rel"]);
    expect(
      dashboard.panels[dashboard.panels.length - 1]?.migration?.parent,
    ).toBe(dashboard.panels[dashboard.panels.length - 2]?.id);
    expect(importSchema.parse(JSON.parse(JSON.stringify(dashboard)))).toEqual(
      JSON.parse(JSON.stringify(dashboard)),
    );
    const plan = panelRequests(
      dashboard.panels[0],
      dashboard.variables,
      sources,
      "Last 6 hours",
    );
    expect(plan.issues).toEqual([]);
    expect(
      plan.requests.map(({ query }) => [query.source, query.mode]),
    ).toEqual([
      ["Prometheus / prod", "range"],
      ["Thanos", "range"],
      ["Thanos", "instant"],
    ]);
    expect(plan.requests[0].query.expression).toContain(
      'rel="stable",sl=~".*"',
    );
    dashboard.variables[0].selected = ["canary"];
    dashboard.variables[1].selected = ["eu.1"];
    expect(
      panelRequests(
        dashboard.panels[0],
        dashboard.variables,
        sources,
        "Last 6 hours",
      ).requests[0].query.expression,
    ).toContain('rel="canary",sl=~"eu\\\\.1"');
  });
  it("supports interval macros and pauses unsupported or unresolved variables", () => {
    expect(
      interpolate(
        "[$__interval][$__rate_interval][$__range] ${__range_s} $unresolved",
        [],
        3600,
        30,
        15,
      ),
    ).toEqual({
      expression: "[30s][60s][3600s] 3600 $unresolved",
      issues: ["$unresolved"],
    });
    expect(interpolate("$__rate_interval", [], 3600, 80, 15).expression).toBe(
      "95s",
    );
    expect(
      interpolate(
        "${node:regex}",
        [
          {
            name: "node",
            values: ["All", "a", "b"],
            selected: ["All"],
            includeAll: true,
          },
        ],
        3600,
        30,
        15,
      ).expression,
    ).toBe("(a|b)");
  });
  it("distinguishes no fixture, null, stale and zero", async () => {
    const query = {
      expression: "unknown_metric",
      mode: "instant",
      source: "Thanos",
      step: 30,
      origin: "grafana",
    } as const;
    await expect(
      telemetryService.query(query, "Production", "Last 1 hour"),
    ).resolves.toEqual([]);
    expect(
      reduceSeries({ name: "a", times: [], values: [null] }, "latest"),
    ).toEqual({ value: null, stale: false });
    expect(
      reduceSeries({ name: "a", times: [], values: [0, null] }, "latest"),
    ).toEqual({ value: 0, stale: true });
  });
});
