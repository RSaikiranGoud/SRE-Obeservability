import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Play } from "lucide-react";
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
  Select,
} from "../../components/ui";
import { useStore } from "../../stores/useStore";
import {
  loadLiveTelemetryCatalogue,
  queryLiveTelemetry,
} from "../../services/telemetry/live";
import { LiveApiError } from "../../services/backend/errors";

export function LiveCatalogueExplorer() {
  const store = useStore();
  const catalogue = useQuery({
    queryKey: ["live-telemetry-catalogue"],
    queryFn: loadLiveTelemetryCatalogue,
    retry: false,
  });
  const queries = catalogue.data?.queries ?? [];
  const [selected, setSelected] = useState("cpu");
  const [source, setSource] = useState("prometheus");
  const [mode, setMode] = useState<"range" | "instant">("range");
  const active = queries.find((item) => item.id === selected) ?? queries[0];
  const result = useQuery({
    queryKey: ["live-telemetry-query", active?.id, source, mode, store.range],
    queryFn: () =>
      queryLiveTelemetry(active!.id, store.range, {
        source,
        mode,
        environment: catalogue.data?.environment,
      }),
    enabled: Boolean(catalogue.data?.enabled && active?.id),
    retry: false,
  });
  const unavailable =
    catalogue.isError ||
    (catalogue.data && !catalogue.data.enabled) ||
    result.isError;
  const errorText =
    catalogue.error instanceof LiveApiError
      ? catalogue.error.message
      : result.error instanceof LiveApiError
        ? result.error.message
        : "Live telemetry is unavailable. Simulated explorer results were not loaded.";

  return (
    <div className="investigation-surface">
      <PageHeader
        title="Metrics explorer"
        description="Run a catalogue query, inspect the series and keep the evidence for the investigation."
        actions={
          <>
            <Badge tone={catalogue.data?.enabled ? "green" : "amber"}>
              {catalogue.data?.enabled ? "LIVE TELEMETRY" : "UNAVAILABLE"}
            </Badge>
            <Button
              variant="default"
              disabled={!catalogue.data?.enabled || result.isFetching}
              onClick={() => void result.refetch()}
            >
              <Play size={14} />
              {result.isFetching ? "Running…" : "Run query"}
            </Button>
          </>
        }
      />
      <div className="explorer-layout">
        <Panel title="Metric discovery" subtitle="Server-owned query catalogue">
          {catalogue.isLoading ? (
            <LoadingState label="Loading telemetry catalogue" />
          ) : (
            queries.map((item) => (
              <button
                className={item.id === active?.id ? "metric-item selected" : "metric-item"}
                key={item.id}
                onClick={() => setSelected(item.id)}
              >
                {item.name}
              </button>
            ))
          )}
        </Panel>
        <div>
          <Panel title="Query" subtitle="PromQL stays on the server. Arbitrary expressions are rejected.">
            <div className="toolbar">
              <Select
                label="Telemetry source"
                value={source}
                onChange={setSource}
                options={["prometheus", "thanos"]}
              />
              <Select
                label="Query mode"
                value={mode}
                onChange={(value) => setMode(value === "instant" ? "instant" : "range")}
                options={["range", "instant"]}
              />
            </div>
            <p className="fine-print">
              {active ? `${active.name} · ${active.id}` : "Select a catalogue query"}
            </p>
          </Panel>
          {unavailable ? (
            <ErrorState title="Live telemetry unavailable" description={errorText} />
          ) : result.isLoading ? (
            <LoadingState label="Running catalogue query" />
          ) : result.data?.series.length ? (
            <Panel title="Results" subtitle={active?.unit ?? ""}>
              <TelemetryChart
                series={result.data.series}
                height={280}
                unit={active?.unit}
              />
              <DataTable>
                <thead>
                  <tr>
                    <th>Series</th>
                    <th>Latest</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.series.map((series) => (
                    <tr key={series.name}>
                      <td>{series.name}</td>
                      <td>{series.values[series.values.length - 1] ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </Panel>
          ) : (
            <Empty
              title="No series returned"
              description="The selected catalogue query returned no samples for this range."
            />
          )}
        </div>
      </div>
    </div>
  );
}
