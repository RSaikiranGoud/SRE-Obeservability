import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useStore } from "../../stores/useStore";
import { refreshIntervalMs } from "../refresh/intervals";
import { useOptionalRefresh } from "../refresh/RefreshContext";
import { ChevronRight } from "lucide-react";
import {
  Badge,
  DataTable,
  Empty,
  ErrorState,
  LoadingState,
  PageHeader,
  Panel,
  SeverityBadge,
  StaleBanner,
} from "../../components/ui";
import { LiveId, ResourceLabel } from "../../components/live/LiveLabels";
import { ContractError, LiveApiError } from "../../services/backend/errors";
import {
  loadLiveAnomalies,
  loadLiveIncidents,
  loadLiveInvestigation,
  loadLiveMetricsStatus,
} from "../../services/incidents/live";
import {
  DIAGNOSIS_STATUS_LABEL,
  mapStoredInvestigation,
} from "../../services/incidents/investigationView";
import { LIVE_API_ENABLED } from "../../services/live/access";
import { loadLiveAlerts } from "../../services/alerts/live";
import {
  formatEstateHealth,
  loadLiveEstateHealth,
} from "../../services/overview/estateHealth";
import {
  affectedLiveResources,
  currentLiveFaults,
  historicalReviewIncidents,
  liveCommandStatus,
  liveNextAction,
  priorityLiveIncidentSlice,
} from "./liveCommandState";

function liveErrorDescription(error: unknown, fallback: string) {
  if (error instanceof LiveApiError) {
    if (error.code === "live_api_disabled")
      return "Live API access is disabled. Demonstration incidents are not shown in live mode.";
    if (error.code === "unauthenticated" || error.code === "invalid_credentials")
      return "Live Command Centre data requires an authenticated user session. The backend service token does not authenticate browser users.";
    if (error.code === "unauthorised")
      return "This session is not authorised to read live Command Centre data.";
    return error.message;
  }
  if (error instanceof ContractError)
    return "The backend payload failed contract validation. Simulated data was not loaded.";
  return fallback;
}

export default function LiveOverview() {
  const refresh = useStore((state) => state.refresh);
  const environment = useStore((state) => state.environment);
  const refreshUi = useOptionalRefresh();
  const liveRefresh = {
    retry: false as const,
    keepPreviousData: true,
    refetchInterval: refreshIntervalMs(refresh),
    refetchIntervalInBackground: false,
  };
  const incidentsQuery = useQuery({
    queryKey: ["live-incidents", "open", environment],
    queryFn: () => loadLiveIncidents("open"),
    ...liveRefresh,
  });
  const anomaliesQuery = useQuery({
    queryKey: ["live-anomalies", environment],
    queryFn: () => loadLiveAnomalies(),
    ...liveRefresh,
  });
  const metricsQuery = useQuery({
    queryKey: ["live-metrics-status", environment],
    queryFn: () => loadLiveMetricsStatus(),
    ...liveRefresh,
  });
  const alertsQuery = useQuery({
    queryKey: ["live-alerts", environment],
    queryFn: loadLiveAlerts,
    ...liveRefresh,
  });
  const estateQuery = useQuery({
    queryKey: ["live-estate-health", environment],
    queryFn: loadLiveEstateHealth,
    ...liveRefresh,
  });
  const firingAlerts = (alertsQuery.data ?? []).filter((alert) => alert.state === "Firing");

  const openIncidents = incidentsQuery.data ?? [];
  const anomalies = anomaliesQuery.data?.items ?? [];
  const currentFaults = currentLiveFaults(openIncidents, anomalies);
  const reviewQueue = historicalReviewIncidents(openIncidents, anomalies);
  const visiblePriority = priorityLiveIncidentSlice(currentFaults);
  const primary = currentFaults[0];
  const investigationTarget = primary ?? reviewQueue[0];
  const resources = affectedLiveResources(currentFaults);
  const status = liveCommandStatus(currentFaults, anomalies);
  const action = liveNextAction(primary, reviewQueue.length);

  const investigationQuery = useQuery({
    queryKey: ["live-investigation", investigationTarget?.id],
    queryFn: () => loadLiveInvestigation(investigationTarget!.id),
    enabled: Boolean(investigationTarget?.id) && incidentsQuery.isSuccess,
    ...liveRefresh,
  });
  const investigation = investigationQuery.data
    ? mapStoredInvestigation(investigationQuery.data)
    : null;

  const incidentsUnavailable =
    !LIVE_API_ENABLED || (incidentsQuery.isError && !incidentsQuery.data);
  const anomaliesUnavailable =
    !LIVE_API_ENABLED || (anomaliesQuery.isError && !anomaliesQuery.data);
  const alertsUnavailable =
    !LIVE_API_ENABLED || (alertsQuery.isError && !alertsQuery.data);
  const metricsUnavailable =
    !LIVE_API_ENABLED || (metricsQuery.isError && !metricsQuery.data);
  const estateUnavailable =
    !LIVE_API_ENABLED || (estateQuery.isError && !estateQuery.data);
  const partialFailure =
    (incidentsQuery.isError && Boolean(incidentsQuery.data)) ||
    (anomaliesQuery.isError && Boolean(anomaliesQuery.data)) ||
    (alertsQuery.isError && Boolean(alertsQuery.data)) ||
    (metricsQuery.isError && Boolean(metricsQuery.data)) ||
    (estateQuery.isError && Boolean(estateQuery.data));

  useEffect(() => {
    if (!refreshUi) return;
    const fetching =
      incidentsQuery.isFetching ||
      anomaliesQuery.isFetching ||
      metricsQuery.isFetching ||
      alertsQuery.isFetching ||
      estateQuery.isFetching ||
      investigationQuery.isFetching;
    if (fetching) return;
    const successes = [
      incidentsQuery.dataUpdatedAt,
      anomaliesQuery.dataUpdatedAt,
      metricsQuery.dataUpdatedAt,
      alertsQuery.dataUpdatedAt,
      estateQuery.dataUpdatedAt,
    ].filter((value) => value > 0);
    if (
      incidentsUnavailable &&
      anomaliesUnavailable &&
      alertsUnavailable &&
      metricsUnavailable &&
      estateUnavailable
    ) {
      refreshUi.markUnavailable();
      return;
    }
    if (partialFailure) {
      refreshUi.markPartialFailure();
      if (successes.length) refreshUi.markSuccess(Math.max(...successes));
      refreshUi.markPartialFailure();
      return;
    }
    if (successes.length) refreshUi.markSuccess(Math.max(...successes));
  }, [
    refreshUi,
    incidentsQuery.isFetching,
    anomaliesQuery.isFetching,
    metricsQuery.isFetching,
    alertsQuery.isFetching,
    estateQuery.isFetching,
    investigationQuery.isFetching,
    incidentsQuery.dataUpdatedAt,
    anomaliesQuery.dataUpdatedAt,
    metricsQuery.dataUpdatedAt,
    alertsQuery.dataUpdatedAt,
    estateQuery.dataUpdatedAt,
    incidentsUnavailable,
    anomaliesUnavailable,
    alertsUnavailable,
    metricsUnavailable,
    estateUnavailable,
    partialFailure,
  ]);

  return (
    <div className="command-centre">
      <PageHeader
        title="Operations command centre"
        description="Live backend incidents, anomalies and stored investigation findings. What is broken, the impact, and the next operator action."
        actions={
          primary ? (
            <Link className="btn btn-secondary" to={`/incidents/${primary.id}`}>
              Open priority incident
            </Link>
          ) : (
            <Link className="btn btn-secondary" to="/incidents">
              Incident list
            </Link>
          )
        }
      />
      {(partialFailure ||
        (incidentsQuery.isSuccess && incidentsQuery.isStale) ||
        (anomaliesQuery.isSuccess && anomaliesQuery.isStale)) && (
        <StaleBanner>
          {partialFailure
            ? "Some Command Centre sources failed to refresh. Previously retrieved data is shown and marked stale."
            : "Live Command Centre data is stale. Refresh to load the latest backend state."}
        </StaleBanner>
      )}
      <div className="command-questions" aria-label="Command summary">
        <Link
          className={`command-question ${incidentsUnavailable ? "degraded" : status}`}
          to={primary ? `/incidents/${primary.id}` : "/incidents"}
        >
          <span className="eyebrow">What is broken</span>
          <strong>
            {incidentsQuery.isLoading
              ? "Loading live incidents"
              : incidentsUnavailable
                ? "Live incidents unavailable"
                : primary
                  ? `${primary.severity} · ${primary.title}`
                  : "No current verified faults"}
          </strong>
          <small>
            {incidentsUnavailable
              ? liveErrorDescription(
                  incidentsQuery.error,
                  "The live incident request failed. Simulated incidents were not loaded.",
                )
              : primary
                ? (
                    <>
                      <ResourceLabel
                        resource={primary.resource}
                        compact={primary.resourceCompact}
                      />
                      {" · "}
                      {primary.status}
                      {" · since "}
                      {primary.started}
                    </>
                  )
                : reviewQueue.length
                  ? `${reviewQueue.length} historical incidents remain open for review`
                  : "Estate incident queue is clear"}
          </small>
        </Link>
        <Link
          className={`command-question ${incidentsUnavailable ? "degraded" : status}`}
          to="/incidents"
        >
          <span className="eyebrow">What is the impact</span>
          <strong>
            {incidentsUnavailable
              ? "Impact unavailable"
              : resources.length
                ? `${resources.length} resource${resources.length === 1 ? "" : "s"} affected`
                : "No resource impact"}
          </strong>
          <small>
            {incidentsUnavailable
              ? "Impact is derived from live incidents only."
              : resources.length
                ? resources
                    .slice(0, 3)
                    .map((item) => item.resource)
                    .join(" · ")
                : `${currentFaults.length} current faults · ${reviewQueue.length} historical review · ${anomalies.length} current anomalies`}
          </small>
        </Link>
        <Link
          className={`command-question ${incidentsUnavailable ? "degraded" : status}`}
          to={action.path}
        >
          <span className="eyebrow">What to do next</span>
          <strong>
            {incidentsUnavailable ? "Retry live incident load" : action.label}
          </strong>
          <small>
            {incidentsUnavailable
              ? "Open the incident list after the live request recovers."
              : investigation?.recommendedActions[0] || action.detail}
          </small>
        </Link>
      </div>
      {status === "healthy" && !incidentsUnavailable && !anomaliesUnavailable && (
        <div className="command-healthy">
          <strong>Estate is healthy</strong>
          <span>
            {reviewQueue.length
              ? `No current verified faults or anomalies. ${reviewQueue.length} historical incidents remain open for review.`
              : "No open incidents or current anomalies in the live backend."}
          </span>
        </div>
      )}
      <Panel
        title="Estate summary"
        subtitle="Compact live health from incidents, anomalies, Prometheus, inventory and Alertmanager"
        action={<Badge tone="green">LIVE BACKEND</Badge>}
      >
        <div className="estate-summary">
          <Link to="/incidents">
            Current faults{" "}
            <strong>
              {incidentsUnavailable ? "Unavailable" : incidentsQuery.isLoading ? "…" : currentFaults.length}
            </strong>
          </Link>
          <Link to="/incidents">
            Critical{" "}
            <strong>
              {incidentsUnavailable
                ? "Unavailable"
                : currentFaults.filter((incident) => incident.severity === "Critical").length}
            </strong>
          </Link>
          <Link to="/copilot?view=anomalies">
            Anomalies{" "}
            <strong>
              {anomaliesUnavailable
                ? "Unavailable"
                : anomaliesQuery.isLoading
                  ? "…"
                  : (anomaliesQuery.data?.total ?? anomalies.length)}
            </strong>
          </Link>
          <span>
            Last scan{" "}
            <strong>
              {metricsUnavailable
                ? "Unavailable"
                : metricsQuery.data?.last_scan
                  ? new Date(metricsQuery.data.last_scan * 1000)
                      .toISOString()
                      .replace(".000Z", "Z")
                  : metricsQuery.isLoading
                    ? "…"
                    : "Unavailable"}
            </strong>
          </span>
          <span>
            Alerts{" "}
            <strong>
              {alertsUnavailable
                ? "Unavailable"
                : alertsQuery.isLoading
                  ? "…"
                  : firingAlerts.length}
            </strong>
          </span>
          <span>
            Estate telemetry{" "}
            <strong>
              {estateUnavailable
                ? "Unavailable"
                : formatEstateHealth(
                    estateQuery.data,
                    estateQuery.isLoading ? "loading" : estateQuery.isError ? "error" : "ready",
                  )}
            </strong>
          </span>
        </div>
      </Panel>
      <div className="command-ops">
        <Panel
          title="Current verified faults"
          subtitle="Open incidents that match current detector findings. Historical review stays separate."
          action={
            <Link className="text-link" to="/incidents">
              View all <ChevronRight size={13} />
            </Link>
          }
        >
          {incidentsQuery.isLoading ? (
            <LoadingState label="Loading live incidents" />
          ) : incidentsUnavailable ? (
            <ErrorState
              title="Live incidents unavailable"
              description={liveErrorDescription(
                incidentsQuery.error,
                "The live incident request failed. Simulated incidents were not loaded.",
              )}
            />
          ) : visiblePriority.length ? (
            <DataTable>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Incident</th>
                  <th>Resource</th>
                </tr>
              </thead>
              <tbody>
                {visiblePriority.map((incident) => (
                  <tr key={incident.id}>
                    <td>
                      <SeverityBadge severity={incident.severity} />
                    </td>
                    <td>
                      <Link to={`/incidents/${incident.id}`}>{incident.title}</Link>
                      <LiveId id={incident.id} />
                    </td>
                    <td>
                      <ResourceLabel
                        resource={incident.resource}
                        compact={incident.resourceCompact}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <Empty
              title="No current verified faults"
              description="Open historical incidents that do not match current detector findings stay in the review queue."
            />
          )}
        </Panel>
        <Panel
          title="Firing alerts"
          subtitle="Read-only Alertmanager signals"
          action={
            <Link className="text-link" to="/alerts">
              Alert centre <ChevronRight size={13} />
            </Link>
          }
        >
          {alertsQuery.isLoading ? (
            <LoadingState label="Loading live alerts" />
          ) : alertsUnavailable ? (
            <Empty
              title="Live alerts unavailable"
              description="Alertmanager is unavailable or disabled. Demonstration alerts were not loaded."
            />
          ) : firingAlerts.length ? (
            <DataTable>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Alert</th>
                  <th>Resource</th>
                </tr>
              </thead>
              <tbody>
                {firingAlerts.slice(0, 6).map((alert) => (
                  <tr key={alert.id}>
                    <td>
                      <SeverityBadge severity={alert.severity} />
                    </td>
                    <td>{alert.name}</td>
                    <td>
                      <ResourceLabel resource={alert.resource} compact={alert.resource} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <Empty
              title="No firing alerts"
              description="Alertmanager returned no active alerts."
            />
          )}
        </Panel>
      </div>
      <Panel
        title="Historical review queue"
        subtitle="Open incidents that are not current detector findings. These records need operator review."
        action={
          <Link className="text-link" to="/incidents">
            Incident list <ChevronRight size={13} />
          </Link>
        }
      >
        {incidentsQuery.isLoading ? (
          <LoadingState label="Loading live incidents" />
        ) : incidentsUnavailable ? (
          <ErrorState
            title="Live incidents unavailable"
            description={liveErrorDescription(
              incidentsQuery.error,
              "The live incident request failed. Simulated incidents were not loaded.",
            )}
          />
        ) : reviewQueue.length ? (
          <DataTable>
            <thead>
              <tr>
                <th>Severity</th>
                <th>Incident</th>
                <th>Resource</th>
              </tr>
            </thead>
            <tbody>
              {reviewQueue.slice(0, 6).map((incident) => (
                <tr key={incident.id}>
                  <td>
                    <SeverityBadge severity={incident.severity} />
                  </td>
                  <td>
                    <Link to={`/incidents/${incident.id}`}>{incident.title}</Link>
                    <LiveId id={incident.id} />
                  </td>
                  <td>
                    <ResourceLabel
                      resource={incident.resource}
                      compact={incident.resourceCompact}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        ) : (
          <Empty
            title="No historical incidents awaiting review"
            description="Every open incident currently matches a detector finding, or the queue is clear."
          />
        )}
      </Panel>
      <div className="command-ops">
        <Panel
          title="Current anomalies"
          subtitle="Current backend detector output"
          action={
            <Link className="text-link" to="/copilot?view=anomalies">
              Anomaly intelligence <ChevronRight size={13} />
            </Link>
          }
        >
          {anomaliesQuery.isLoading ? (
            <LoadingState label="Loading live anomalies" />
          ) : anomaliesUnavailable ? (
            <ErrorState
              title="Live anomalies unavailable"
              description={liveErrorDescription(
                anomaliesQuery.error,
                "The live anomaly request failed. Simulated anomalies were not loaded.",
              )}
            />
          ) : anomalies.length ? (
            <DataTable>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Anomaly</th>
                  <th>Resource</th>
                </tr>
              </thead>
              <tbody>
                {anomalies.slice(0, 6).map((anomaly) => (
                  <tr key={anomaly.fingerprint}>
                    <td>
                      <SeverityBadge severity={anomaly.severity} />
                    </td>
                    <td>{anomaly.summary}</td>
                    <td>
                      <ResourceLabel
                        resource={anomaly.resource}
                        compact={anomaly.resourceCompact}
                      />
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
        <Panel
          title="Latest investigation findings"
          subtitle={
            primary
              ? "Stored RCA for the priority incident"
              : "Stored RCA for the historical review queue"
          }
          action={
            investigation?.advisory ? <Badge tone="purple">ADVISORY</Badge> : undefined
          }
        >
          {!investigationTarget ? (
            <Empty
              title="No investigation selected"
              description="Findings appear when a live incident is open."
            />
          ) : investigationQuery.isLoading ? (
            <LoadingState label="Loading stored investigation" />
          ) : investigationQuery.isError ? (
            <ErrorState
              title="Investigation unavailable"
              description={liveErrorDescription(
                investigationQuery.error,
                "The live investigation request failed. Simulated findings were not loaded.",
              )}
            />
          ) : investigation && investigation.diagnosisStatus !== "not_investigated" ? (
            <div className="command-finding">
              <p>
                <strong>{investigation.rootCause ?? "No stored root cause"}</strong>
              </p>
              <p className="fine-print">
                {DIAGNOSIS_STATUS_LABEL[investigation.diagnosisStatus]}
                {investigation.confidence != null
                  ? ` · confidence ${investigation.confidence}`
                  : ""}
                {investigation.modelName ? ` · ${investigation.modelName}` : ""}
                {!primary ? " · historical review" : ""}
              </p>
              <Link className="text-link" to={`/incidents/${investigationTarget.id}`}>
                Open stored investigation <ChevronRight size={13} />
              </Link>
            </div>
          ) : (
            <Empty
              title="No stored investigation"
              description="Investigate this incident from the incident or Copilot page. Simulated findings were not loaded."
            />
          )}
        </Panel>
      </div>
      <Panel
        title="RCA evidence"
        subtitle="Supporting evidence from the stored investigation"
        action={<Badge tone="green">VERIFIED</Badge>}
      >
        {!investigationTarget ? (
          <Empty
            title="No RCA evidence"
            description="Evidence appears when a live incident is open."
          />
        ) : investigationQuery.isLoading ? (
          <LoadingState label="Loading RCA evidence" />
        ) : investigationQuery.isError ? (
          <ErrorState
            title="RCA evidence unavailable"
            description={liveErrorDescription(
              investigationQuery.error,
              "The live investigation request failed. Simulated evidence was not loaded.",
            )}
          />
        ) : investigation?.supportingEvidence.length ? (
          <div className="evidence-links">
            {investigation.supportingEvidence.slice(0, 6).map((item) => (
              <Link key={item.reference} to={`/incidents/${investigationTarget.id}`}>
                <span>{item.reference}</span>
                {item.resourceCompact} · {item.value}
              </Link>
            ))}
          </div>
        ) : (
          <Empty
            title="No RCA evidence references"
            description="This incident has no supporting RCA evidence references yet."
          />
        )}
      </Panel>
      <Panel
        className="briefing"
        title="Recommended next actions"
        subtitle="Advisory only. Correlation is not proof of causation. Nothing is executed."
        action={<Badge tone="purple">ADVISORY</Badge>}
      >
        {investigation?.recommendedActions.length ? (
          <ol className="step-list">
            {investigation.recommendedActions.slice(0, 3).map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
        ) : (
          <ol className="step-list">
            <li>
              <Link to={action.path}>{action.label}</Link>
            </li>
            <li>
              <Link to="/incidents">Open the live incident list</Link>
            </li>
            <li>
              <Link to="/copilot?view=anomalies">Review current anomalies</Link>
            </li>
          </ol>
        )}
        {investigationTarget && (
          <div className="actions">
            <Link className="btn btn-primary" to={`/incidents/${investigationTarget.id}`}>
              Open incident RCA
            </Link>
            <Link className="btn btn-secondary" to={`/copilot?incident=${investigationTarget.id}`}>
              Open in Copilot
            </Link>
          </div>
        )}
      </Panel>
    </div>
  );
}
