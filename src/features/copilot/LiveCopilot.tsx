import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Empty,
  ErrorState,
  LoadingState,
  Panel,
  SeverityBadge,
  StaleBanner,
} from "../../components/ui";
import { StoredInvestigation } from "../../components/investigation/StoredInvestigation";
import { InvestigateControls } from "../../components/investigation/InvestigateControls";
import { ContractError, LiveApiError } from "../../services/backend/errors";
import {
  loadLiveIncident,
  loadLiveIncidents,
  loadLiveInvestigation,
} from "../../services/incidents/live";
import { mapStoredInvestigation } from "../../services/incidents/investigationView";
import { LiveId, ResourceLabel } from "../../components/live/LiveLabels";
import { LIVE_API_ENABLED } from "../../services/live/access";

function liveErrorMessage(error: unknown): { title: string; description: string } {
  if (error instanceof LiveApiError) {
    if (error.code === "live_api_disabled")
      return {
        title: "Live investigations unavailable",
        description:
          "Live API access is disabled. Simulated Copilot investigations are not shown in live mode.",
      };
    if (error.code === "demo_id_rejected")
      return {
        title: "Demonstration incident rejected",
        description:
          "Live Copilot investigation requires a backend incident UUID. Simulated INC-* records were not loaded.",
      };
    if (error.code === "unauthenticated" || error.code === "invalid_credentials")
      return {
        title: "Authentication required",
        description:
          "Live investigations require an authenticated user session. The backend service token does not authenticate browser users.",
      };
    if (error.code === "unauthorised")
      return {
        title: "Authorisation required",
        description: "This session is not authorised to read live investigations.",
      };
    return {
      title: "Live investigation request failed",
      description: error.message,
    };
  }
  if (error instanceof ContractError)
    return {
      title: "Live investigation response rejected",
      description:
        "The backend payload failed contract validation. Simulated investigations were not loaded.",
    };
  return {
    title: "Live investigation request failed",
    description:
      "The live investigation service failed. Simulated investigations were not loaded.",
  };
}

export default function LiveCopilot() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("incident");
  const listQuery = useQuery({
    queryKey: ["live-incidents", "all"],
    queryFn: () => loadLiveIncidents(),
    retry: false,
  });
  const incidentQuery = useQuery({
    queryKey: ["live-incident", selectedId],
    queryFn: () => loadLiveIncident(selectedId!),
    enabled: Boolean(selectedId),
    retry: false,
  });
  const investigationQuery = useQuery({
    queryKey: ["live-investigation", selectedId],
    queryFn: () => loadLiveInvestigation(selectedId!),
    enabled: Boolean(selectedId) && incidentQuery.isSuccess,
    retry: false,
  });
  const selected = useMemo(
    () => listQuery.data?.find((incident) => incident.id === selectedId),
    [listQuery.data, selectedId],
  );

  if (!LIVE_API_ENABLED) {
    return (
      <ErrorState
        title="Live investigations unavailable"
        description="Live API access is disabled. Simulated Copilot investigations are not shown in live mode."
      />
    );
  }
  if (listQuery.isLoading) return <LoadingState label="Loading live incidents" />;
  if (listQuery.isError) {
    const message = liveErrorMessage(listQuery.error);
    return <ErrorState title={message.title} description={message.description} />;
  }

  const items = listQuery.data ?? [];
  return (
    <div className="copilot-layout">
      <Panel className="conversation-history" title="Live incidents">
        {listQuery.isStale && (
          <StaleBanner>
            Live incident list is stale. Refresh to load the latest backend state.
          </StaleBanner>
        )}
        {items.length ? (
          items.map((incident) => (
            <button
              key={incident.id}
              className="conversation-item"
              onClick={() => setParams({ incident: incident.id })}
              aria-label={`Read stored investigation for ${incident.title}`}
            >
              <span>
                {incident.title}
                <LiveId id={incident.id} />
              </span>
            </button>
          ))
        ) : (
          <Empty
            title="No open incidents"
            description="The live backend returned no open incidents to investigate."
          />
        )}
        <div className="divider" />
        <p className="fine-print">
          Copilot reads stored RCA for a selected backend UUID. Simulated answers are not
          shown as live investigations.
        </p>
      </Panel>
      <div className="conversation-workspace">
        {!selectedId ? (
          <Panel title="Stored investigation">
            <Empty
              title="Select a live incident"
              description="Choose a backend incident UUID to read its stored RCA. Simulated Copilot questions are unavailable in live mode."
            />
          </Panel>
        ) : incidentQuery.isError ? (
          <ErrorState
            title={liveErrorMessage(incidentQuery.error).title}
            description={liveErrorMessage(incidentQuery.error).description}
          />
        ) : investigationQuery.isError ? (
          <ErrorState
            title={liveErrorMessage(investigationQuery.error).title}
            description={liveErrorMessage(investigationQuery.error).description}
          />
        ) : incidentQuery.isLoading ||
          (incidentQuery.isSuccess && investigationQuery.isLoading) ? (
          <LoadingState label="Loading stored investigation" />
        ) : (
          <>
            {(selected || incidentQuery.data) && (
              <div className="investigation-context">
                <SeverityBadge
                  severity={(selected ?? incidentQuery.data)!.severity}
                />
                <div>
                  <strong>
                    {(selected ?? incidentQuery.data)!.title}
                  </strong>
                  <p>
                    <LiveId id={(selected ?? incidentQuery.data)!.id} />
                    {" · "}
                    {(selected ?? incidentQuery.data)!.status}
                    {" · "}
                    <ResourceLabel
                      resource={(selected ?? incidentQuery.data)!.resource}
                      compact={(selected ?? incidentQuery.data)!.resourceCompact}
                    />
                  </p>
                </div>
                <Link
                  className="btn btn-secondary"
                  to={`/incidents/${(selected ?? incidentQuery.data)!.id}`}
                >
                  Open incident
                </Link>
              </div>
            )}
            {(selected || incidentQuery.data) && (
              <InvestigateControls
                incidentId={(selected ?? incidentQuery.data)!.id}
                incidentStatus={(selected ?? incidentQuery.data)!.status}
                hasRevision={Boolean(
                  investigationQuery.data &&
                    investigationQuery.data.status !== "not_investigated",
                )}
              />
            )}
            {investigationQuery.data ? (
              <StoredInvestigation
                investigation={mapStoredInvestigation(investigationQuery.data)}
                stale={investigationQuery.isStale}
              />
            ) : (
              <ErrorState
                title="Investigation unavailable"
                description="The live investigation response was empty. Simulated hypotheses were not loaded."
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function LiveSavedInvestigations() {
  return (
    <Panel title="Saved investigations">
      <Empty
        title="No live saved investigations"
        description="Live Copilot reads stored RCA for a selected incident. Simulated investigations are not shown in live mode."
      />
    </Panel>
  );
}
