import { makePanel } from "../../services/mock/data";
import type {
  Dashboard,
  DashboardPanel,
  DashboardVariable,
  Reduction,
  Visualization,
} from "../../types";
import { interpolate, references } from "./promql";

type Json = Record<string, unknown>;
const object = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
const items = (value: unknown) =>
  Array.isArray(value) ? value.map(object) : [];
const str = (value: unknown, fallback = "") =>
  typeof value === "string" ? value : fallback;
const num = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
const strings = (value: unknown) =>
  (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === "string",
  );
const own = (record: object, key: string) =>
  Object.prototype.hasOwnProperty.call(record, key);
const defaultSource = "(Grafana default or unspecified)";
const types: Record<string, Visualization> = {
  timeseries: "Time series",
  graph: "Time series",
  stat: "Stat",
  singlestat: "Stat",
  gauge: "Gauge",
  bargauge: "Bar gauge",
  table: "Table",
  barchart: "Bar chart",
  piechart: "Pie",
  text: "Text",
  row: "Text",
};
const reducers: Record<string, Reduction> = {
  lastNotNull: "latest",
  mean: "average",
  max: "maximum",
};
const units: Record<string, string> = {
  percent: "%",
  ms: "ms",
  s: "s",
  short: "",
  none: "",
  bytes: "B",
  decbytes: "B",
  gibibytes: "GiB",
  ops: "ops/s",
};
const transforms = ["sortBy", "limit"];
export interface MigrationPanel {
  panel: DashboardPanel;
  status:
    | "Imported"
    | "Imported with differences"
    | "Needs configuration"
    | "Unsupported";
  notes: string[];
}

export function readGrafana(text: string) {
  if (text.length > 5_000_000)
    throw new Error("Grafana JSON must be smaller than 5 MB.");
  const envelope = object(JSON.parse(text));
  const raw = own(envelope, "dashboard")
    ? object(envelope.dashboard)
    : envelope;
  const version = num(raw.schemaVersion, 0);
  if (
    !Number.isInteger(version) ||
    version < 16 ||
    version > 42 ||
    !Array.isArray(raw.panels) ||
    !str(raw.title).trim()
  ) {
    throw new Error(
      "Use a Grafana classic dashboard or API export with schemaVersion 16–42, a title and panels.",
    );
  }
  const inputs = new Map(
    items(raw.__inputs ?? envelope.__inputs)
      .filter((i) => i.type === "datasource")
      .map((i) => [str(i.name), str(i.label, str(i.name))]),
  );
  const required = new Map<string, string>();
  const sourceRef = (value: unknown, inherited = defaultSource) => {
    const uid = str(value) || str(object(value).uid) || str(object(value).name);
    return !uid || uid === "default" || uid === "-- Mixed --" || uid === "mixed"
      ? inherited
      : uid;
  };
  function requireSource(ref: string) {
    const placeholder = /^\$\{?(\w+)\}?$/.exec(ref)?.[1];
    required.set(
      ref,
      placeholder && inputs.get(placeholder) ? inputs.get(placeholder)! : ref,
    );
    return ref;
  }
  const rootSource = sourceRef(raw.datasource);
  const variables: DashboardVariable[] = items(object(raw.templating).list)
    .filter((v) => str(v.name))
    .map((v) => {
      const kind = str(v.type, "custom");
      const current = strings(object(v.current).value).map((x) =>
        x === "$__all" ? "All" : x,
      );
      const options = items(v.options);
      const definition = str(v.query) || str(object(v.query).query);
      const custom =
        kind === "custom"
          ? definition
              .split(",")
              .filter(Boolean)
              .map((part) => part.trim().split(/\s+ : \s+|\s+:\s+/))
          : [];
      const labels = Object.fromEntries([
        ...options.flatMap((o) =>
          strings(o.value).map((value) => [value, str(o.text, value)]),
        ),
        ...custom.map(([label, value]) => [value ?? label, label]),
      ]);
      const values = [
        ...new Set(
          [...Object.keys(labels), ...current].filter(
            (value) => value !== "$__all" && value !== "All",
          ),
        ),
      ];
      const source =
        kind === "query"
          ? requireSource(sourceRef(v.datasource, rootSource))
          : undefined;
      if (kind === "datasource") values.forEach(requireSource);
      return {
        name: str(v.name),
        kind,
        definition,
        source,
        dependencies: [
          ...new Set(
            references(definition)
              .map(([, brace, , simple, bracket]) => brace || simple || bracket)
              .filter((name) => !name.startsWith("__")),
          ),
        ],
        values: v.includeAll ? ["All", ...values] : values,
        selected: current.length
          ? current
          : v.includeAll
            ? ["All"]
            : values.slice(0, 1),
        multi: v.multi === true,
        includeAll: v.includeAll === true,
        allValue: str(v.allValue) || undefined,
        optionLabels: labels,
      };
    });
  function requireTargetSource(ref: string) {
    const variable = variables.find(
      (v) =>
        v.kind === "datasource" &&
        (ref === `$${v.name}` || ref === `\${${v.name}}`),
    );
    if (variable?.values.length) {
      variable.values.filter((v) => v !== "All").forEach(requireSource);
      return ref;
    }
    return requireSource(ref);
  }
  const reports: MigrationPanel[] = [];
  let nextY = 0;
  function add(p: Json, parent?: string) {
    const type = str(p.type);
    const title = str(p.title, "Untitled panel");
    const id = `grafana-panel-${reports.length + 1}`;
    const grid = object(p.gridPos),
      field = object(object(p.fieldConfig).defaults),
      options = object(p.options);
    const reduce = strings(object(options.reduceOptions).calcs)[0];
    const bands = items(object(field.thresholds).steps).filter(
      (s) => typeof s.value === "number",
    );
    const warnings: string[] = [],
      requiredConfig: string[] = [];
    const supported = own(types, type);
    const standardUnit = str(field.unit, "");
    const source = sourceRef(p.datasource, rootSource);
    const targets = items(p.targets).map((t, i) => {
      const expression = str(t.expr);
      const targetPlugin =
        str(object(t.datasource).type) ||
        str(object(p.datasource).type) ||
        str(object(raw.datasource).type);
      if (
        targetPlugin &&
        !["prometheus", "mixed", "datasource"].includes(targetPlugin)
      )
        warnings.push(
          `targets[${i}].datasource.type: ${targetPlugin} requires a Prometheus-compatible Sentinel source`,
        );
      if (!expression && t.hide !== true)
        requiredConfig.push(`targets[${i}].expr: no PromQL expression`);
      if (t.hide !== true && expression) {
        const unresolved = interpolate(
          expression,
          variables,
          21600,
          30,
          15,
        ).issues;
        if (unresolved.length)
          requiredConfig.push(
            `targets[${i}].expr: unresolved ${unresolved.join(", ")}`,
          );
      }
      return {
        id: str(t.refId, String(i + 1)),
        expression,
        alias: str(t.legendFormat),
        source: requireTargetSource(sourceRef(t.datasource, source)),
        hidden: t.hide === true,
        mode:
          t.instant === true
            ? t.range === true
              ? ("both" as const)
              : ("instant" as const)
            : ("range" as const),
        minStep: str(t.interval) || undefined,
      };
    });
    if (!targets.length && !["row", "text"].includes(type) && supported)
      requiredConfig.push("targets: add a PromQL expression");
    const transformList = items(p.transformations);
    const supportedTransforms: string[] = [];
    for (const t of transformList) {
      const name = str(t.id, "unknown"),
        config = object(t.options);
      const sort = items(config.sort);
      if (
        name === "limit" &&
        typeof config.limit === "number" &&
        config.limit >= 0
      )
        supportedTransforms.push(`limit:${Math.floor(config.limit)}`);
      else if (
        name === "sortBy" &&
        sort.length === 1 &&
        ["Value", "Name"].includes(str(sort[0].field))
      )
        supportedTransforms.push(
          `sortBy:${sort[0].field}:${sort[0].desc === true ? "desc" : "asc"}`,
        );
      else
        warnings.push(
          `transformations.${name}: ${transforms.includes(name) ? "configuration" : "transformation"} unsupported`,
        );
    }
    const mappings = Object.fromEntries(
      items(field.mappings).flatMap((m) =>
        m.type === "value"
          ? Object.entries(object(m.options)).map(([value, entry]) => [
              value,
              str(object(entry).text, value),
            ])
          : [],
      ),
    );
    if (items(field.mappings).some((m) => m.type !== "value"))
      warnings.push(
        "fieldConfig.defaults.mappings: only exact value-to-text mappings supported",
      );
    for (const override of items(object(p.fieldConfig).overrides)) {
      warnings.push(
        `fieldConfig.overrides: matcher ${str(object(override.matcher).id, "unknown")} and properties ${items(
          override.properties,
        )
          .map((prop) => str(prop.id))
          .join(", ")} require review`,
      );
    }
    if (reduce && !own(reducers, reduce))
      warnings.push(
        `options.reduceOptions.calcs: ${reduce} uses latest valid sample`,
      );
    if (standardUnit && !own(units, standardUnit))
      warnings.push(
        `fieldConfig.defaults.unit: ${standardUnit} shown as a literal suffix`,
      );
    if (
      typeof field.min === "number" &&
      typeof field.max === "number" &&
      field.max <= field.min
    )
      requiredConfig.push(
        "fieldConfig.defaults.max: maximum must exceed minimum",
      );
    if (typeof object(field.custom).spanNulls === "number")
      warnings.push(
        "fieldConfig.defaults.custom.spanNulls: time-based gap spanning unsupported",
      );
    if (
      typeof object(field.custom).lineInterpolation === "string" &&
      object(field.custom).lineInterpolation !== "linear"
    )
      warnings.push(
        "fieldConfig.defaults.custom.lineInterpolation: Sentinel renders straight segments",
      );
    if (
      typeof object(field.custom).lineWidth === "number" &&
      object(field.custom).lineWidth !== 2
    )
      warnings.push(
        "fieldConfig.defaults.custom.lineWidth: uses the Sentinel two-pixel stroke",
      );
    if (object(field.thresholds).mode === "percentage" || bands.length > 2)
      warnings.push(
        "fieldConfig.defaults.thresholds: Sentinel supports two absolute bands",
      );
    const links = [...items(p.links), ...items(field.links)];
    const url = str(links[0]?.url);
    const link =
      /^\/(?:explore|dashboards|incidents|alerts)(?:[/?#]|$)/.test(url) &&
      !/[\\$]/.test(url)
        ? url
        : "";
    if (links.length > Number(Boolean(link)))
      warnings.push(
        "links: only the first compatible Sentinel app route is carried over",
      );
    if (!supported)
      warnings.push(`type: ${type || "(missing)"} has no Sentinel renderer`);
    if (type === "graph" || type === "singlestat")
      warnings.push(`type: legacy ${type} migrated to ${types[type]}`);
    const x = Math.min(11, Math.max(0, Math.floor(num(grid.x, 0) / 2)));
    const w = Math.min(
      12 - x,
      Math.max(1, Math.ceil((num(grid.x, 0) + num(grid.w, 24)) / 2) - x),
    );
    const y = Math.max(
      0,
      Math.min(10000, Math.floor(num(grid.y, nextY * 4) / 4)),
    );
    const h =
      type === "row"
        ? 1
        : Math.max(1, Math.min(200, Math.ceil(num(grid.h, 8) / 4)));
    if (
      !Number.isInteger(num(grid.x, 0) / 2) ||
      !Number.isInteger(num(grid.w, 24) / 2) ||
      num(grid.y, y * 4) !== y * 4 ||
      num(grid.h, h * 4) !== h * 4
    )
      warnings.push("gridPos: rounded to Sentinel grid cells");
    nextY = Math.max(nextY, y + h);
    const legacyLegend = object(p.legend).show;
    reports.push({
      panel: {
        ...makePanel(id, title),
        description:
          str(p.description) || (type === "text" ? str(options.content) : ""),
        x,
        y,
        w,
        h,
        query: targets[0]?.expression ?? "",
        source,
        targets,
        link,
        visualization:
          type === "piechart" && options.pieType === "donut"
            ? "Donut"
            : supported
              ? types[type]
              : "Text",
        decimals: Math.max(0, Math.min(5, Math.floor(num(field.decimals, 1)))),
        unit: own(units, standardUnit) ? units[standardUnit] : standardUnit,
        threshold: num(bands[bands.length - 1]?.value, 90),
        legend:
          object(options.legend).showLegend !== false && legacyLegend !== false,
        display: {
          min: num(field.min, 0),
          max: num(field.max, 100),
          warning: bands.length > 1 ? num(bands[0].value, 70) : undefined,
          reduction: own(reducers, reduce) ? reducers[reduce] : "latest",
          horizontal: options.orientation === "horizontal",
          connectGaps: object(field.custom).spanNulls === true,
          displayName: str(field.displayName) || undefined,
          mappings,
        },
        migration: {
          unsupported: supported ? undefined : type || "unknown plugin",
          row: type === "row",
          parent,
          collapsed: p.collapsed === true,
          transforms: supportedTransforms,
          maxDataPoints:
            typeof p.maxDataPoints === "number" ? p.maxDataPoints : undefined,
          minInterval: str(p.interval) || undefined,
        },
      },
      status: !supported
        ? "Unsupported"
        : requiredConfig.length
          ? "Needs configuration"
          : warnings.length
            ? "Imported with differences"
            : "Imported",
      notes: [...requiredConfig, ...warnings],
    });
    if (type === "row") items(p.panels).forEach((child) => add(child, id));
    return id;
  }
  let row: string | undefined;
  for (const panel of items(raw.panels)) {
    if (panel.type === "row") row = add(panel);
    else add(panel, row);
  }
  if (reports.length > 500)
    throw new Error("Grafana imports support up to 500 panels.");
  return {
    title: str(raw.title),
    description: str(raw.description),
    uid: str(raw.uid) || (typeof raw.id === "number" ? String(raw.id) : ""),
    version,
    reports,
    variables,
    required,
    rootSource,
    tags: strings(raw.tags),
  };
}
export type GrafanaPreview = ReturnType<typeof readGrafana>;

export function convertGrafana(
  preview: GrafanaPreview,
  mappings: ReadonlyMap<string, string>,
  id: string,
): Dashboard {
  const missing = [...preview.required.keys()].filter(
    (ref) => !mappings.get(ref),
  );
  if (missing.length)
    throw new Error(`Map these data sources: ${missing.join(", ")}`);
  const source = (ref: string) => mappings.get(ref) ?? ref;
  return {
    id,
    title: preview.title,
    description: preview.description,
    grafanaUid: preview.uid || undefined,
    folder: "Infrastructure",
    source:
      mappings.get(preview.rootSource) || mappings.values().next().value || "",
    owner: "Imported",
    tags: preview.tags,
    status: "Demo",
    modified: new Date().toISOString(),
    panels: preview.reports.map(({ panel }) => ({
      ...panel,
      source: source(panel.source),
      targets: panel.targets?.map((t) => ({ ...t, source: source(t.source) })),
    })),
    variables: preview.variables.map((variable) => ({
      ...variable,
      source: variable.source ? source(variable.source) : undefined,
      sourceMappings:
        variable.kind === "datasource"
          ? Object.fromEntries(
              variable.values
                .filter((value) => value !== "All")
                .map((value) => [value, source(value)]),
            )
          : undefined,
    })),
  };
}
