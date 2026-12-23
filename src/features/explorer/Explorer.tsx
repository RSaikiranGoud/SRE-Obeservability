import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { LivePrometheus } from "./LivePrometheus";
import { useQuery } from "@tanstack/react-query";
import { Code2, Download, Play, Plus, Save, Sparkles } from "lucide-react";
import {
  Badge,
  Button,
  Empty,
  PageHeader,
  Panel,
  SearchInput,
  Select,
} from "../../components/ui";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import { useStore } from "../../stores/useStore";
import { defaultQuery, metrics } from "../../services/mock/data";
import { telemetryService } from "../../services/mock";
import { csv, download } from "../../utils/export";
import type { MetricQuery } from "../../types";
export default function Explorer() {
  const [params] = useSearchParams();
  return params.get("view") === "live" ? <LivePrometheus /> : <DemoExplorer />;
}

function DemoExplorer() {
  const [params] = useSearchParams();
  const store = useStore();
  const view = params.get("view");
  const [expression, setExpression] = useState(
      params.get("metric") || defaultQuery,
    ),
    [source, setSource] = useState("Prometheus / prod"),
    [mode, setMode] = useState<"range" | "instant">("range"),
    [step, setStep] = useState("30"),
    [builder, setBuilder] = useState(false),
    [metric, setMetric] = useState("node_memory_MemAvailable_bytes"),
    [operator, setOperator] = useState("avg"),
    [label, setLabel] = useState("All instances"),
    [search, setSearch] = useState(""),
    [tab, setTab] = useState("Time series"),
    [tabs, setTabs] = useState([defaultQuery]),
    [active, setActive] = useState(0),
    [notice, setNotice] = useState("");
  const [run, setRun] = useState<MetricQuery>({
    expression,
    mode: "range",
    step: 30,
    source,
  });
  const result = useQuery({
    queryKey: ["metrics", run, store.environment, store.range],
    queryFn: () => telemetryService.query(run, store.environment, store.range),
    retry: false,
  });
  function execute() {
    const exp = builder
      ? `${operator}(${metric}${label === "All instances" ? "" : `{instance="${label}"}`})`
      : expression;
    setExpression(exp);
    setRun({ expression: exp, source, mode, step: Number(step) });
    store.set({
      history: [exp, ...store.history.filter((q) => q !== exp)].slice(0, 40),
    });
    void result.refetch();
  }
  const list =
    view === "saved"
      ? store.savedQueries
      : view === "history"
        ? store.history
        : [];
  return (
    <>
      <PageHeader
        eyebrow="FOLLOW THE SIGNAL"
        title="Metrics explorer"
        description="Compare signals, find deviations and preserve the evidence behind your investigation."
        actions={
          <>
            <Link className="btn btn-secondary" to="/explore?view=live">
              Live Prometheus
            </Link>
            <Button
              onClick={() => {
                store.set({
                  savedQueries: [
                    expression,
                    ...store.savedQueries.filter((q) => q !== expression),
                  ],
                });
                setNotice("Query saved in this browser.");
              }}
            >
              <Save size={15} /> Save query
            </Button>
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
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {view && (
        <Panel title={view === "saved" ? "Saved queries" : "Query history"}>
          {list.length ? (
            list.map((q, i) => (
              <button
                className="query-history-item"
                key={i}
                onClick={() => {
                  setExpression(q);
                  setRun({ expression: q, source, mode, step: Number(step) });
                }}
              >
                <Code2 size={16} />
                <code>{q}</code>
              </button>
            ))
          ) : (
            <Empty
              title="No queries yet"
              description="Execute a query or save one to find it here."
            />
          )}
        </Panel>
      )}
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
                  setMetric(m);
                  setExpression(m);
                }}
              >
                <span>#{m}</span>
                <small>
                  {m.includes("total") ? "Counter" : "Gauge"} · Production
                </small>
              </button>
            ))}
        </Panel>
        <div className="explorer-main">
          <Panel
            title="Query workspace"
            action={
              <div className="row">
                <Select
                  label="Explorer data source"
                  value={source}
                  onChange={setSource}
                  options={["Prometheus / prod", "Thanos"]}
                />
                <div className="segmented">
                  <Button
                    className={builder ? "selected" : ""}
                    onClick={() => setBuilder(true)}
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
              </div>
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
              <div className="query-builder">
                <Select
                  label="Metric"
                  value={metric}
                  onChange={setMetric}
                  options={metrics}
                />
                <Select
                  label="Aggregation"
                  value={operator}
                  onChange={setOperator}
                  options={["avg", "sum", "max", "min", "rate"]}
                />
                <Select
                  label="Instance label"
                  value={label}
                  onChange={setLabel}
                  options={[
                    "All instances",
                    "worker-03",
                    "worker-02",
                    "worker-01",
                  ]}
                />
              </div>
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
                3 series · simulated 84 ms · {step}s requested resolution
              </span>
            </div>
            <p className="fine-print">
              The demo recognises metric families; it does not run a full PromQL
              engine.
            </p>
          </Panel>
          <Panel
            title="Memory & resource signals"
            subtitle={`${store.environment} · ${store.range} · Snapshot 10:00 UTC`}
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
            {result.error ? (
              <div className="error-state" role="alert">
                {(result.error as Error).message}
                <Button onClick={execute}>Retry query</Button>
              </div>
            ) : result.isLoading ? (
              <div className="skeleton" role="status">
                Loading telemetry…
              </div>
            ) : tab === "Table" ? (
              <div className="table-wrap">
                <table>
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
                          <td>{Math.min(...values)}</td>
                          <td>{Math.max(...values)}</td>
                          <td>{values.slice(-1)[0]}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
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
            <div className="panel-footnote">
              <Badge tone="amber">2 missing samples on worker-01</Badge>
              <span>Baseline and anomaly scenario fixed to 01 Dec 2026.</span>
            </div>
          </Panel>
          <div className="insight-strip">
            <Sparkles size={17} />
            <div>
              <strong>Investigate the deviation</strong>
              <p>
                Pass this query and the selected time window to Sentinel AI.
              </p>
            </div>
            <Button onClick={() => store.set({ aiOpen: true })}>
              Ask Sentinel
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
