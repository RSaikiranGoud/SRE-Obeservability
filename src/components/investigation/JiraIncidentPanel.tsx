import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Panel } from "../ui";
import { useAuth } from "../../features/auth/AuthContext";
import {
  createIncidentJira,
  loadIncidentJira,
  previewIncidentJira,
} from "../../services/copilot/live";
import { LiveApiError } from "../../services/backend/errors";

function canCreate(role: string | null | undefined) {
  return role === "Operator" || role === "Administrator";
}

export function JiraIncidentPanel({ incidentId }: { incidentId: string }) {
  const auth = useAuth();
  const [preview, setPreview] = useState<{
    summary?: string;
    description?: string;
    project?: string | null;
  } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const status = useQuery({
    queryKey: ["incident-jira", incidentId],
    queryFn: () => loadIncidentJira(incidentId),
    retry: false,
  });
  const payload = (status.data ?? {}) as {
    status?: string;
    configured?: boolean;
    link?: { issue_key?: string; issue_url?: string; status?: string } | null;
  };

  return (
    <Panel title="Jira" subtitle="Ticket creation requires confirmation">
      <Badge tone={payload.configured ? "green" : "amber"}>
        {payload.configured ? "CONFIGURED" : "NOT CONFIGURED"}
      </Badge>
      {payload.link?.issue_key ? (
        <p>
          Linked issue{" "}
          <a href={payload.link.issue_url} target="_blank" rel="noreferrer">
            {payload.link.issue_key}
          </a>
          {payload.link.status ? ` · ${payload.link.status}` : ""}
        </p>
      ) : (
        <p className="fine-print">No Jira issue is linked to this incident.</p>
      )}
      <div className="toolbar">
        <Button
          onClick={() => {
            void previewIncidentJira(incidentId)
              .then((result) => setPreview(result as typeof preview))
              .catch((caught) =>
                setError(caught instanceof LiveApiError ? caught.message : "Preview failed"),
              );
          }}
        >
          Preview proposed ticket content
        </Button>
        {canCreate(auth.session?.role) && (
          <Button
            variant="default"
            disabled={!payload.configured || Boolean(payload.link)}
            onClick={() => setConfirm(true)}
          >
            Create Jira ticket
          </Button>
        )}
      </div>
      {preview && (
        <div>
          <strong>{preview.summary}</strong>
          <pre className="fine-print">{preview.description}</pre>
        </div>
      )}
      {confirm && (
        <div className="notice" role="dialog" aria-label="Confirm Jira ticket creation">
          <p>Create a Jira ticket from this incident evidence?</p>
          <Button
            variant="default"
            onClick={() => {
              void createIncidentJira(incidentId)
                .then(() => status.refetch())
                .catch((caught) =>
                  setError(
                    caught instanceof LiveApiError
                      ? caught.code === "jira_unconfigured"
                        ? "Jira is not configured. A ticket was not created."
                        : caught.message
                      : "Jira ticket creation failed.",
                  ),
                )
                .finally(() => setConfirm(false));
            }}
          >
            Confirm ticket creation
          </Button>
          <Button onClick={() => setConfirm(false)}>Cancel</Button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </Panel>
  );
}
