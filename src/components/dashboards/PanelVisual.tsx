import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { TelemetryChart } from "../charts/TelemetryChart";
import { Badge, DataTable } from "../ui";
import type {
  DashboardPanel,
  DashboardVariable,
  MetricSeries,
  Reduction,
} from "../../types";
import { useStore } from "../../stores/useStore";
import {
  applyOverrides,
  overrideColors,
  paletteColors,
} from "../../features/dashboards/panelOptions";
import { applyTransforms } from "../../features/dashboards/panelTransforms";
import {
  formatPanelValue,
  unitLabel,
  unitSuffix,
} from "../../features/dashboards/panelUnits";
import { seriesFor, telemetryService } from "../../services/mock";
import { liveIncidentMode } from "../../services/boundary";
import { refreshIntervalMs } from "../../features/refresh/intervals";
import {
  livePanelCatalogueId,
  queryLiveTelemetry,
} from "../../services/telemetry/live";
import {
  dashboardFixture,
  platformTables,
  workloadRows,
} from "../../services/mock/dashboardFixtures";
import {
  panelRequests,
  reduceSeries,
} from "../../features/dashboards/panelData";

export const reductions: Record<Reduction, string> = {
  latest: "Latest valid sample",
  average: "Average in selected range",
  maximum: "Maximum in selected range",
};

export function usePanelData(
  panel: DashboardPanel | undefined,
  variables: DashboardVariable[],
) {
  const { environment, range, sources, refresh } = useStore();
  const plan =
    panel && !panel.fixture
      ? panelRequests(panel, variables, sources, range)
      : { issues: [], requests: [] };
  const liveCatalogueId = liveIncidentMode()
    ? livePanelCatalogueId(panel)
    : undefined;
  const remote = useQuery({
    queryKey: ["dashboard-targets", plan.requests, environment, range, liveCatalogueId],
    enabled: Boolean(
      liveCatalogueId ||
        (panel?.targets && plan.requests.length && !panel.migration?.unsupported),
    ),
    queryFn: async () => {
      if (liveCatalogueId) {
        const live = await queryLiveTelemetry(liveCatalogueId, range, {
          source: panel?.source?.toLowerCase().includes("thanos") ? "thanos" : "prometheus",
        });
        return live.series;
      }
      return (
        await Promise.all(
          plan.requests.map(async (request) => {
            const series = await telemetryService.query(
              request.query,
              environment,
              range,
            );
            return series.map((item) => ({
              ...item,
              name: request.alias
                ? request.alias.replace(/\{\{\s*instance\s*\}\}/g, item.name)
                : plan.requests.length > 1
                  ? `${request.id} · ${item.name}`
                  : item.name,
            }));
          }),
        )
      ).flat();
    },
    retry: false,
    refetchInterval: refreshIntervalMs(refresh),
    refetchIntervalInBackground: false,
    keepPreviousData: true,
  });
  let series: MetricSeries[] = [];
  if (liveIncidentMode()) series = liveCatalogueId ? (remote.data ?? []) : [];
  else if (panel?.targets) series = remote.data ?? [];
  else if (panel?.fixture)
    series = dashboardFixture(panel.fixture, range) ?? [];
  else if (panel?.query.trim())
    series = seriesFor(panel.query, environment, range);
  if (panel?.display?.displayName && series.length === 1)
    series = [{ ...series[0], name: panel.display.displayName }];
  const colors = overrideColors(series, panel?.display?.overrides);
  series = applyOverrides(series, panel?.display?.overrides);
  if (panel?.transform === "Rate of change")
    series = series.map((item) => ({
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
  if (panel?.transform === "Reduce to last value")
    series = series.map((item) => ({
      ...item,
      values: [reduceSeries(item, "latest").value],
      times: item.times.slice(-1),
    }));
  series = applyTransforms(series, panel?.display?.transforms);
  return {
    ...plan,
    series,
    colors,
    busy: remote.isFetching,
    error: remote.isError ? String(remote.error) : "",
    range,
  };
}

export function dashboardLink(
  path: string,
  range: string,
  variables: DashboardVariable[],
) {
  if (!/^\/(?!\/)[^\\]*$/.test(path)) return "";
  const url = new URL(path, "https://sentinel.invalid");
  url.searchParams.set("range", range);
  for (const variable of variables)
    for (const value of variable.selected)
      url.searchParams.append(`var-${variable.name}`, value);
  return url.pathname + url.search + url.hash;
}

export function PanelVisual({
  panel,
  variables,
  expanded = false,
}: {
  panel: DashboardPanel;
  variables: DashboardVariable[];
  expanded?: boolean;
}) {
  const data = usePanelData(panel, variables);
  const theme = useStore((s) => s.theme);
  const [sort, setSort] = useState<{ column: number; descending: boolean }>();
  const display = panel.display ?? {};
  const type = panel.visualization;
  const reduction = display.reduction ?? "latest";
  const unit = panel.unit === "none" ? "" : panel.unit;
  const format = (value: number | null) =>
    value === null
      ? "Missing"
      : display.mappings &&
          Object.prototype.hasOwnProperty.call(display.mappings, String(value))
        ? display.mappings[String(value)]
        : formatPanelValue(value, unit, panel.decimals);
  const state = (value: number | null, stale = false) =>
    value === null
      ? "Missing"
      : stale
        ? "Stale"
        : display.lowerIsWorse
          ? value <= panel.threshold
            ? "Critical"
            : value <= (display.warning ?? 99)
              ? "Warning"
              : "Normal"
          : value >= panel.threshold
            ? "Critical"
            : value >= (display.warning ?? 70)
              ? "Warning"
              : "Normal";
  const tone = (status: string) =>
    status === "Critical"
      ? "red"
      : ["Warning", "Stale"].includes(status)
        ? "amber"
        : status === "Missing"
          ? "neutral"
          : "green";
  const min = display.min ?? 0,
    max = display.max ?? 100;
  const position = (value: number) =>
    Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  let rows = data.series.map((series) => ({
    name: series.name,
    ...reduceSeries(series, reduction),
  }));
  for (const transform of panel.migration?.transforms ?? []) {
    const [kind, field, direction] = transform.split(":");
    if (kind === "limit") rows = rows.slice(0, Number(field));
    if (kind === "sortBy")
      rows.sort(
        (a, b) =>
          (direction === "desc" ? -1 : 1) *
          (field === "Name"
            ? a.name.localeCompare(b.name)
            : (a.value ?? -Infinity) - (b.value ?? -Infinity)),
      );
  }
  if (display.descending !== undefined)
    rows.sort((a, b) =>
      a.value === null
        ? 1
        : b.value === null
          ? -1
          : (display.descending ? -1 : 1) * (a.value - b.value),
    );
  if (display.peakOnly && rows.length)
    rows = [
      rows.reduce((peak, row) =>
        (row.value ?? -Infinity) > (peak.value ?? -Infinity) ? row : peak,
      ),
    ];
  const details = data.issues.length > 0 && (
    <p className="visual-message" role="status">
      {data.issues.join(" ")}
    </p>
  );
  const chartPanels = [
    "Time series",
    "Area chart",
    "Stacked bar",
    "Heatmap",
    "Histogram",
    "Scatter plot",
    "State timeline",
    "Status history",
    "Treemap",
    "Topology",
  ];
  const header =
    reduction === "latest" ? null : (
      <p className="panel-data-caption">{reductions[reduction]}</p>
    );
  const composition = type === "Pie" || type === "Donut";
  const platformTable =
    panel.fixture && panel.fixture in platformTables
      ? platformTables[panel.fixture as keyof typeof platformTables]
      : undefined;
  const tableFixture =
    !liveIncidentMode() &&
    (panel.fixture === "workloads-table" || Boolean(platformTable));
  if (panel.migration?.unsupported)
    return (
      <p className="visual-message">
        Unsupported Grafana panel: {panel.migration.unsupported}. Layout and
        query settings are retained.
      </p>
    );
  if (type === "Text")
    return <p className="visual-message">{panel.description}</p>;
  if (data.error)
    return (
      <p className="visual-message" role="alert">
        {liveIncidentMode()
          ? "Live telemetry is unavailable for this panel. Demonstration values were not loaded."
          : data.error}
      </p>
    );
  if (data.busy && !data.series.length)
    return (
      <p className="visual-message" role="status">
        {liveIncidentMode() ? "Loading live telemetry…" : "Loading demo fixture…"}
      </p>
    );
  if (!rows.length && !tableFixture)
    return (
      <div>
        {details}
        <p className="visual-message">
          {liveIncidentMode()
            ? livePanelCatalogueId(panel)
              ? "Live telemetry is unavailable for this panel. Demonstration values were not loaded."
              : "This panel is not connected to a live telemetry source. Demonstration values were not loaded."
            : panel.targets && data.requests.length
              ? "No demo fixture matches this Grafana query. Live execution requires a backend connection."
              : panel.targets && !data.issues.length
                ? "All query targets are hidden."
                : "No samples are available for this panel."}
        </p>
      </div>
    );
  if (type === "Table") {
    const headers = tableFixture
      ? platformTable
        ? [...platformTable.headers]
        : ["Cluster", "Namespace", "Pod", "Restarts", "Last change", "Status"]
      : [
          "Series",
          unitSuffix(unit) || unit
            ? `Value (${unitSuffix(unit) || unit})`
            : "Value",
          "Status",
        ];
    const records: readonly (readonly (string | number | null)[])[] =
      tableFixture
        ? platformTable
          ? platformTable.rows
          : workloadRows
        : rows.map((r) => [r.name, r.value, state(r.value, r.stale)]);
    const sorted = sort
      ? [...records].sort((a, b) => {
          const x = a[sort.column],
            y = b[sort.column];
          if (x == null) return y == null ? 0 : 1;
          if (y == null) return -1;
          return (
            (sort.descending ? -1 : 1) *
            (typeof x === "number" && typeof y === "number"
              ? x - y
              : String(x).localeCompare(String(y)))
          );
        })
      : records;
    const link = dashboardLink(panel.link, data.range, variables);
    return (
      <div className="visual-scroll">
        {details}
        {!tableFixture && header}
        <DataTable>
            <thead>
              <tr>
                {headers.map((name, index) => (
                  <th
                    key={name}
                    aria-sort={
                      sort?.column === index
                        ? sort.descending
                          ? "descending"
                          : "ascending"
                        : "none"
                    }
                  >
                    <button
                      onClick={() =>
                        setSort({
                          column: index,
                          descending:
                            sort?.column === index ? !sort.descending : false,
                        })
                      }
                    >
                      {name}
                      {sort?.column === index
                        ? sort.descending
                          ? " ↓"
                          : " ↑"
                        : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, index) => (
                <tr key={index}>
                  {row.map((value, column) => (
                    <td
                      className={
                        typeof value === "number" ? "numeric" : undefined
                      }
                      key={column}
                    >
                      {column === row.length - 1 ? (
                        <Badge tone={tone(String(value))}>{value}</Badge>
                      ) : link && column === (tableFixture && !platformTable ? 2 : 0) ? (
                        <Link to={link} className="text-link">
                          {value}
                        </Link>
                      ) : typeof value === "number" && !tableFixture ? (
                        format(value)
                      ) : (
                        (value ?? "Missing")
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
        </DataTable>
      </div>
    );
  }
  if (chartPanels.includes(type))
    return (
      <div className="panel-chart dashboard-chart">
        {details}
        <TelemetryChart
          series={data.series}
          query={panel.query}
          type={type}
          height={expanded ? 400 : "100%"}
          dashboardStyle
          unit={unit}
          legend={panel.legend && display.legendPlacement !== "hidden"}
          threshold={display.showThresholds === false ? null : panel.threshold}
          connectGaps={display.connectGaps}
          selectedTime={display.eventTime}
          palette={paletteColors(display.palette, theme)}
          seriesColors={data.colors}
          xAxisLabel={display.xAxisLabel}
          yAxisLabel={
            display.yAxisLabel ??
            (display.unitOnAxis === false
              ? undefined
              : unitSuffix(unit) || unitLabel(unit) || undefined)
          }
          unitOnAxis={display.unitOnAxis !== false}
          decimals={panel.decimals}
          yMin={display.yMin}
          yMax={display.yMax}
          showGrid={display.showGrid !== false}
          xAxisRotate={display.xAxisRotate}
          lineWidth={display.lineWidth}
          fillOpacity={display.fillOpacity}
          showPoints={display.showPoints}
          legendPlacement={display.legendPlacement ?? "right"}
        />
      </div>
    );
  if (composition) {
    const total = rows.reduce((sum, r) => sum + (r.value ?? 0), 0);
    if (
      !(total > 0) ||
      rows.some((r) => r.value === null || r.value < 0 || r.stale)
    )
      return (
        <p className="visual-message">
          Composition requires fresh, nonnegative values with a positive total.
          Check for missing samples and use additive series.
        </p>
      );
    let start = 0;
    const palette = paletteColors(display.palette, theme);
    const colors = rows.map(
      (row, index) => data.colors[row.name] ?? palette[index % palette.length],
    );
    const segments = rows.map((r, i) => {
      const end = start + (r.value! / total) * 100;
      const segment = `${colors[i]} ${start}% ${end}%`;
      start = end;
      return segment;
    });
    return (
      <div className="visual-scroll">
        {details}
        {header}
        <div className="composition-visual">
          <div
            className={`composition-ring ${type === "Pie" ? "composition-pie" : ""}`}
            style={{ background: `conic-gradient(${segments.join(",")})` }}
          >
            <strong>
              {format(total)}
              <small>Total</small>
            </strong>
          </div>
          <ul aria-label="Composition breakdown">
            {rows.map((r, i) => (
              <li key={i}>
                <i style={{ background: colors[i] }} />
                {r.name}
                <strong>{format(r.value)}</strong>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  }
  if (["Gauge", "Bar gauge", "Bar chart"].includes(type) && max <= min)
    return (
      <p className="visual-message">Maximum must be greater than minimum.</p>
    );
  if (type === "Stat" || type === "Gauge") {
    return (
      <div className="visual-scroll">
        {details}
        {header}
        <div className="headline-values">
          {rows.map((r, i) => {
            const status = state(r.value, r.stale);
            return (
              <div key={i}>
                {(type === "Gauge" || rows.length > 1) && <span>{r.name}</span>}
                {type === "Gauge" && (
                  <meter
                    aria-label={r.name}
                    min={min}
                    max={max}
                    value={r.value ?? min}
                    low={display.warning ?? 70}
                    high={panel.threshold}
                    optimum={min}
                    hidden={r.value === null}
                  />
                )}
                <strong>
                  {r.value === null || display.mappings?.[String(r.value)] ? (
                    format(r.value)
                  ) : (
                    <>
                      {format(r.value)}
                    </>
                  )}
                </strong>
                <Badge tone={tone(status)}>{status}</Badge>
                {display.baseline !== undefined && (
                  <small>Baseline: {format(display.baseline)}</small>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }
  const ranked = type === "Bar gauge" || type === "Bar chart";
  return (
    <div className="visual-scroll">
      {details}
      {header}
      {ranked && (
        <div
          className={`comparison-bars ${type === "Bar chart" && !display.horizontal ? "vertical" : ""}`}
        >
          {rows.map((r, i) => {
            const status = state(r.value, r.stale);
            return (
              <div className={`comparison-bar ${tone(status)}`} key={i}>
                <span title={r.name}>{r.name}</span>
                <strong>
                  {format(r.value)}
                  {r.stale ? " · Stale" : ""}
                </strong>
                <div className="bar-track">
                  <i
                    style={
                      {
                        "--bar-value": `${r.value === null ? 0 : position(r.value)}%`,
                      } as React.CSSProperties
                    }
                  />
                  {type === "Bar gauge" && (
                    <>
                      <b
                        title="Warning threshold"
                        style={{ left: `${position(display.warning ?? 70)}%` }}
                      />
                      <b
                        title="Critical threshold"
                        style={{ left: `${position(panel.threshold)}%` }}
                      />
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
