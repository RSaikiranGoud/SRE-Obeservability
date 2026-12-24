import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LivePrometheus } from "./LivePrometheus";
import { LiveCatalogueExplorer } from "./LiveCatalogueExplorer";
import { useQuery } from "@tanstack/react-query";
import { Download, Play, Plus, Sparkles } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Empty,
  ErrorState,
  LoadingState,
  PageHeader,
  Panel,
  SearchInput,
  Select,
  Toolbar,
} from "../../components/ui";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import { useStore } from "../../stores/useStore";
import { defaultQuery, demoTime, metrics } from "../../services/mock/data";
import { telemetryService } from "../../services/mock";
import { csv, download } from "../../utils/export";
import type { MetricQuery } from "../../types";
import { QueryBuilder } from "./QueryBuilder";
import {
  formatAxisTime,
  formatRangeLabel,
  workspaceTimeZone,
} from "../time/timeRange";
import {
  builderFromQuery,
  buildPromql,
  defaultBuilderState,
} from "./promqlBuilder";
import { explorerResultState, sourceIsAvailable } from "./explorerState";
import { liveIncidentMode } from "../../services/boundary";

export default function Explorer() {
  const [params] = useSearchParams();
  if (params.get("view") === "live") return <LivePrometheus />;
  return liveIncidentMode() ? <LiveCatalogueExplorer /> : <DemoExplorer />;
}

function DemoExplorer() {
  const [params] = useSearchParams();
  const store = useStore();
  const [expression, setExpression] = useState(
      params.get("metric") || defaultQuery,
    ),
    [source, setSource] = useState("Prometheus / prod"),
    [mode, setMode] = useState<"range" | "instant">("range"),
    [step, setStep] = useState("30"),
    [builder, setBuilder] = useState(false),
    [builderState, setBuilderState] = useState(defaultBuilderState),
    [search, setSearch] = useState(""),
    [tab, setTab] = useState("Time series"),
    [tabs, setTabs] = useState([defaultQuery]),
    [active, setActive] = useState(0);
  const [run, setRun] = useState<MetricQuery>({
    expression,
    mode: "range",
    step: 30,
    source,
  });
  const sourceAvailable = sourceIsAvailable(store.sources, source);
  const sourceOptions = [
    ...new Set([
      source,
      ...store.sources.map((item) => item.name),
      "Prometheus / prod",
      "Thanos",
    ]),
  ];
  const result = useQuery({
    queryKey: ["metrics", run, store.environment, store.range],
    queryFn: () => telemetryService.query(run, store.environment, store.range),
    retry: false,
    refetchInterval:
      store.refresh === "Paused"
        ? false
        : store.refresh === "1m"
          ? 60_000
          : store.refresh === "10s"
            ? 10_000
            : 30_000,
  });
  function execute() {
    const exp = builder ? buildPromql(builderState) : expression;
    setExpression(exp);
    setRun({ expression: exp, source, mode, step: Number(step) });
    void result.refetch();
  }
  const resultState = explorerResultState({
    sourceAvailable,
    error: Boolean(result.error),
    loading: result.isLoading,
    seriesCount: result.data?.length ?? 0,
  });
  const timeZone = workspaceTimeZone(store.settings);
  return (
    <div className="investigation-surface">
      <PageHeader
        title="Metrics explorer"
        description="Run a query, inspect the series and keep the evidence for the investigation."
        actions={
          <>
            {liveIncidentMode() && <Badge tone="purple">SIMULATED</Badge>}
            <Button
              variant="default"
              onClick={execute}
              disabled={result.isFetching}
            >
              <Play size={14} />
              {result.isFetching ? "Running…" : "Run query"}
            </Button>
          </>
        }
      />
      <div className="explorer-layout">
        <Panel
          className="metric-browser"
          title="Metric discovery"
          action={<Badge>{metrics.length}</Badge>}
        >
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Find a metric…"
          />
          {metrics
            .filter((m) => m.includes(search))
            .map((m) => (
              <button
                className={
                  expression === m ? "metric-item selected" : "metric-item"
                }
                key={m}
                onClick={() => {
                  setBuilderState((state) => ({ ...state, metric: m }));
                  setExpression(m);
                }}
              >
                <span>{m}</span>
                <small>
                  {m.includes("total") ? "Counter" : "Gauge"} · Production
                </small>
              </button>
            ))}
        </Panel>
        <div className="explorer-main">
          <Panel
            title="Query"
            subtitle={`${source} · ${store.environment} · ${formatRangeLabel(store.range, timeZone)}`}
            action={
              <Toolbar label="Query editor controls">
                <Select
                  label="Explorer data source"
                  value={source}
                  onChange={setSource}
                  options={sourceOptions}
                />
                <div className="segmented">
                  <Button
                    className={builder ? "selected" : ""}
                    onClick={() => {
                      const next = builderFromQuery(expression);
                      setBuilderState(next);
                      setExpression(buildPromql(next));
                      setBuilder(true);
                    }}
                  >
                    Builder
                  </Button>
                  <Button
                    className={!builder ? "selected" : ""}
                    onClick={() => setBuilder(false)}
                  >
                    PromQL
                  </Button>
                </div>
              </Toolbar>
            }
          >
            <div className="query-tabs">
              {tabs.map((_, i) => (
                <Button
                  key={i}
                  className={active === i ? "selected" : ""}
                  onClick={() => {
                    setTabs((t) =>
                      t.map((q, j) => (j === active ? expression : q)),
                    );
                    setActive(i);
                    setExpression(tabs[i]);
                  }}
                >
                  Query {String.fromCharCode(65 + i)}
                </Button>
              ))}
              <Button
                aria-label="Add query tab"
                onClick={() => {
                  setTabs((t) => [...t, defaultQuery]);
                  setActive(tabs.length);
                  setExpression(defaultQuery);
                }}
              >
                <Plus size={14} />
              </Button>
            </div>
            {builder ? (
              <QueryBuilder
                value={builderState}
                onChange={(next) => {
                  setBuilderState(next);
                  setExpression(buildPromql(next));
                }}
              />
            ) : (
              <textarea
                rows={3}
                className="code-input"
                aria-label="PromQL expression"
                value={expression}
                onChange={(e) => setExpression(e.target.value)}
              />
            )}
            <div className="query-meta">
              <Badge tone="purple">PROMQL · DEMO EVALUATION</Badge>
              <Select
                label="Query mode"
                value={mode}
                onChange={(s) => setMode(s as "range" | "instant")}
                options={["range", "instant"]}
              />
              <label>
                Step{" "}
                <Select
                  label="Query step seconds"
                  value={step}
                  onChange={setStep}
                  options={["15", "30", "60", "300"]}
                />
                <span>s</span>
              </label>
              <span>
                {result.data?.length ?? 0} series · simulated 84 ms · {step}s
                requested resolution
              </span>
            </div>
            <p className="fine-print">
              The demo recognises metric families; it does not run a full PromQL
              engine.
            </p>
          </Panel>
          <Panel
            title="Query results"
            subtitle={`${store.environment} · ${formatRangeLabel(store.range, timeZone)} · Snapshot ${formatAxisTime(demoTime, timeZone, 0)} ${timeZone}`}
            action={
              <div className="row">
                <div className="segmented">
                  {["Time series", "Table", "Comparison"].map((t) => (
                    <Button
                      key={t}
                      className={tab === t ? "selected" : ""}
                      onClick={() => setTab(t)}
                    >
                      {t}
                    </Button>
                  ))}
                </div>
                <Button
                  aria-label="Export metric results"
                  onClick={() =>
                    download(
                      "metrics.csv",
                      csv([
                        ["timestamp", "instance", "value"],
                        ...(result.data || []).flatMap((s) =>
                          s.values.map((v, i) => [s.times[i], s.name, v]),
                        ),
                      ]),
                      "text/csv",
                    )
                  }
                >
                  <Download size={14} />
                </Button>
              </div>
            }
          >
            {resultState === "unavailable" ? (
              <Empty
                title="Data source unavailable"
                description={`${source} is not available in this workspace. Choose another source or restore it in Administration.`}
              />
            ) : resultState === "error" ? (
              <ErrorState
                description={(result.error as Error).message}
                action={<Button onClick={execute}>Retry query</Button>}
              />
            ) : resultState === "loading" ? (
              <LoadingState label="Loading telemetry…" bars={false} />
            ) : resultState === "empty" ? (
              <Empty
                title="No series returned"
                description="The query completed and returned no matching series for this source, environment and time range."
              />
            ) : tab === "Table" ? (
              <DataTable>
                <thead>
                  <tr>
                    <th>Instance</th>
                    <th>Minimum</th>
                    <th>Maximum</th>
                    <th>Latest</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data?.map((s) => {
                    const values = s.values.filter(
                      (v): v is number => v !== null,
                    );
                    return (
                      <tr key={s.name}>
                        <td>{s.name}</td>
                        <td>{values.length ? Math.min(...values) : "—"}</td>
                        <td>{values.length ? Math.max(...values) : "—"}</td>
                        <td>{values.slice(-1)[0] ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
            ) : (
              <TelemetryChart
                series={
                  tab === "Comparison"
                    ? [
                        ...(result.data || []),
                        {
                          name: "Historical baseline",
                          times: result.data?.[0]?.times || [],
                          values:
                            result.data?.[0]?.values.map((v, i) =>
                              v === null ? null : 44 + Math.sin(i * 0.3) * 5,
                            ) || [],
                        },
                      ]
                    : result.data
                }
                height={330}
                query={run.expression}
              />
            )}
            {resultState === "ready" && (
              <div className="panel-footnote">
                <Badge tone="amber">2 missing samples on worker-01</Badge>
                <span>Baseline and anomaly scenario fixed to 01 Dec 2026.</span>
              </div>
            )}
          </Panel>
          <div className="insight-strip">
            <Sparkles size={17} />
            <div>
              <strong>Investigate the deviation</strong>
              <p>
                Pass this query and the selected time window to simulated
                Sentinel AI.
              </p>
            </div>
            <Badge tone="purple">SIMULATED</Badge>
            <Button onClick={() => store.set({ aiOpen: true })}>
              Ask Sentinel
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
