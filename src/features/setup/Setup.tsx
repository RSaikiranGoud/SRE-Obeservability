import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, PageHeader, Panel } from "../../components/ui";
import { liveIncidentMode, liveServices } from "../../services/boundary";
import { useStore } from "../../stores/useStore";

const STEPS = [
  "Workspace",
  "Environment",
  "Cluster",
  "Sign-in",
  "Data sources",
  "Connection checks",
  "Dashboards",
  "AI provider",
  "Readiness",
] as const;

type LiveSource = {
  id: string;
  configured?: boolean;
  health?: string;
  credential_reference?: string;
};

export function Setup() {
  const store = useStore();
  const live = liveIncidentMode();
  const [step, setStep] = useState(0);
  const [workspace, setWorkspace] = useState(store.organization || "Operations");
  const [environment, setEnvironment] = useState(store.environment);
  const [cluster, setCluster] = useState("default");
  const [sources, setSources] = useState<LiveSource[]>([]);
  const [notice, setNotice] = useState(
    live
      ? "Live setup reads server-side configuration. Credentials stay in cluster secrets."
      : "Demonstration setup. Simulated sources stay labelled and no credentials are stored.",
  );

  useEffect(() => {
    if (!live) return;
    liveServices()
      .datasources()
      .then((payload) => {
        const items = (payload as { items?: LiveSource[]; cluster?: string }).items ?? [];
        setSources(items);
        const current = (payload as { cluster?: string }).cluster;
        if (current) setCluster(current);
      })
      .catch(() => {
        setNotice("Live catalogue is unavailable. No simulated catalogue was loaded.");
      });
  }, [live]);

  function next() {
    if (step === 0) store.set({ organization: workspace.trim() || "Operations" });
    if (step === 1) store.set({ environment });
    setStep((value) => Math.min(value + 1, STEPS.length - 1));
  }

  return (
    <div className="page">
      <PageHeader
        title="First-time setup"
        description="Register a workspace, environment, cluster and data sources without placing credentials in the browser."
      />
      <Panel title={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`} subtitle={notice}>
        <ol className="setup-steps" aria-label="Setup progress">
          {STEPS.map((label, index) => (
            <li key={label}>
              <Badge tone={index === step ? "teal" : "neutral"}>{label}</Badge>
            </li>
          ))}
        </ol>
        {step === 0 && (
          <label>
            Workspace name
            <input
              aria-label="Workspace name"
              value={workspace}
              onChange={(event) => setWorkspace(event.target.value)}
            />
          </label>
        )}
        {step === 1 && (
          <label>
            Environment
            <input
              aria-label="Environment name"
              value={environment}
              onChange={(event) => setEnvironment(event.target.value)}
            />
          </label>
        )}
        {step === 2 && (
          <p>
            This instance collects cluster <strong>{cluster}</strong>. Additional clusters can be
            registered in Helm with <code>backend.clusterRegistry</code>. Tenant isolation is not
            claimed.
          </p>
        )}
        {step === 3 && (
          <p>
            Configure the OIDC issuer, client ID and redirect URL on the gateway. Sentinel starts
            provider-independent SSO at <Link to="/login">/login</Link> and does not store tokens in
            browser storage.
          </p>
        )}
        {step === 4 && (
          <div>
            <p>
              Data sources are configured on the server. Record only a secret reference, never a
              password, DSN or API token.
            </p>
            <ul>
              {(live ? sources : store.sources.map((source) => ({ id: source.id, configured: true, health: source.status }))).map(
                (source) => (
                  <li key={source.id}>
                    {source.id}: {source.configured ? source.health || "configured" : "unconfigured"}
                  </li>
                ),
              )}
            </ul>
            <Link to="/administration/data-sources">Open data-source administration</Link>
          </div>
        )}
        {step === 5 && (
          <p>
            Connection tests run on the server against authorised endpoints. Unconfigured sources
            remain unconfigured. Sentinel does not invent a successful check.
          </p>
        )}
        {step === 6 && (
          <p>
            Dashboard templates are available for Prometheus, SQL Server, PostgreSQL, Elasticsearch
            and Kafka. Templates do not install databases or middleware.
          </p>
        )}
        {step === 7 && (
          <p>
            Investigation uses the configured LiteLLM gateway when enabled. Deterministic RCA remains
            available. Grok stays disabled until separately approved. Model keys stay in server
            secrets.
          </p>
        )}
        {step === 8 && (
          <p>
            Confirm <Link to="/administration/system-health">system health</Link>, then open the{" "}
            <Link to="/overview">command centre</Link>. Autonomous remediation stays disabled.
          </p>
        )}
        <div className="toolbar">
          <Button type="button" onClick={() => setStep((value) => Math.max(value - 1, 0))} disabled={step === 0}>
            Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button type="button" variant="default" onClick={next}>
              Continue
            </Button>
          ) : (
            <Link to="/overview">Finish setup</Link>
          )}
        </div>
      </Panel>
    </div>
  );
}
