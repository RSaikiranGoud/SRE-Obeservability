import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Badge, Button, Panel } from "../../components/ui";
import { loadJiraStatus, testJiraConnection } from "../../services/copilot/live";
import { LiveApiError } from "../../services/backend/errors";
import { liveIncidentMode } from "../../services/boundary";

export function JiraIntegrations() {
  const [result, setResult] = useState<string>("");
  const status = useQuery({
    queryKey: ["jira-status"],
    queryFn: loadJiraStatus,
    enabled: liveIncidentMode(),
    retry: false,
  });
  const payload = (status.data ?? {}) as {
    status?: string;
    site?: string | null;
    project?: string | null;
    issue_type?: string | null;
    authentication?: string;
    auto_create?: boolean;
    auto_resolve?: boolean;
  };

  if (!liveIncidentMode()) {
    return (
      <Panel title="Jira Cloud">
        <Badge tone="purple">SIMULATED</Badge>
        <p>Jira integration is available in the live console.</p>
      </Panel>
    );
  }

  return (
    <Panel title="Jira Cloud" subtitle="Credentials stay in server-side secrets">
      <Badge tone={payload.status === "configured" ? "green" : "amber"}>
        {payload.status === "configured" ? "CONFIGURED" : "NOT CONFIGURED"}
      </Badge>
      <dl>
        <div>
          <dt>Site URL</dt>
          <dd>{payload.site || "https://lednexora.atlassian.net"}</dd>
        </div>
        <div>
          <dt>Authentication identity</dt>
          <dd>{payload.authentication || "unconfigured"}</dd>
        </div>
        <div>
          <dt>Target project</dt>
          <dd>{payload.project || "Not confirmed"}</dd>
        </div>
        <div>
          <dt>Issue type</dt>
          <dd>{payload.issue_type || "Not confirmed"}</dd>
        </div>
        <div>
          <dt>Automatic ticket creation</dt>
          <dd>{payload.auto_create ? "enabled" : "disabled"}</dd>
        </div>
        <div>
          <dt>Automatic Jira resolution</dt>
          <dd>{payload.auto_resolve ? "enabled" : "disabled"}</dd>
        </div>
      </dl>
      <Button
        variant="default"
        onClick={() => {
          void testJiraConnection()
            .then((body) => setResult(JSON.stringify(body)))
            .catch((caught) =>
              setResult(
                caught instanceof LiveApiError
                  ? caught.code
                  : "connection_failed",
              ),
            );
        }}
      >
        Test Jira connection
      </Button>
      {result && <p role="status">{result}</p>}
      {payload.status !== "configured" && (
        <p className="fine-print">
          Jira Cloud is not configured. Ticket creation stays unavailable until
          server-side credentials and a target project are confirmed.
        </p>
      )}
    </Panel>
  );
}
