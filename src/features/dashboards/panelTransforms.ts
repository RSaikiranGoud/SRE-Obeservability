import type { MetricSeries, PanelTransform, Reduction } from "../../types";
import { reduceSeries } from "./panelData";

export const transformNames: Record<PanelTransform["id"], string> = {
  reduce: "Reduce",
  rate: "Rate of change",
  labelsToFields: "Labels to fields",
  fieldsToLabels: "Fields to labels",
  hide: "Hide series",
  groupBy: "Group by",
  merge: "Merge",
  sortBy: "Sort by",
  limit: "Limit",
  rename: "Rename by matcher",
};

function labelsFromName(name: string) {
  const labels: Record<string, string> = { name };
  if (name.includes("=")) {
    for (const part of name.split(/[,\s]+/)) {
      const [key, value] = part.split("=");
      if (key && value) labels[key] = value.replace(/"/g, "");
    }
  } else {
    labels.instance = name;
    const prefix = name.split("-")[0];
    if (prefix) labels.prefix = prefix;
  }
  return labels;
}

function latest(series: MetricSeries) {
  return reduceSeries(series, "latest").value ?? Number.NEGATIVE_INFINITY;
}

function mergeSeries(series: MetricSeries[]) {
  const times = [...new Set(series.flatMap((item) => item.times))].sort();
  return series.map((item) => {
    const samples = new Map(item.times.map((time, index) => [time, item.values[index]]));
    return {
      ...item,
      times,
      values: times.map((time) => samples.get(time) ?? null),
    };
  });
}

function groupSeries(
  series: MetricSeries[],
  field: string,
  reduction: Reduction,
) {
  const groups = new Map<string, MetricSeries[]>();
  for (const item of series) {
    const key = labelsFromName(item.name)[field] || item.name;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()].map(([name, items]) => {
    if (items.length === 1) return { ...items[0], name };
    const merged = mergeSeries(items);
    const times = merged[0]?.times ?? [];
    return {
      name,
      times,
      values: times.map((_, index) => {
        const values = merged
          .map((item) => item.values[index])
          .filter((value): value is number => value != null);
        if (!values.length) return null;
        if (reduction === "maximum") return Math.max(...values);
        if (reduction === "average")
          return values.reduce((sum, value) => sum + value, 0) / values.length;
        return values[values.length - 1];
      }),
    };
  });
}

export function applyTransforms(
  series: MetricSeries[],
  transforms: PanelTransform[] | undefined,
) {
  let next = series;
  for (const transform of transforms ?? []) {
    if (transform.id === "reduce")
      next = next.map((item) => ({
        ...item,
        values: [reduceSeries(item, transform.reduction ?? "latest").value],
        times: item.times.slice(-1),
      }));
    if (transform.id === "rate")
      next = next.map((item) => ({
        ...item,
        values: item.values.map((value, index) => {
          const prior = item.values[index - 1];
          const seconds =
            (Date.parse(item.times[index]) - Date.parse(item.times[index - 1])) /
            1000;
          return value == null || prior == null || !(seconds > 0)
            ? null
            : (value - prior) / seconds;
        }),
      }));
    if (transform.id === "labelsToFields")
      next = next.map((item) => ({
        ...item,
        name:
          labelsFromName(item.name)[transform.field || "instance"] || item.name,
      }));
    if (transform.id === "fieldsToLabels")
      next = next.map((item) => ({
        ...item,
        name: item.name.includes("=")
          ? item.name
          : `${transform.field || "instance"}=${item.name}`,
      }));
    if (transform.id === "hide" && transform.matcher)
      next = next.filter(
        (item) =>
          !item.name.toLowerCase().includes(transform.matcher!.toLowerCase()),
      );
    if (transform.id === "groupBy")
      next = groupSeries(
        next,
        transform.field || "prefix",
        transform.reduction ?? "average",
      );
    if (transform.id === "merge") next = mergeSeries(next);
    if (transform.id === "sortBy")
      next = [...next].sort((a, b) =>
        transform.descending === false
          ? latest(a) - latest(b)
          : latest(b) - latest(a),
      );
    if (transform.id === "limit")
      next = next.slice(0, Math.max(1, transform.count ?? 5));
    if (transform.id === "rename" && transform.matcher && transform.displayName)
      next = next.map((item) =>
        item.name.toLowerCase().includes(transform.matcher!.toLowerCase())
          ? { ...item, name: transform.displayName! }
          : item,
      );
  }
  return next;
}

export function emptyTransform(id: PanelTransform["id"]): PanelTransform {
  if (id === "reduce") return { id, reduction: "latest" };
  if (id === "groupBy") return { id, field: "prefix", reduction: "average" };
  if (id === "labelsToFields" || id === "fieldsToLabels")
    return { id, field: "instance" };
  if (id === "hide" || id === "rename") return { id, matcher: "" };
  if (id === "sortBy") return { id, descending: true };
  if (id === "limit") return { id, count: 5 };
  return { id };
}
