import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  DataTable,
  Empty,
  ErrorState,
  LoadingState,
  Panel,
  SeverityBadge,
} from "../../components/ui";
import { liveServices } from "../../services/boundary";
import { LIVE_API_ENABLED } from "../../services/live/access";
import { useStore } from "../../stores/useStore";
import { refreshIntervalMs } from "../refresh/intervals";

const PLATFORM_DASHBOARDS: Record<string, { source: string; title: string }> = {
  "dash-5": { source: "sqlserver", title: "SQL Server" },
  "dash-6": { source: "postgresql", title: "PostgreSQL" },
  "dash-8": { source: "elasticsearch", title: "Elasticsearch / OpenSearch" },
  "dash-9": { source: "kafka", title: "Kafka" },
};

type PlatformFinding = {
  category?: string;
  severity?: string;
  summary?: string;
};

type PlatformPayload = {
  configured?: boolean;
  health?: string;
  error?: string | null;
  snapshot?: Record<string, unknown>;
  findings?: PlatformFinding[];
};

function snapshotRows(snapshot: Record<string, unknown> | undefined) {
  return Object.entries(snapshot ?? {}).filter(([, value]) =>
    ["string", "number", "boolean"].includes(typeof value),
  );
}

function healthTone(health: string | undefined) {
  if (health === "ok") return "green";
  if (health === "unavailable") return "red";
  return "amber";
}

function severityLabel(value?: string) {
  if (!value) return "Info";
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

export function LivePlatformBoard({ dashboardId }: { dashboardId: string }) {
  const mapping = PLATFORM_DASHBOARDS[dashboardId];
  const refresh = useStore((state) => state.refresh);
  const query = useQuery({
    queryKey: ["live-intelligence", mapping?.source],
    queryFn: async () =>
      (await liveServices().intelligence()) as Record<string, PlatformPayload>,
    enabled: Boolean(mapping) && LIVE_API_ENABLED,
    retry: false,
    keepPreviousData: true,
    refetchInterval: refreshIntervalMs(refresh),
    refetchIntervalInBackground: false,
  });

  if (!mapping) return null;
  if (!LIVE_API_ENABLED) {
    return (
      <ErrorState
        title={`${mapping.title} evidence unavailable`}
        description="Live API access is disabled. Demonstration values were not loaded."
      />
    );
  }
  if (query.isLoading && !query.data) {
    return <LoadingState label={`Loading live ${mapping.title} evidence`} />;
  }
  if (query.isError && !query.data) {
    return (
      <ErrorState
        title={`${mapping.title} evidence unavailable`}
        description="The live platform request failed. Demonstration values were not loaded."
      />
    );
  }

  const payload = query.data?.[mapping.source] ?? {};
  if (!payload.configured) {
    return (
      <div className="live-platform-board">
        <div className="notice" role="status">
          This platform integration is unconfigured. Demonstration values were not
          loaded.
        </div>
        <Panel
          title={`${mapping.title} is not connected`}
          subtitle="Live mode shows adapter evidence only. Demonstration charts stay on the labelled local console."
        >
          <Empty
            title={`${mapping.title} adapter unconfigured`}
            description="No dedicated read-only credential is configured for this platform. Open Administration to review supported adapters and registered connection states."
          />
          <p className="fine-print">
            <Link to="/administration/data-sources">Review data sources</Link>
            {" · "}
            <Link to="/incidents">Open live incidents</Link>
            {" · "}
            <Link to="/dashboards/dash-1">Open Kubernetes Operations</Link>
          </p>
        </Panel>
      </div>
    );
  }

  const rows = snapshotRows(payload.snapshot);
  const unavailable = payload.health === "unavailable";
  return (
    <div className="live-platform-board">
      {unavailable && (
        <ErrorState
          title={`${mapping.title} collection unavailable`}
          description="The adapter is configured, but the latest collection failed. Demonstration values were not loaded."
        />
      )}
      <Panel
        title={`${mapping.title} live snapshot`}
        subtitle="Read-only adapter evidence. Demonstration values were not loaded."
        action={
          <Badge tone={healthTone(payload.health)}>
            {(payload.health || "unknown").toUpperCase()}
          </Badge>
        }
      >
        {rows.length ? (
          <DataTable>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([key, value]) => (
                <tr key={key}>
                  <td>{key.replace(/_/g, " ")}</td>
                  <td>{String(value)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <Empty
            title="No snapshot fields"
            description="The adapter is configured but returned no snapshot values."
          />
        )}
      </Panel>
      <Panel
        title="Current findings"
        subtitle="Detector findings from the live adapter"
        action={
          <Link className="btn btn-ghost" to="/incidents">
            Open incidents
          </Link>
        }
      >
        {payload.findings?.length ? (
          <DataTable>
            <thead>
              <tr>
                <th>Severity</th>
                <th>Finding</th>
              </tr>
            </thead>
            <tbody>
              {payload.findings.map((finding) => (
                <tr key={`${finding.category}-${finding.summary}`}>
                  <td>
                    <SeverityBadge severity={severityLabel(finding.severity)} />
                  </td>
                  <td>{finding.summary}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <Empty
            title="No current findings"
            description="The live adapter currently reports no findings."
          />
        )}
      </Panel>
    </div>
  );
}
