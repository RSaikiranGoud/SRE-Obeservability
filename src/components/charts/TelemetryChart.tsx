import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import {
  LineChart,
  BarChart,
  PieChart,
  GaugeChart,
  HeatmapChart,
  ScatterChart,
  TreemapChart,
  GraphChart,
} from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  VisualMapComponent,
  TitleComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { useStore } from "../../stores/useStore";
import { formatPanelValue } from "../../features/dashboards/panelUnits";
import { seriesFor } from "../../services/mock";
import type { MetricSeries, Visualization } from "../../types";

function themeToken(name: string, fallback: string) {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function themeChartPalette(dark: boolean) {
  return [
    themeToken("--chart-1", dark ? "#00c47a" : "#08724f"),
    themeToken("--chart-2", dark ? "#2dd4bf" : "#0f766e"),
    themeToken("--chart-3", dark ? "#4ea0ea" : "#2b6cb0"),
    themeToken("--chart-4", dark ? "#e0b15a" : "#c4842a"),
  ];
}
import {
  formatAxisTime,
  parseRange,
  workspaceTimeZone,
} from "../../features/time/timeRange";
echarts.use([
  LineChart,
  BarChart,
  PieChart,
  GaugeChart,
  HeatmapChart,
  ScatterChart,
  TreemapChart,
  GraphChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  VisualMapComponent,
  TitleComponent,
  CanvasRenderer,
]);
export function TelemetryChart({
  query = "node_cpu_seconds_total",
  series,
  type = "Time series",
  height = 270,
  legend = true,
  threshold = 90,
  selectedIndex,
  selectedTime,
  dashboardStyle = false,
  unit = "",
  connectGaps = false,
  onDrill,
  range: rangeOverride,
  palette,
  seriesColors,
  xAxisLabel,
  yAxisLabel,
  yMin,
  yMax,
  showGrid = true,
  xAxisRotate = 0,
  lineWidth = 1.75,
  fillOpacity = 0.12,
  showPoints = false,
  legendPlacement = "bottom",
  unitOnAxis = true,
  decimals = 1,
}: {
  query?: string;
  series?: MetricSeries[];
  type?: Visualization;
  height?: number | "100%";
  legend?: boolean;
  threshold?: number | null;
  selectedIndex?: number;
  selectedTime?: string;
  dashboardStyle?: boolean;
  unit?: string;
  connectGaps?: boolean;
  onDrill?: () => void;
  range?: string;
  palette?: string[];
  seriesColors?: Record<string, string>;
  xAxisLabel?: string;
  yAxisLabel?: string;
  yMin?: number;
  yMax?: number;
  showGrid?: boolean;
  xAxisRotate?: number;
  lineWidth?: number;
  fillOpacity?: number;
  showPoints?: boolean;
  legendPlacement?: "bottom" | "right" | "hidden";
  unitOnAxis?: boolean;
  decimals?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const theme = useStore((s) => s.theme),
    environment = useStore((s) => s.environment),
    globalRange = useStore((s) => s.range),
    settings = useStore((s) => s.settings);
  const range = rangeOverride || globalRange;
  const data = series || seriesFor(query, environment, range);
  const dark = theme !== "light";
  const timeZone = workspaceTimeZone(settings);
  const spanMs = parseRange(range).end - parseRange(range).start;
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    const colors = palette ?? themeChartPalette(dark);
    const text = themeToken("--muted", dark ? "#93a4b8" : "#5a6b7d");
    const grid = themeToken("--border", dark ? "#243447" : "#d5dee8");
    const times = dashboardStyle
      ? [...new Set(data.flatMap((item) => item.times))].sort()
      : data[0]?.times || [];
    const fontSize = dashboardStyle ? 13 : 12;
    const latest = data.map((d) => ({
      name: d.name,
      value: d.values[d.values.length - 1] ?? 0,
    }));
    let option: echarts.EChartsCoreOption = {
      animationDuration: 450,
      color: colors,
      textStyle: { fontFamily: "IBM Plex Sans, Segoe UI, sans-serif" },
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "cross",
          label: { backgroundColor: dark ? "#1c2738" : "#172033" },
        },
        renderMode: "richText",
        valueFormatter: (value: unknown) =>
          value == null || value === "-"
            ? "Missing sample"
            : formatPanelValue(Number(value), unit, decimals),
        backgroundColor: dark ? "#1c2738" : "#fff",
        textStyle: { color: dark ? "#e8eef7" : "#172033" },
        borderColor: grid,
      },
      legend: {
        show: false,
        bottom: 0,
        left: 10,
        textStyle: { color: text, fontSize },
        type: dashboardStyle ? "scroll" : "plain",
        icon: "circle",
        itemWidth: 7,
        itemHeight: 7,
      },
      grid: {
        left: dashboardStyle ? 8 : 42,
        right: dashboardStyle ? 8 : 16,
        top: dashboardStyle ? 10 : 18,
        bottom: dashboardStyle ? 8 : 24,
        containLabel: true,
      },
      xAxis: {
        type: "category",
        data: dashboardStyle
          ? times
          : times.map((t) => formatAxisTime(t, timeZone, spanMs)),
        boundaryGap: false,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: text,
          fontSize,
          hideOverlap: true,
          rotate: xAxisRotate,
          formatter: dashboardStyle
            ? (value: string) => formatAxisTime(value, timeZone, spanMs)
            : undefined,
          interval: Math.max(
            0,
            Math.floor(times.length / (dashboardStyle ? 5 : 7)),
          ),
        },
        name: xAxisLabel,
        nameTextStyle: { color: text, fontSize },
      },
      yAxis: {
        type: "value",
        min: yMin,
        max: yMax,
        name: yAxisLabel,
        nameTextStyle: { color: text, fontSize },
        axisLabel: {
          color: text,
          fontSize,
          formatter: (value: number) =>
            formatPanelValue(value, unitOnAxis ? unit : "", decimals),
        },
        splitLine: {
          show: showGrid,
          lineStyle: { color: grid, type: "solid" },
        },
      },
      dataZoom: [{ type: "inside", filterMode: "none" }],
      series: data.map((d, i) => {
        const samples = new Map(
          d.times.map((time, index) => [time, d.values[index]]),
        );
        return {
          name: d.name,
          type: "line",
          data: dashboardStyle
            ? times.map((time) => samples.get(time) ?? null)
            : d.values,
          showSymbol: showPoints || d.values.length === 1,
          smooth: false,
          connectNulls: connectGaps,
          itemStyle: seriesColors?.[d.name]
            ? { color: seriesColors[d.name] }
            : undefined,
          lineStyle: {
            width: lineWidth,
            join: "round",
            cap: "round",
            color: seriesColors?.[d.name],
          },
          areaStyle:
            type === "Area chart" || i === 0
              ? { opacity: fillOpacity }
              : undefined,
          markLine:
            i === 0
              ? {
                  silent: true,
                  symbol: "none",
                  label: { show: false },
                  lineStyle: { color: "#d9a36c", type: "dashed" },
                  data: [
                    ...(threshold === null ? [] : [{ yAxis: threshold }]),
                    ...(selectedIndex !== undefined
                      ? [{ xAxis: Math.min(selectedIndex, times.length - 1) }]
                      : []),
                  ],
                }
              : undefined,
        };
      }),
    };
    if (
      [
        "Bar chart",
        "Stacked bar",
        "Histogram",
        "Bar gauge",
        "State timeline",
        "Status history",
      ].includes(type)
    )
      option = {
        ...option,
        series: data.map((d) => ({
          name: d.name,
          type: "bar",
          stack: type === "Stacked bar" ? "total" : undefined,
          data: d.values,
          barMaxWidth: 14,
          itemStyle: seriesColors?.[d.name]
            ? { color: seriesColors[d.name] }
            : undefined,
        })),
      };
    if (type === "Pie" || type === "Donut")
      option = {
        color: colors,
        tooltip: { trigger: "item" },
        legend: { bottom: 0, textStyle: { color: text } },
        series: [
          {
            type: "pie",
            radius: type === "Donut" ? ["55%", "75%"] : "70%",
            center: ["50%", "44%"],
            label: { color: text },
            data: latest,
          },
        ],
      };
    if (type === "Gauge")
      option = {
        series: [
          {
            type: "gauge",
            min: 0,
            max: 100,
            progress: { show: true, itemStyle: { color: colors[0] } },
            axisLine: { lineStyle: { width: 14, color: [[1, grid]] } },
            axisTick: { show: false },
            splitLine: { show: false },
            axisLabel: { color: text },
            detail: { color: colors[0], fontSize: 28, formatter: "{value}%" },
            data: [{ value: latest[0]?.value || 0 }],
          },
        ],
      };
    if (type === "Scatter plot")
      option = {
        ...option,
        xAxis: { type: "value", axisLabel: { color: text } },
        series: data.map((d) => ({
          name: d.name,
          type: "scatter",
          symbolSize: 6,
          data: d.values.map((v, i) => [i, v]),
        })),
      };
    if (type === "Heatmap")
      option = {
        ...option,
        xAxis: {
          type: "category",
          data: times.map((t) => formatAxisTime(t, timeZone, spanMs)),
          axisLabel: { show: false },
        },
        yAxis: {
          type: "category",
          data: data.map((s) => s.name),
          axisLabel: { color: text },
        },
        visualMap: {
          show: false,
          min: 0,
          max: 100,
          inRange: { color: ["#e8e4ff", "#8e80ec", "#ba3552"] },
        },
        series: [
          {
            type: "heatmap",
            data: data.flatMap((d, y) => d.values.map((v, x) => [x, y, v])),
          },
        ],
      };
    if (type === "Treemap")
      option = {
        series: [
          {
            type: "treemap",
            data: latest,
            roam: false,
            breadcrumb: { show: false },
            label: { formatter: "{b}: {c}" },
          },
        ],
      };
    if (type === "Topology")
      option = {
        tooltip: {},
        series: [
          {
            type: "graph",
            layout: "force",
            roam: true,
            label: { show: true, color: text, position: "bottom" },
            symbolSize: 45,
            force: { repulsion: 250 },
            data: [
              { name: "Search API" },
              { name: "Elasticsearch" },
              { name: "worker-03" },
              { name: "Product catalogue" },
            ],
            links: [
              { source: 0, target: 1 },
              { source: 1, target: 2 },
              { source: 3, target: 0 },
            ],
            lineStyle: { color: colors[0], width: 2 },
          },
        ],
      };
    if (selectedTime && Array.isArray(option.series) && option.series[0]) {
      const target = Date.parse(`2026-12-01T${selectedTime}:00Z`);
      const nearest = times.reduce(
        (best, t, i) =>
          Math.abs(Date.parse(t) - target) <
          Math.abs(Date.parse(times[best]) - target)
            ? i
            : best,
        0,
      );
      option.series[0].markLine = {
        symbol: "none",
        silent: true,
        label: {
          show: true,
          formatter: `${selectedTime} UTC`,
          color: text,
        },
        lineStyle: { color: "#c98292", type: "dashed" },
        data: [
          { xAxis: nearest },
          ...(threshold === null
            ? []
            : [
                {
                  yAxis: threshold,
                  label: { show: false },
                  lineStyle: { color: "#d9a36c" },
                },
              ]),
        ],
      };
    }
    chart.setOption(option);
    if (onDrill) chart.on("click", onDrill);
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(ref.current);
    return () => {
      resize.disconnect();
      chart.dispose();
    };
  }, [
    query,
    series,
    type,
    theme,
    environment,
    range,
    timeZone,
    spanMs,
    height,
    legend,
    threshold,
    selectedIndex,
    selectedTime,
    dashboardStyle,
    unit,
    connectGaps,
    onDrill,
    data,
    dark,
    palette,
    seriesColors,
    xAxisLabel,
    yAxisLabel,
    yMin,
    yMax,
    showGrid,
    xAxisRotate,
    lineWidth,
    fillOpacity,
    showPoints,
    legendPlacement,
    unitOnAxis,
    decimals,
  ]);
  const showStats =
    legend &&
    legendPlacement !== "hidden" &&
    ["Time series", "Area chart", "Bar chart", "Stacked bar"].includes(type);
  return (
    <div
      className={`chart-frame${legendPlacement === "right" ? " legend-right" : ""}`}
    >
      <div
        ref={ref}
        style={{
          height: height === "100%" ? undefined : height,
          width: "100%",
          minWidth: 0,
          minHeight: height === "100%" ? 0 : height,
          flex: height === "100%" ? 1 : "0 0 auto",
        }}
        role="img"
        aria-label={`${type} chart: ${query}. Scroll to zoom; hover for values.`}
      />
      {showStats && (
        <table className="chart-legend">
          <thead>
            <tr>
              <th>Series</th>
              <th>Last</th>
              <th>Min</th>
              <th>Max</th>
              <th>Avg</th>
            </tr>
          </thead>
          <tbody>
            {data.map((item, index) => {
              const values = item.values.filter(
                (value): value is number => value !== null,
              );
              const format = (value: number | undefined) =>
                value === undefined
                  ? "—"
                  : formatPanelValue(value, unit, decimals);
              return (
                <tr key={item.name}>
                  <td>
                    <i
                      style={{
                        background:
                          seriesColors?.[item.name] ??
                          (palette ?? themeChartPalette(dark))[index % 4],
                      }}
                    />
                    {item.name}
                  </td>
                  <td>{format(values[values.length - 1])}</td>
                  <td>{format(values.length ? Math.min(...values) : undefined)}</td>
                  <td>{format(values.length ? Math.max(...values) : undefined)}</td>
                  <td>
                    {format(
                      values.length
                        ? values.reduce((sum, value) => sum + value, 0) /
                            values.length
                        : undefined,
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
