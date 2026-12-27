import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  DataTable,
  Empty,
  ErrorState,
  FilterBar,
  LoadingState,
  PageHeader,
  SearchInput,
  Select,
  SeverityBadge,
} from "../../components/ui";
import { LiveId, ResourceLabel } from "../../components/live/LiveLabels";
import { loadLiveAlerts } from "../../services/alerts/live";
import { LiveApiError } from "../../services/backend/errors";
import { compareSeverity, firingFirst } from "../response/responseState";

export default function LiveAlerts() {
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("All severities");
  const query = useQuery({
    queryKey: ["live-alerts"],
    queryFn: loadLiveAlerts,
    retry: false,
  });
  const items = (query.data ?? [])
    .filter(
      (alert) =>
        alert.name.toLowerCase().includes(search.toLowerCase()) &&
        (severity === "All severities" || alert.severity === severity),
    )
    .sort(
      (left, right) =>
        compareSeverity(left.severity, right.severity) ||
        firingFirst(left.state, right.state),
    );

  return (
    <div className="response-surface">
      <PageHeader
        title="Alert centre"
        description="Read-only Alertmanager signals. Acknowledge, silence and rule changes stay disabled."
        actions={
          <Badge tone={query.isSuccess ? "green" : "amber"}>
            {query.isSuccess ? "LIVE ALERTS" : "UNAVAILABLE"}
          </Badge>
        }
      />
      <FilterBar>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search alerts…"
        />
        <Select
          label="Filter alert severity"
          value={severity}
          onChange={setSeverity}
          options={["All severities", "Critical", "Warning", "Info"]}
        />
      </FilterBar>
      {query.isLoading ? (
        <LoadingState label="Loading live alerts" />
      ) : query.isError ? (
        <ErrorState
          title="Live alerts unavailable"
          description={
            query.error instanceof LiveApiError
              ? query.error.message
              : "The live alert request failed. Simulated alerts were not loaded."
          }
        />
      ) : items.length ? (
        <DataTable>
          <thead>
            <tr>
              <th>Severity</th>
              <th>Alert</th>
              <th>Resource</th>
              <th>State</th>
              <th>Incident</th>
            </tr>
          </thead>
          <tbody>
            {items.map((alert) => (
              <tr key={alert.id}>
                <td>
                  <SeverityBadge severity={alert.severity} />
                </td>
                <td>{alert.name}</td>
                <td>
                  <ResourceLabel resource={alert.resource} compact={alert.resource} />
                </td>
                <td>{alert.state}</td>
                <td>
                  {alert.incidentId ? (
                    <Link to={`/incidents/${alert.incidentId}`}>
                      <LiveId id={alert.incidentId} />
                    </Link>
                  ) : (
                    "Uncorrelated"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      ) : (
        <Empty
          title="No live alerts"
          description="Alertmanager returned no active, silenced or inhibited alerts."
        />
      )}
    </div>
  );
}
