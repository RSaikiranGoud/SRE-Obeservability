import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  DataTable,
  Empty,
  ErrorState,
  LoadingState,
  Panel,
  SeverityBadge,
  StaleBanner,
} from "../../components/ui";
import { ContractError, LiveApiError } from "../../services/backend/errors";
import { loadLiveAnomalies } from "../../services/incidents/live";
import { ResourceLabel } from "../../components/live/LiveLabels";
import { LIVE_API_ENABLED } from "../../services/live/access";

export default function LiveAnomalies() {
  const query = useQuery({
    queryKey: ["live-anomalies"],
    queryFn: () => loadLiveAnomalies(),
    retry: false,
  });

  if (!LIVE_API_ENABLED) {
    return (
      <ErrorState
        title="Live anomalies unavailable"
        description="Live API access is disabled. Demonstration anomalies are not shown in live mode."
      />
    );
  }
  if (query.isLoading) return <LoadingState label="Loading live anomalies" />;
  if (query.isError) {
    const error = query.error;
    const description =
      error instanceof LiveApiError
        ? error.code === "unauthenticated"
          ? "Live anomalies require an authenticated user session. The backend service token does not authenticate browser users."
          : error.message
        : error instanceof ContractError
          ? "The backend anomaly payload failed contract validation. Simulated anomalies were not loaded."
          : "The live anomaly request failed. Simulated anomalies were not loaded.";
    return <ErrorState title="Live anomalies unavailable" description={description} />;
  }
  const items = query.data?.items ?? [];
  return (
    <Panel
      title="Recent anomalies"
      subtitle="Current backend detector output. This view is lost if the backend process restarts."
    >
      {query.isStale && (
        <StaleBanner>Live anomaly list is stale. Refresh to load the latest detector output.</StaleBanner>
      )}
      {items.length ? (
        <DataTable>
          <thead>
            <tr>
              <th>Severity</th>
              <th>Category</th>
              <th>Resource</th>
              <th>Summary</th>
              <th>Fingerprint</th>
            </tr>
          </thead>
          <tbody>
            {items.map((anomaly) => (
              <tr key={anomaly.fingerprint}>
                <td>
                  <SeverityBadge severity={anomaly.severity} />
                </td>
                <td>{anomaly.category}</td>
                <td>
                  <ResourceLabel
                    resource={anomaly.resource}
                    compact={anomaly.resourceCompact}
                  />
                </td>
                <td>
                  {anomaly.summary}
                  <small>{anomaly.uncertainty}</small>
                </td>
                <td>
                  <Badge>{anomaly.fingerprint.slice(0, 12)}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : (
        <Empty
          title="No live anomalies"
          description="The backend detector currently reports no anomalies."
        />
      )}
    </Panel>
  );
}
