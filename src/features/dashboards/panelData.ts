import type {
  DashboardPanel,
  DashboardVariable,
  DataSource,
  MetricQuery,
  MetricSeries,
  Reduction,
} from "../../types";
import { durationSeconds, interpolate, rangeSeconds } from "./promql";

export function panelRequests(
  panel: DashboardPanel,
  variables: DashboardVariable[],
  sources: DataSource[],
  range: string,
) {
  const requests: { query: MetricQuery; alias: string; id: string }[] = [];
  const issues: string[] = [];
  const seconds = rangeSeconds(range);
  const step = Math.ceil(
    Math.max(
      1,
      durationSeconds(panel.migration?.minInterval) ?? 0,
      seconds / Math.max(1, panel.migration?.maxDataPoints || 720),
    ),
  );
  const targets = panel.targets ?? [
    {
      id: "A",
      expression: panel.query,
      alias: "",
      source: panel.source,
      hidden: false,
      mode: "range" as const,
    },
  ];
  for (const target of targets.filter((item) => !item.hidden)) {
    const sourceVariable = variables.find(
      (v) =>
        v.kind === "datasource" &&
        [`$${v.name}`, "${" + v.name + "}"].includes(target.source),
    );
    const selected = sourceVariable?.selected ?? [];
    const source = sourceVariable
      ? selected.length === 1
        ? sourceVariable.sourceMappings?.[selected[0]]
        : undefined
      : target.source;
    if (!source || !target.expression.trim()) {
      issues.push(
        `Query ${target.id}: choose a mapped source and enter PromQL.`,
      );
      continue;
    }
    const scrape =
      durationSeconds(target.minStep) ??
      sources.find((item) => item.name === source)?.scrapeIntervalSeconds ??
      15;
    const resolution = Math.max(step, durationSeconds(target.minStep) ?? 0);
    const result = interpolate(
      target.expression,
      variables,
      seconds,
      resolution,
      scrape,
    );
    if (result.issues.length) {
      issues.push(
        `Query ${target.id} paused: resolve ${result.issues.join(", ")}.`,
      );
      continue;
    }
    for (const mode of target.mode === "both"
      ? (["range", "instant"] as const)
      : [target.mode]) {
      requests.push({
        id: `${target.id} · ${mode}`,
        alias: target.alias,
        query: {
          expression: result.expression,
          mode,
          step: resolution,
          source,
          origin: panel.targets ? "grafana" : undefined,
        },
      });
    }
  }
  return { requests, issues };
}

export function reduceSeries(series: MetricSeries, reduction: Reduction) {
  const samples = series.values.filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  if (!samples.length) return { value: null, stale: false };
  const value =
    reduction === "average"
      ? samples.reduce((sum, sample) => sum + sample, 0) / samples.length
      : reduction === "maximum"
        ? Math.max(...samples)
        : samples[samples.length - 1];
  return { value, stale: series.values[series.values.length - 1] === null };
}
