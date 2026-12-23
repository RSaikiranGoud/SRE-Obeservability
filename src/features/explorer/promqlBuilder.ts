import { metrics } from "../../services/mock/data";

export const labelOperators = ["=", "!=", "=~", "!~"] as const;
export const builderFunctions = [
  "none",
  "rate",
  "increase",
  "avg",
  "sum",
  "min",
  "max",
  "count",
] as const;
export const builderRanges = ["1m", "5m", "15m", "1h"] as const;
export const builderGroups = ["none", "instance", "job", "namespace"] as const;

export const labelCatalog: Record<string, string[]> = {
  instance: [
    "worker-03",
    "worker-02",
    "worker-01",
    "sql-prod-02",
    "sql-prod-01",
    "sql-prod-03",
  ],
  job: ["node", "kubelet", "sql"],
  namespace: ["production", "search"],
  cluster: ["prod-eu-01"],
};

export type LabelOperator = (typeof labelOperators)[number];
export type BuilderFunction = (typeof builderFunctions)[number];
export type BuilderRange = (typeof builderRanges)[number];
export type BuilderGroup = (typeof builderGroups)[number];

export interface LabelFilter {
  name: string;
  operator: LabelOperator;
  value: string;
}

export interface QueryBuilderState {
  metric: string;
  labels: LabelFilter[];
  fn: BuilderFunction;
  range: BuilderRange;
  groupBy: BuilderGroup;
}

export const defaultBuilderState = (): QueryBuilderState => ({
  metric: metrics[1] ?? metrics[0],
  labels: [],
  fn: "none",
  range: "5m",
  groupBy: "none",
});

function selector(state: QueryBuilderState) {
  const filters = state.labels
    .filter((item) => item.name.trim() && item.value.trim())
    .map(
      (item) =>
        `${item.name.trim()}${item.operator}"${item.value.trim().replace(/"/g, "")}"`,
    );
  return filters.length ? `${state.metric}{${filters.join(",")}}` : state.metric;
}

export function buildPromql(state: QueryBuilderState) {
  const selected = selector(state);
  const ranged =
    state.fn === "rate" || state.fn === "increase"
      ? `${state.fn}(${selected}[${state.range}])`
      : selected;
  if (
    state.fn === "avg" ||
    state.fn === "sum" ||
    state.fn === "min" ||
    state.fn === "max" ||
    state.fn === "count"
  )
    return state.groupBy === "none"
      ? `${state.fn}(${ranged})`
      : `${state.fn} by (${state.groupBy}) (${ranged})`;
  if (state.groupBy !== "none") return `sum by (${state.groupBy}) (${ranged})`;
  return ranged;
}

export function builderFromQuery(expression: string): QueryBuilderState {
  const state = defaultBuilderState();
  const metric = [...metrics]
    .sort((a, b) => b.length - a.length)
    .find((item) => expression.includes(item));
  if (metric) state.metric = metric;
  for (const name of Object.keys(labelCatalog)) {
    for (const operator of labelOperators) {
      const escaped = operator.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const match = new RegExp(`\\b${name}${escaped}"([^"]+)"`).exec(expression);
      if (match)
        state.labels.push({ name, operator, value: match[1] });
    }
  }
  if (/\brate\(/.test(expression)) state.fn = "rate";
  else if (/\bincrease\(/.test(expression)) state.fn = "increase";
  else if (/\bavg\b/.test(expression)) state.fn = "avg";
  else if (/\bsum\b/.test(expression)) state.fn = "sum";
  else if (/\bmin\b/.test(expression)) state.fn = "min";
  else if (/\bmax\b/.test(expression)) state.fn = "max";
  else if (/\bcount\b/.test(expression)) state.fn = "count";
  const group = /\bby\s*\(\s*(instance|job|namespace)\s*\)/.exec(expression);
  if (group) state.groupBy = group[1] as BuilderGroup;
  const range = /\[(1m|5m|15m|1h)\]/.exec(expression);
  if (range) state.range = range[1] as BuilderRange;
  return state;
}
