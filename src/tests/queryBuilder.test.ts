import { describe, expect, it } from "vitest";
import {
  builderFromQuery,
  buildPromql,
  defaultBuilderState,
} from "../features/explorer/promqlBuilder";

describe("query builder", () => {
  it("adds label filters, functions and grouping to PromQL", () => {
    expect(
      buildPromql({
        ...defaultBuilderState(),
        metric: "node_memory_MemAvailable_bytes",
        labels: [{ name: "instance", operator: "=", value: "worker-03" }],
        fn: "avg",
        groupBy: "instance",
      }),
    ).toBe(
      'avg by (instance) (node_memory_MemAvailable_bytes{instance="worker-03"})',
    );
    expect(
      buildPromql({
        ...defaultBuilderState(),
        metric: "node_cpu_seconds_total",
        labels: [{ name: "job", operator: "=", value: "node" }],
        fn: "rate",
        range: "5m",
        groupBy: "instance",
      }),
    ).toBe('sum by (instance) (rate(node_cpu_seconds_total{job="node"}[5m]))');
  });
  it("reads metric and instance filters from an existing expression", () => {
    expect(
      builderFromQuery(
        'avg by (instance) (node_memory_MemAvailable_bytes{instance="worker-03"})',
      ),
    ).toMatchObject({
      metric: "node_memory_MemAvailable_bytes",
      labels: [{ name: "instance", operator: "=", value: "worker-03" }],
      fn: "avg",
      groupBy: "instance",
    });
  });
});
