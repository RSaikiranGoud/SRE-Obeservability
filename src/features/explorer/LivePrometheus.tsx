import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Activity, Download, RefreshCw } from "lucide-react";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import {
  Badge,
  Button,
  DataTable,
  Empty,
  ErrorState,
  LoadingState,
  PageHeader,
  Panel,
  StaleBanner,
  Toolbar,
} from "../../components/ui";
import { liveMetrics, queryLivePrometheus } from "../../services/prometheus";
import { useStore } from "../../stores/useStore";
import { csv, download } from "../../utils/export";
import { workspaceTimeZone } from "../time/timeRange";

export function LivePrometheus() {
  const [params, setParams] = useSearchParams();
  const [showTable, setShowTable] = useState(false);
  const { range, refresh, settings } = useStore();
  const metric =
    liveMetrics.find((item) => item.id === params.get("metric")) ??
    liveMetrics[0];
  const result = useQuery({
    queryKey: ["live-prometheus", metric.id, range],
    queryFn: ({ signal }) => queryLivePrometheus(metric.id, range, signal),
    retry: false,
    refetchInterval:
      refresh === "Paused"
        ? false
        : refresh === "1m"
          ? 60_000
          : refresh === "10s"
            ? 10_000
            : 30_000,
  });
  const series = result.data?.series ?? [];
  const signal = series[0];
  const values =
    signal?.values.filter((value): value is number => value !== null) ?? [];
  const latest = signal?.values[signal.values.length - 1] ?? null;
  const latestDate = signal?.times[signal.times.length - 1];
  const format = (value: number | null) =>
    value === null
      ? "—"
      : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}${metric.unit === "%" ? "%" : ` ${metric.unit}`}`;
  return (
    <div className="dashboard-workspace investigation-surface">
      <PageHeader
        title="Live Prometheus"
        description="Read-only telemetry from the Kubernetes monitoring stack."
        actions={
          <>
            <Badge tone="green">
              <Activity size={14} /> Live source
            </Badge>
            <Link className="btn btn-secondary" to="/explore">
              Demo explorer
            </Link>
            <Button
              disabled={result.isFetching}
              onClick={() => void result.refetch()}
            >
              <RefreshCw size={14} /> Refresh
            </Button>
          </>
        }
      />
      <div className="explorer-layout">
        <Panel title="Cluster signals" subtitle="Choose an aggregate metric">
          {liveMetrics.map((item) => (
            <button
              className={
                item.id === metric.id ? "metric-item selected" : "metric-item"
              }
              key={item.id}
              onClick={() => {
                setParams({ view: "live", metric: item.id });
                setShowTable(false);
              }}
              aria-pressed={item.id === metric.id}
            >
              {item.name}
              <small>{item.unit}</small>
            </button>
          ))}
        </Panel>
        <div className="explorer-main">
          <Panel
            title={metric.name}
            subtitle={metric.description}
            action={
              <Badge tone={result.isError ? "red" : "green"}>
                {result.isError
                  ? "Query failed"
                  : result.isFetching
                    ? "Refreshing"
                    : "Prometheus"}
              </Badge>
            }
          >
            {result.isError &&
              (result.data ? (
                <StaleBanner>
                  {result.error instanceof Error
                    ? result.error.message
                    : "Live query failed."}{" "}
                  Showing the last successful result.
                </StaleBanner>
              ) : (
                <ErrorState
                  description={
                    result.error instanceof Error
                      ? result.error.message
                      : "Live query failed."
                  }
                />
              ))}
            {result.isLoading ? (
              <LoadingState label="Querying Prometheus…" bars={false} />
            ) : !values.length ? (
              <Empty
                title="No live samples"
                description="Prometheus returned no valid samples for this metric and time range."
              />
            ) : (
              <>
                <div
                  className="headline-values"
                  aria-label="Live metric summary"
                >
                  <div>
                    <span>Latest</span>
                    <strong>{format(latest)}</strong>
                  </div>
                  <div>
                    <span>Range minimum</span>
                    <strong>{format(Math.min(...values))}</strong>
                  </div>
                  <div>
                    <span>Range maximum</span>
                    <strong>{format(Math.max(...values))}</strong>
                  </div>
                </div>
                <Toolbar label="Live metric actions">
                  <span>
                    {range} · {result.data?.window.step}s step ·{" "}
                    {workspaceTimeZone(settings)}
                  </span>
                  <Button onClick={() => setShowTable(!showTable)}>
                    {showTable ? "Show chart" : "Show samples"}
                  </Button>
                  <Button
                    onClick={() =>
                      download(
                        `prometheus-${metric.id}.csv`,
                        csv([
                          ["UTC", metric.unit],
                          ...(signal?.times.map((time, i) => [
                            time,
                            signal.values[i],
                          ]) ?? []),
                        ]),
                        "text/csv",
                      )
                    }
                  >
                    <Download size={14} /> Export CSV
                  </Button>
                </Toolbar>
                {showTable ? (
                  <DataTable className="inspect-table">
                      <thead>
                        <tr>
                          <th>Timestamp (UTC)</th>
                          <th>Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {signal?.times
                          .map((time, i) => (
                            <tr key={time}>
                              <td>{time}</td>
                              <td>{format(signal.values[i])}</td>
                            </tr>
                          ))
                          .reverse()}
                      </tbody>
                  </DataTable>
                ) : (
                  <TelemetryChart
                    series={series}
                    query={metric.name}
                    unit={metric.unit}
                    height={330}
                    dashboardStyle
                    legend={false}
                    threshold={null}
                  />
                )}
                <p className="panel-data-caption">
                  {values.length} valid samples ·{" "}
                  {latestDate
                    ? `Evaluated through ${new Date(latestDate).toISOString().replace("T", " ").replace(".000Z", " UTC")}`
                    : ""}
                </p>
              </>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
