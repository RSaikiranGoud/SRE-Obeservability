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
import { seriesFor } from "../../services/mock";
import type { MetricSeries, Visualization } from "../../types";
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
}) {
  const ref = useRef<HTMLDivElement>(null);
  const theme = useStore((s) => s.theme),
    environment = useStore((s) => s.environment),
    globalRange = useStore((s) => s.range);
  const range = rangeOverride || globalRange;
  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    const data = series || seriesFor(query, environment, range);
    const colors = ["#7064e9", "#408ee3", "#13a58c"];
    const text = theme === "dark" ? "#a5b3c9" : "#79869a";
    const grid = theme === "dark" ? "#2a3548" : "#edf0f6";
    const times = dashboardStyle
      ? [...new Set(data.flatMap((item) => item.times))].sort()
      : data[0]?.times || [];
    const fontSize = dashboardStyle ? 13 : 11;
    const latest = data.map((d) => ({
      name: d.name,
      value: d.values[d.values.length - 1] ?? 0,
    }));
    let option: echarts.EChartsCoreOption = {
      animationDuration: 450,
      color: colors,
      textStyle: { fontFamily: "Segoe UI, sans-serif" },
      tooltip: {
        trigger: "axis",
        renderMode: "richText",
        valueFormatter: (value: unknown) =>
          value == null || value === "-"
            ? "Missing sample"
            : `${value}${unit ? ` ${unit}` : ""}`,
        backgroundColor: theme === "dark" ? "#1e293d" : "#fff",
        textStyle: { color: theme === "dark" ? "#eee" : "#18243a" },
        borderColor: grid,
      },
      legend: {
        show: legend,
        bottom: 0,
        left: 10,
        textStyle: { color: text, fontSize },
        type: dashboardStyle ? "scroll" : "plain",
        icon: "circle",
        itemWidth: 7,
        itemHeight: 7,
      },
      grid: {
        left: dashboardStyle ? 75 : 42,
        right: 24,
        top: 22,
        bottom: legend ? 56 : 30,
      },
      xAxis: {
        type: "category",
        data: dashboardStyle
          ? times
          : times.map((t) => new Date(t).toISOString().slice(11, 16)),
        boundaryGap: false,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: text,
          fontSize,
          hideOverlap: true,
          formatter: dashboardStyle
            ? (value: string) =>
                value
                  .slice(
                    range === "Last 7 days" || range === "Last 24 hours"
                      ? 5
                      : 11,
                    16,
                  )
                  .replace("T", " ")
            : undefined,
          interval: Math.max(
            0,
            Math.floor(times.length / (dashboardStyle ? 5 : 7)),
          ),
        },
      },
      yAxis: {
        type: "value",
        axisLabel: {
          color: text,
          fontSize,
          formatter: unit ? `{value} ${unit}` : undefined,
        },
        splitLine: { lineStyle: { color: grid, type: "dashed" } },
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
          showSymbol: d.values.length === 1,
          smooth: false,
          connectNulls: connectGaps,
          lineStyle: { width: 2, join: "round", cap: "round" },
          areaStyle:
            type === "Area chart" || i === 0 ? { opacity: 0.08 } : undefined,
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
          data: times.map((t) => t.slice(11, 16)),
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
        label: { show: true, formatter: `${selectedTime} UTC`, color: text },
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
    height,
    legend,
    threshold,
    selectedIndex,
    selectedTime,
    dashboardStyle,
    unit,
    connectGaps,
    onDrill,
  ]);
  return (
    <div
      ref={ref}
      style={{
        height,
        width: "100%",
        minWidth: 0,
        minHeight: height === "100%" ? 130 : undefined,
      }}
      role="img"
      aria-label={`${type} chart: ${query}. Scroll to zoom; hover for values.`}
    />
  );
}
