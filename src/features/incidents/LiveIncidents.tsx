import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Badge,
  Button,
  DataTable,
  Empty,
  ErrorState,
  FilterBar,
  LoadingState,
  PageHeader,
  Panel,
  SearchInput,
  Select,
  SeverityBadge,
  StaleBanner,
} from "../../components/ui";
import { LiveApiError } from "../../services/backend/errors";
import { ContractError } from "../../services/backend/errors";
import {
  loadLiveIncident,
  loadLiveIncidents,
  loadLiveInvestigation,
} from "../../services/incidents/live";
import {
  LIVE_UNSUPPORTED_ACTIONS,
  type LiveIncidentView,
} from "../../services/incidents/mapping";
import { mapStoredInvestigation } from "../../services/incidents/investigationView";
import { StoredInvestigation } from "../../components/investigation/StoredInvestigation";
import { InvestigateControls } from "../../components/investigation/InvestigateControls";
import { JiraIncidentPanel } from "../../components/investigation/JiraIncidentPanel";
import { LiveId, ResourceLabel } from "../../components/live/LiveLabels";
import { LIVE_API_ENABLED } from "../../services/live/access";
import { loadLiveInventory } from "../../services/inventory/live";
import { loadLiveLogs } from "../../services/logs/live";
import { download } from "../../utils/export";

function liveErrorMessage(error: unknown): { title: string; description: string } {
  if (error instanceof LiveApiError) {
    if (error.code === "live_api_disabled")
      return {
        title: "Live incidents unavailable",
        description:
          "Live API access is disabled. Demonstration incidents are not shown in live mode.",
      };
    if (error.code === "unauthenticated" || error.code === "invalid_credentials")
      return {
        title: "Authentication required",
        description:
          "Live incidents require an authenticated user session. The backend service token does not authenticate browser users.",
      };
    if (error.code === "unauthorised")
      return {
        title: "Authorisation required",
        description: "This session is not authorised to read live incidents.",
      };
    return {
      title: "Live incident request failed",
      description: error.message,
    };
  }
  if (error instanceof ContractError)
    return {
      title: "Live incident response rejected",
      description: "The backend payload failed contract validation. Simulated incidents were not loaded.",
    };
  return {
    title: "Live incident request failed",
    description: "The live incident service failed. Simulated incidents were not loaded.",
  };
}

function Unsupported({ text }: { text: string }) {
  return <p className="fine-print">{text}</p>;
}

export default function LiveIncidents() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const history = params.get("view") === "history";
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState("All severities");
  const [status, setStatus] = useState("All statuses");
  const listQuery = useQuery({
    queryKey: ["live-incidents", history ? "history" : "active"],
    queryFn: async () => {
      if (!history) return loadLiveIncidents("open");
      const items = await loadLiveIncidents();
      return items.filter(
        (incident) => incident.status === "resolved" || incident.status === "retired",
      );
    },
    enabled: !id,
    retry: false,
  });
  const detailQuery = useQuery({
    queryKey: ["live-incident", id],
    queryFn: () => loadLiveIncident(id!),
    enabled: Boolean(id),
    retry: false,
  });
  const investigationQuery = useQuery({
    queryKey: ["live-investigation", id],
    queryFn: () => loadLiveInvestigation(id!),
    enabled: Boolean(id) && detailQuery.isSuccess,
    retry: false,
  });
  const inventoryNamespace = detailQuery.data?.anomaly.resource.namespace;
  const inventoryResource = detailQuery.data?.resourceCompact;
  const inventoryQuery = useQuery({
    queryKey: ["live-inventory", inventoryNamespace, inventoryResource],
    queryFn: () => loadLiveInventory(inventoryNamespace!, inventoryResource!),
    enabled: Boolean(inventoryNamespace && inventoryResource),
    retry: false,
  });
  const logsQuery = useQuery({
    queryKey: ["live-logs", id],
    queryFn: () => loadLiveLogs(id!),
    enabled: Boolean(id) && detailQuery.isSuccess,
    retry: false,
  });

  if (!LIVE_API_ENABLED) {
    return (
      <ErrorState
        title="Live incidents unavailable"
        description="Live API access is disabled. Demonstration incidents are not shown in live mode."
      />
    );
  }

  if (!id) {
    if (listQuery.isLoading) return <LoadingState label="Loading live incidents" />;
    if (listQuery.isError) {
      const message = liveErrorMessage(listQuery.error);
      return <ErrorState title={message.title} description={message.description} />;
    }
    const items = (listQuery.data ?? []).filter((incident) => {
      const haystack = `${incident.id} ${incident.title} ${incident.resource}`.toLowerCase();
      return (
        haystack.includes(search.toLowerCase()) &&
        (severity === "All severities" || incident.severity === severity) &&
        (status === "All statuses" || incident.status === status)
      );
    });
    return (
      <div className="response-surface">
        <PageHeader
          title={history ? "Incident history" : "Active incidents"}
          description="Live backend incidents. Identifiers are backend UUIDs."
        />
        {listQuery.isStale && (
          <StaleBanner>Live incident list is stale. Refresh to load the latest backend state.</StaleBanner>
        )}
        <div className="tabs">
          <Link className={!history ? "active" : ""} to="/incidents">
            Active incidents
          </Link>
          <Link className={history ? "active" : ""} to="/incidents?view=history">
            Incident history
          </Link>
        </div>
        <FilterBar label="Incident filters">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search incidents…"
          />
          <Select
            label="Filter incident severity"
            value={severity}
            onChange={setSeverity}
            options={["All severities", "Critical", "Warning"]}
          />
          <Select
            label="Filter incident status"
            value={status}
            onChange={setStatus}
            options={["All statuses", "open", "resolved", "retired"]}
          />
        </FilterBar>
        <Panel title={`${items.length} ${history ? "closed" : "open"} incidents`}>
          {items.length ? (
            <DataTable>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Incident</th>
                  <th>Status</th>
                  <th>Resource</th>
                  <th>Owner</th>
                  <th>Started</th>
                </tr>
              </thead>
              <tbody>
                {items.map((incident) => (
                  <tr key={incident.id}>
                    <td>
                      <SeverityBadge severity={incident.severity} />
                    </td>
                    <td>
                      <Link className="table-title" to={`/incidents/${incident.id}`}>
                        {incident.title}
                      </Link>
                      <LiveId id={incident.id} />
                    </td>
                    <td>
                      <Badge tone="purple">{incident.status}</Badge>
                    </td>
                    <td>
                      <ResourceLabel
                        resource={incident.resource}
                        compact={incident.resourceCompact}
                      />
                    </td>
                    <td>Unavailable</td>
                    <td>{incident.started}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <Empty
              title={history ? "No closed incidents yet" : "No active incidents"}
              description="The live backend returned no matching incidents."
            />
          )}
        </Panel>
      </div>
    );
  }

  if (detailQuery.isLoading) return <LoadingState label="Loading live incident" />;
  if (detailQuery.isError) {
    const message = liveErrorMessage(detailQuery.error);
    return (
      <ErrorState
        title={message.title}
        description={message.description}
        action={
          <Link className="btn btn-secondary" to="/incidents">
            Return to incidents
          </Link>
        }
      />
    );
  }
  const incident = detailQuery.data as LiveIncidentView;
  const investigation = investigationQuery.data;
  return (
    <div className="response-surface">
      <PageHeader
        title={incident.title}
        description={`${incident.status} · first detected ${incident.started}`}
        actions={
          <Button
            onClick={() =>
              download(
                `${incident.id}-report.json`,
                JSON.stringify({ source: "live", incident, investigation }, null, 2),
              )
            }
          >
            Export report
          </Button>
        }
      />
      {detailQuery.isStale && (
        <StaleBanner>This live incident record is stale. Refresh to load the latest backend state.</StaleBanner>
      )}
      <div className="incident-summary">
        <SeverityBadge severity={incident.severity} />
        <Badge tone="purple">{incident.status}</Badge>
        <LiveId id={incident.id} />
        <ResourceLabel resource={incident.resource} compact={incident.resourceCompact} />
      </div>
      <Unsupported text={LIVE_UNSUPPORTED_ACTIONS.acknowledge} />
      <div className="incident-layout">
        <div>
          <Panel title="Impact" subtitle="Verified from the current backend incident record">
            <div className="impact-grid">
              <div>
                <span className="eyebrow">RESOURCE</span>
                <p>
                  <ResourceLabel
                    resource={incident.resource}
                    compact={incident.resourceCompact}
                  />
                </p>
              </div>
              <div>
                <span className="eyebrow">OCCURRENCES</span>
                <p>{incident.occurrences}</p>
              </div>
            </div>
          </Panel>
          <Panel
            title="Verified evidence"
            subtitle="Backend anomaly evidence and RCA references"
            action={<Badge tone="green">VERIFIED</Badge>}
          >
            {incident.evidenceRefs.length ? (
              <ul className="step-list">
                {incident.evidenceRefs.map((reference) => (
                  <li key={reference}>
                    <code>{reference}</code>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty
                title="No RCA evidence references"
                description="This incident has no supporting RCA evidence references yet."
              />
            )}
            <p className="fine-print">{incident.anomaly.uncertainty}</p>
          </Panel>
          <Panel title="Log evidence" subtitle="Incident-scoped Loki excerpt. Untrusted text is redacted.">
            {logsQuery.isLoading ? (
              <LoadingState label="Loading log evidence" bars={false} />
            ) : logsQuery.isError ? (
              <Empty
                title="Log evidence unavailable"
                description="Loki is unavailable or disabled. Simulated logs were not loaded."
              />
            ) : logsQuery.data?.excerpt ? (
              <>
                <p className="fine-print">
                  Errors {logsQuery.data.errorCount} · warnings {logsQuery.data.warningCount}
                  {logsQuery.data.untrusted ? " · untrusted source" : ""}
                </p>
                <pre className="fine-print">{logsQuery.data.excerpt}</pre>
              </>
            ) : (
              <Empty title="No log lines" description="Loki returned no lines in the investigation window." />
            )}
          </Panel>
          <Panel title="Audit history">
            {incident.history.length ? (
              <div className="timeline">
                {incident.history.map((event) => (
                  <div key={`${event.at}-${event.event}`}>
                    <strong>{event.event}</strong>
                    <p>{new Date(event.at * 1000).toISOString()}</p>
                  </div>
                ))}
              </div>
            ) : (
              <Empty title="No audit history" description="The backend returned no audit events for this incident." />
            )}
          </Panel>
          <Panel title="Engineer notes">
            <Unsupported text={LIVE_UNSUPPORTED_ACTIONS.notes} />
          </Panel>
          <Panel title="Resolution & post-incident review">
            <Unsupported text={LIVE_UNSUPPORTED_ACTIONS.resolution} />
            <Unsupported text={LIVE_UNSUPPORTED_ACTIONS.owner} />
          </Panel>
        </div>
        <div>
          <InvestigateControls
            incidentId={incident.id}
            incidentStatus={incident.status}
            hasRevision={Boolean(investigation && investigation.status !== "not_investigated")}
          />
          <JiraIncidentPanel incidentId={incident.id} />
          <Panel title="Related resources" subtitle="Read-only inventory relationships">
            {inventoryQuery.isLoading ? (
              <LoadingState label="Loading related resources" bars={false} />
            ) : inventoryQuery.isError ? (
              <Empty
                title="Inventory unavailable"
                description="The Kubernetes inventory request failed or is disabled. Simulated resources were not loaded."
              />
            ) : inventoryQuery.data ? (
              <ul className="step-list">
                <li>Node {inventoryQuery.data.node || "Unavailable"}</li>
                <li>
                  Workload{" "}
                  {inventoryQuery.data.workload
                    ? `${inventoryQuery.data.workload.kind}/${inventoryQuery.data.workload.name}`
                    : "Unavailable"}
                </li>
                <li>
                  Services{" "}
                  {inventoryQuery.data.services.length
                    ? inventoryQuery.data.services.join(", ")
                    : "None established"}
                </li>
              </ul>
            ) : (
              <Empty
                title="No established relationships"
                description="The inventory did not establish a node, workload or service relationship for this pod."
              />
            )}
          </Panel>
          <Panel title="Recovery and correlation">
            <p>Recovery status: {incident.recoveryStatus}</p>
            <p className="fine-print">
              Clean observations: {incident.cleanScans} · Absent observations: {incident.absentScans}
            </p>
            {incident.correlation ? (
              <>
                <p>
                  Correlation role: {incident.correlation.role}
                  {incident.correlation.role === "symptom" ? " · duplicate notification suppressed" : ""}
                </p>
                <p>
                  Primary incident: <code>{incident.correlation.primary_id}</code>
                </p>
                <p className="fine-print">Reason: {incident.correlation.reason}</p>
                {incident.correlation.causation_claimed === false && (
                  <p className="fine-print">Correlation is not proof of causation.</p>
                )}
                <ul className="step-list">
                  {incident.correlation.related_ids.map((id) => (
                    <li key={id}>
                      <Link to={`/incidents/${id}`}>{id}</Link>
                    </li>
                  ))}
                </ul>
                {incident.correlation.timeline && incident.correlation.timeline.length > 0 && (
                  <>
                    <h3>Incident timeline</h3>
                    <div className="timeline">
                      {incident.correlation.timeline.map((event) => (
                        <div key={`${event.id}-${event.first_detected ?? "unknown"}`}>
                          <strong>{event.summary ?? event.category ?? event.id}</strong>
                          <p>
                            <Link to={`/incidents/${event.id}`}>{event.id}</Link>
                            {event.first_detected != null
                              ? ` · ${new Date(event.first_detected * 1000).toISOString()}`
                              : ""}
                          </p>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </>
            ) : (
              <p className="fine-print">No correlated incidents recorded for this resource.</p>
            )}
          </Panel>
          <Panel title="Investigation status">
            <p>Lifecycle: {incident.status}</p>
            <p>Diagnosis: {incident.diagnosisStatus ?? "none"}</p>
            <p>Executed actions: {incident.executedActions.length}</p>
            <Link className="btn btn-secondary" to={`/copilot?incident=${incident.id}`}>
              Open in Copilot
            </Link>
          </Panel>
        </div>
      </div>
      {investigationQuery.isLoading ? (
        <Panel title="Stored investigation">
          <LoadingState label="Loading investigation" bars={false} />
        </Panel>
          ) : investigationQuery.isError ? (
            <Panel title="Stored investigation">
              <ErrorState
                title={liveErrorMessage(investigationQuery.error).title}
                description={
                  investigationQuery.error instanceof LiveApiError ||
                  investigationQuery.error instanceof ContractError
                    ? liveErrorMessage(investigationQuery.error).description
                    : "The live investigation request failed. Simulated hypotheses were not loaded."
                }
              />
            </Panel>
          ) : investigation ? (
        <StoredInvestigation
          investigation={mapStoredInvestigation(investigation)}
          stale={investigationQuery.isStale}
        />
      ) : (
        <Panel title="Stored investigation">
          <ErrorState
            title="Investigation unavailable"
            description="The live investigation response was empty. Simulated hypotheses were not loaded."
          />
        </Panel>
      )}
    </div>
  );
}
