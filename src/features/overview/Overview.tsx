import { Link, useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import {
  Badge,
  DataTable,
  Empty,
  ErrorState,
  PageHeader,
  Panel,
  SeverityBadge,
} from "../../components/ui";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import { useStore } from "../../stores/useStore";
import { seriesFor } from "../../services/mock";
import { anomalies, evidence } from "../../services/mock/data";
import {
  activeIncidents,
  affectedServices,
  commandStatus,
  estateHealth,
  firingAlerts,
  nextAction,
} from "./commandState";
import { liveIncidentMode } from "../../services/boundary";
import LiveIncidents from "../incidents/LiveIncidents";
import LiveAnomalies from "../copilot/LiveAnomalies";

function lastValue(values: Array<number | null>) {
  return [...values].reverse().find((value) => value !== null) ?? 0;
}

export default function Overview() {
  const store = useStore();
  const navigate = useNavigate();
  const active = activeIncidents(store.incidents);
  const firing = firingAlerts(store.alerts, store.environment);
  const primary = active.find((incident) => incident.severity === "P1") ?? active[0];
  const status = commandStatus(active, firing);
  const action = nextAction(primary, firing);
  const services = affectedServices(active);
  const health = estateHealth(active, firing);
  const snapshotRange = "Last 6 hours";
  const memory = seriesFor(
    "node_memory_MemAvailable_bytes",
    store.environment,
    snapshotRange,
  );
  const cpu = seriesFor(
    "node_cpu_seconds_total",
    store.environment,
    snapshotRange,
  );
  const memoryNow = memory[0] ? lastValue(memory[0].values) : null;
  const cpuNow = cpu[0] ? lastValue(cpu[0].values) : null;
  const ioNow = cpu[2] ? lastValue(cpu[2].values) : null;
  const telemetryReady = memoryNow !== null && cpuNow !== null && ioNow !== null;
  const scenarioOpen = active.some((incident) => incident.id === "INC-2041");
  const criticalAlerts = firing.filter((alert) => alert.severity === "Critical").length;

  if (liveIncidentMode()) {
    return (
      <div className="command-centre">
        <PageHeader
          title="Operations command centre"
          description="Live backend incidents and anomalies. Identifiers are backend UUIDs. Demonstration incidents are not mixed into this view."
        />
        <p className="fine-print">
          Alerts, dashboards and Explorer remain simulated and are outside this live activation. Copilot reads stored RCA for live incidents.
        </p>
        <LiveIncidents embedded />
        <LiveAnomalies />
      </div>
    );
  }

  return (
    <div className="command-centre">
      <PageHeader
        title="Operations command centre"
        description={`${store.environment} snapshot · 01 Dec 2026, 10:00 UTC. What is broken, the impact, and the next operator action.`}
        actions={
          primary ? (
            <Link className="btn btn-secondary" to={`/incidents/${primary.id}`}>
              Open {primary.id}
            </Link>
          ) : (
            <Link className="btn btn-secondary" to="/incidents">
              Incident list
            </Link>
          )
        }
      />
      <div className="command-questions" aria-label="Command summary">
        <Link
          className={`command-question ${status}`}
          to={primary ? `/incidents/${primary.id}` : "/incidents"}
        >
          <span className="eyebrow">What is broken</span>
          <strong>
            {primary
              ? `${primary.severity} · ${primary.title}`
              : firing[0]
                ? firing[0].name
                : "No active incidents"}
          </strong>
          <small>
            {primary
              ? `${primary.id} · ${primary.status} · ${primary.owner} · since ${primary.started}`
              : firing.length
                ? `${firing.length} firing alert${firing.length === 1 ? "" : "s"}`
                : "Estate is clear"}
          </small>
        </Link>
        <Link className={`command-question ${status}`} to="/incidents">
          <span className="eyebrow">What is the impact</span>
          <strong>
            {services.length
              ? `${services.length} service${services.length === 1 ? "" : "s"} affected`
              : "No service impact"}
          </strong>
          <small>
            {services.length
              ? services.map((item) => item.service).join(" · ")
              : `${active.length} open incidents · ${firing.length} firing alerts`}
          </small>
        </Link>
        <Link className={`command-question ${status}`} to={action.path}>
          <span className="eyebrow">
            What to do next
            {action.simulated && (
              <>
                {" "}
                <Badge tone="purple">SIMULATED</Badge>
              </>
            )}
          </span>
          <strong>{action.label}</strong>
          <small>{action.detail}</small>
        </Link>
      </div>
      {status === "healthy" && (
        <div className="command-healthy">
          <strong>Estate is healthy</strong>
          <span>
            No unresolved incidents or firing alerts in {store.environment}.
          </span>
        </div>
      )}
      <div className="command-ops">
        <Panel
          title="Active incidents"
          subtitle="Highest severity first"
          action={
            <Link className="text-link" to="/incidents">
              View all <ChevronRight size={13} />
            </Link>
          }
        >
          {active.length ? (
            <DataTable>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Incident</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {active.map((incident) => (
                  <tr key={incident.id}>
                    <td>
                      <SeverityBadge severity={incident.severity} />
                    </td>
                    <td>
                      <Link to={`/incidents/${incident.id}`}>
                        {incident.id} · {incident.title}
                      </Link>
                    </td>
                    <td>{incident.status}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <Empty
              title="No active incidents"
              description="Resolved incidents stay in incident history."
            />
          )}
        </Panel>
        <Panel
          title="Firing alerts"
          subtitle={`${store.environment} · ${criticalAlerts} critical`}
          action={
            <Link className="text-link" to="/alerts">
              Alert centre <ChevronRight size={13} />
            </Link>
          }
        >
          {firing.length ? (
            <DataTable>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Alert</th>
                  <th>Value</th>
                  <th>Incident</th>
                </tr>
              </thead>
              <tbody>
                {firing.map((alert) => (
                  <tr key={alert.id}>
                    <td>
                      <SeverityBadge severity={alert.severity} />
                    </td>
                    <td>
                      <Link
                        to={
                          alert.incidentId
                            ? `/incidents/${alert.incidentId}`
                            : "/alerts"
                        }
                      >
                        {alert.name}
                      </Link>
                    </td>
                    <td>{alert.value}</td>
                    <td>
                      {alert.incidentId ? (
                        <Link to={`/incidents/${alert.incidentId}`}>
                          {alert.incidentId}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <Empty
              title="No firing alerts"
              description={`No firing signals in ${store.environment}.`}
            />
          )}
        </Panel>
      </div>
      <div className="command-ops">
        <Panel title="Affected services" subtitle="From unresolved incidents">
          {services.length ? (
            <ul className="command-services">
              {services.map((item) => (
                <li key={item.service}>
                  <strong>{item.service}</strong>
                  <span>
                    {item.incidents.map((incident, index) => (
                      <span key={incident.id}>
                        {index > 0 ? ", " : ""}
                        <Link to={`/incidents/${incident.id}`}>
                          {incident.id}
                        </Link>
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title="No affected services"
              description="Service impact appears when an incident is open."
            />
          )}
        </Panel>
        <Panel
          title="Verified evidence"
          subtitle="Observed telemetry for the worker-03 scenario"
          action={<Badge tone="green">VERIFIED</Badge>}
        >
          {scenarioOpen ? (
            <div className="evidence-links">
              {evidence.map((item) => (
                <Link
                  key={item.id}
                  to={`/explore?metric=${encodeURIComponent(item.metric)}`}
                >
                  <span>{item.id}</span>
                  {item.title}
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title="No verified evidence"
              description="Evidence links appear while INC-2041 is unresolved."
            />
          )}
        </Panel>
      </div>
      <Panel
        className="briefing"
        title="Recommended next actions"
        subtitle="Simulated guidance. Correlation is not proof of causation."
        action={<Badge tone="purple">SIMULATED</Badge>}
      >
        {scenarioOpen ? (
          <>
            <p>
              Elasticsearch container RSS rose before worker-03 crossed 90%
              memory. Search API and catalogue latency may follow.
            </p>
            <ol className="step-list">
              <li>
                <Link to="/explore?metric=container_memory_working_set_bytes">
                  Compare heap and container limits
                </Link>
              </li>
              <li>
                <Link to="/incidents/INC-2041">
                  Inspect workload changes around 09:34 UTC
                </Link>
              </li>
              <li>
                <Link to="/copilot">Review OOM and garbage collection logs</Link>
              </li>
            </ol>
            <div className="actions">
              <Link className="btn btn-primary" to="/incidents/INC-2041">
                Open incident RCA
              </Link>
              <Link className="btn btn-secondary" to="/copilot">
                Ask Sentinel
              </Link>
              <Link
                className="btn btn-secondary"
                to="/copilot?view=anomalies"
              >
                Review anomalies
              </Link>
            </div>
          </>
        ) : (
          <ol className="step-list">
            <li>
              <Link to={action.path}>{action.label}</Link>
            </li>
            <li>
              <Link to="/alerts">Review the alert centre</Link>
            </li>
            <li>
              <Link to="/dashboards">Check operational dashboards</Link>
            </li>
          </ol>
        )}
      </Panel>
      <Panel
        title="Estate summary"
        subtitle="Secondary health for the current environment"
        action={
          <div className="row">
            <Badge tone="green">DEMO TELEMETRY</Badge>
            <Link className="text-link" to="/explore">
              Explore <ChevronRight size={13} />
            </Link>
          </div>
        }
      >
        {telemetryReady ? (
          <>
            <div className="estate-summary">
              <Link to="/dashboards">
                Health <strong>{health}</strong>
              </Link>
              <Link to="/incidents">
                Incidents <strong>{active.length}</strong>
              </Link>
              <Link to="/alerts">
                Firing <strong>{firing.length}</strong>
              </Link>
              <Link to="/copilot?view=anomalies">
                Anomalies <strong>{anomalies.length}</strong>
              </Link>
              <Link to="/dashboards/dash-13">
                Availability <strong>99.98%</strong>
              </Link>
              <span>
                Memory <strong>{memoryNow}%</strong>
              </span>
              <span>
                CPU <strong>{cpuNow}%</strong>
              </span>
              <span>
                I/O <strong>{ioNow}%</strong>
              </span>
              <span>
                EU-West <strong>Degraded</strong>
              </span>
            </div>
            <TelemetryChart
              series={[
                { ...memory[0]!, name: "Memory" },
                { ...cpu[0]!, name: "CPU" },
                { ...cpu[2]!, name: "I/O saturation" },
              ]}
              query="node_memory_MemAvailable_bytes"
              type="Area chart"
              height={160}
              onDrill={() => navigate("/explore")}
            />
          </>
        ) : (
          <ErrorState description="Estate telemetry is unavailable for this snapshot." />
        )}
      </Panel>
    </div>
  );
}
