import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ChevronRight,
  CircleAlert,
  Radar,
  ShieldCheck,
  TrendingUp,
  ArrowUpRight,
  MoreHorizontal,
  Globe2,
  Layers3,
  Sparkles,
} from "lucide-react";
import { Badge, PageHeader, Panel } from "../../components/ui";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import { useStore } from "../../stores/useStore";
import { seriesFor } from "../../services/mock";
import { anomalies, events, evidence } from "../../services/mock/data";

function sparkPoints(values: Array<number | null>) {
  const samples = values.filter((value): value is number => value !== null);
  const step = Math.max(1, Math.floor(samples.length / 11));
  const points = samples.filter((_, index) => index % step === 0).slice(-11);
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  return points
    .map((value, index) => `${index * 10},${32 - ((value - min) / span) * 26}`)
    .join(" ");
}

function lastValue(values: Array<number | null>) {
  return [...values].reverse().find((value) => value !== null) ?? 0;
}

export default function Overview() {
  const store = useStore(),
    navigate = useNavigate();
  const active = store.incidents.filter((i) => i.status !== "Resolved");
  const firing = store.alerts.filter((a) => a.state === "Firing");
  const critical = firing.filter((a) => a.severity === "Critical").length;
  const primary = active.find((i) => i.severity === "P1") ?? active[0];
  const health = Math.max(
    72,
    100 - active.filter((i) => i.severity === "P1").length * 1.1 - critical * 0.4,
  ).toFixed(1);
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
  const memoryNow = lastValue(memory[0].values);
  const cpuNow = lastValue(cpu[0].values);
  const ioNow = lastValue(cpu[2].values);
  return (
    <>
      <PageHeader
        eyebrow="WHAT NEEDS ATTENTION NOW"
        title="Operations command centre"
        description="Start here for anomalies, incidents, likely cause and the next investigation step."
        actions={
          <Link className="btn btn-secondary" to="/incidents/INC-2041">
            <ArrowUpRight size={15} /> Open INC-2041
          </Link>
        }
      />
      <div className="health-banner">
        <div className="health-score">
          <ShieldCheck size={22} />
          <div>
            <strong>
              {health}
              <span>/ 100</span>
            </strong>
            <small>Overall estate health</small>
          </div>
        </div>
        <div className="health-summary">
          <strong>
            {primary
              ? `${primary.severity} · ${primary.title}`
              : "No active incidents"}
          </strong>
          <span>
            {anomalies.length} anomalies, {firing.length} firing alerts and{" "}
            {active.length} open incidents. Simulated intelligence is marked
            throughout.
          </span>
        </div>
        <Link to={primary ? `/incidents/${primary.id}` : "/incidents"}>
          Investigate <ChevronRight size={16} />
        </Link>
      </div>
      <div className="situation-strip">
        <Link to={primary ? `/incidents/${primary.id}` : "/incidents"}>
          <span className="eyebrow">PRIMARY INCIDENT</span>
          <strong>{primary ? primary.id : "None"}</strong>
          <small>
            {primary
              ? `${primary.status} · ${primary.owner} · since ${primary.started}`
              : "Estate is clear"}
          </small>
        </Link>
        <Link to="/copilot?view=anomalies">
          <span className="eyebrow">ANOMALY DETECTIONS</span>
          <strong>{String(anomalies.length).padStart(2, "0")}</strong>
          <small>Snapshot 10:00 UTC · worker-03 and elasticsearch-0</small>
        </Link>
        <Link to="/incidents/INC-2041">
          <span className="eyebrow">LEADING RCA</span>
          <strong>Elasticsearch RSS</strong>
          <small>Moderate confidence · correlation, not causation</small>
        </Link>
        <Link to="/explore?metric=container_memory_working_set_bytes">
          <span className="eyebrow">NEXT ACTION</span>
          <strong>Check heap limits</strong>
          <small>Compare RSS with the 09:34 UTC baseline</small>
        </Link>
      </div>
      <div className="kpi-grid">
        {[
          {
            label: "ANOMALIES",
            value: String(anomalies.length).padStart(2, "0"),
            unit: "",
            detail: "Detected in the current scenario",
            icon: Radar,
            tone: "amber",
            path: "/copilot?view=anomalies",
            spark: sparkPoints(memory[0].values),
          },
          {
            label: "ACTIVE INCIDENTS",
            value: String(active.length).padStart(2, "0"),
            unit: "",
            detail: `${active.filter((i) => i.severity === "P1").length} critical · requires attention`,
            icon: CircleAlert,
            tone: "red",
            path: "/incidents",
            spark: sparkPoints(memory[0].values),
          },
          {
            label: "ALERTS FIRING",
            value: String(firing.length).padStart(2, "0"),
            unit: "",
            detail: `${critical} critical · ${firing.filter((a) => a.incidentId).length} linked to incidents`,
            icon: Activity,
            tone: "amber",
            path: "/alerts",
            spark: sparkPoints(cpu[0].values),
          },
          {
            label: "SERVICE AVAILABILITY",
            value: "99.98",
            unit: "%",
            detail: "+0.03% vs previous period",
            icon: Activity,
            tone: "green",
            path: "/dashboards/dash-13",
            spark: sparkPoints(cpu[0].values),
          },
        ].map((k) => (
          <button
            className="kpi panel"
            key={k.label}
            onClick={() => navigate(k.path)}
          >
            <div className="row-between">
              <span className="eyebrow">{k.label}</span>
              <k.icon size={16} />
            </div>
            <div className="kpi-main">
              <strong>
                {k.value}
                <span>{k.unit}</span>
              </strong>
              <svg viewBox="0 0 100 35" aria-hidden="true">
                <polyline
                  points={k.spark}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                />
              </svg>
            </div>
            <div className={`kpi-detail ${k.tone}`}>
              <TrendingUp size={12} />
              {k.detail}
            </div>
          </button>
        ))}
      </div>
      <div className="insight-grid insight-lead">
        <Panel
          title="Anomaly detections"
          subtitle="Deterministic deviations from the current demonstration scenario"
          action={
            <Link className="text-link" to="/copilot?view=anomalies">
              View all <ChevronRight size={13} />
            </Link>
          }
        >
          <div className="anomaly-list">
            {anomalies.map((anomaly, index) => (
              <Link
                key={anomaly.id}
                to={`/explore?metric=${encodeURIComponent(anomaly.metric)}`}
              >
                <div>
                  <strong>{evidence[index]?.title ?? anomaly.metric}</strong>
                  <small>
                    {anomaly.resource} · {anomaly.time} UTC
                  </small>
                </div>
                <Badge tone="amber">{anomaly.deviation}</Badge>
              </Link>
            ))}
          </div>
        </Panel>
        <Panel
          className="briefing"
          title={
            <>
              <Sparkles size={16} /> Root cause analysis
            </>
          }
          action={<Badge tone="purple">SIMULATED</Badge>}
        >
          <div className="briefing-meta">
            <span className="pulse-dot" /> INC-2041 · 10:00 UTC
          </div>
          <h3>Memory pressure on worker-03</h3>
          <p>
            Elasticsearch container RSS rose 34% before the node crossed 90%
            memory. Search API and catalogue latency may follow.
          </p>
          <div className="confidence">
            <Badge tone="amber">Moderate confidence</Badge>
            <span>3 evidence links</span>
          </div>
          <div className="divider" />
          <span className="eyebrow">MOST LIKELY CONTRIBUTOR</span>
          <p className="strong">
            Container RSS increased before the memory pressure alert.
          </p>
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
          <p className="fine-print">
            CPU remains in range. No OOM-kill log or deployment event has been
            verified. Correlation is not proof of causation.
          </p>
          <span className="eyebrow">RECOMMENDED NEXT STEPS</span>
          <ol className="step-list">
            <li>Compare heap and container limits.</li>
            <li>Inspect workload changes around 09:34 UTC.</li>
            <li>Review OOM and garbage collection logs.</li>
          </ol>
          <div className="actions">
            <Link className="btn btn-primary" to="/incidents/INC-2041">
              Open incident RCA
            </Link>
            <Link className="btn btn-secondary" to="/copilot">
              Ask Sentinel
            </Link>
          </div>
        </Panel>
      </div>
      <div className="insight-grid">
        <Panel
          title="Priority incidents"
          subtitle="Issues with the greatest operational impact"
          action={
            <Link className="text-link" to="/incidents">
              View all <ChevronRight size={13} />
            </Link>
          }
        >
          <div className="anomaly-list">
            {active.slice(0, 4).map((i) => (
              <Link key={i.id} to={`/incidents/${i.id}`}>
                <div>
                  <strong>{i.title}</strong>
                  <small>
                    {i.id} · {i.services[0]} · {i.status} · {i.owner} · since{" "}
                    {i.started}
                  </small>
                </div>
                <Badge
                  tone={
                    i.severity === "P1"
                      ? "red"
                      : i.severity === "P2"
                        ? "amber"
                        : "blue"
                  }
                >
                  {i.severity}
                </Badge>
              </Link>
            ))}
          </div>
        </Panel>
        <Panel
          title="Situation timeline"
          subtitle="How the worker-03 scenario unfolded"
        >
          <div className="timeline command-timeline">
            {events.map((event) => (
              <Link key={event.time} to="/incidents/INC-2041">
                <span className="timeline-time">
                  {event.time}
                  <small>UTC</small>
                </span>
                <span className="timeline-node" />
                <div>
                  <strong>{event.title}</strong>
                  <p>{event.detail}</p>
                </div>
              </Link>
            ))}
          </div>
        </Panel>
      </div>
      <div className="overview-grid">
        <Panel
          title="Fleet saturation"
          subtitle="Resource utilisation across the production fleet"
          action={
            <div className="row">
              <Badge tone="green">
                <span className="pulse-dot" /> DEMO TELEMETRY
              </Badge>
              <Link
                className="icon-link"
                aria-label="Explore fleet metrics"
                to="/explore"
              >
                <MoreHorizontal size={18} />
              </Link>
            </div>
          }
        >
          <div className="chart-summary">
            <div>
              <span className="legend-dot purple" />
              Memory
              <strong>
                {memoryNow}
                <span>%</span>
              </strong>
              <small className={memoryNow >= 90 ? "red-text" : undefined}>
                {memoryNow >= 90 ? "Above baseline" : "Within range"}
              </small>
            </div>
            <div>
              <span className="legend-dot blue" />
              CPU
              <strong>
                {cpuNow}
                <span>%</span>
              </strong>
              <small>Within range</small>
            </div>
            <div>
              <span className="legend-dot teal" />
              I/O saturation
              <strong>
                {ioNow}
                <span>%</span>
              </strong>
              <small>Within range</small>
            </div>
          </div>
          <TelemetryChart
            series={[
              { ...memory[0], name: "Memory" },
              { ...cpu[0], name: "CPU" },
              { ...cpu[2], name: "I/O saturation" },
            ]}
            query="node_memory_MemAvailable_bytes"
            type="Area chart"
            height={240}
            onDrill={() => navigate("/explore")}
          />
          <div className="panel-footnote">
            <span className="event-marker" /> 09:42 UTC · Memory pressure
            detected on worker-03
            <Link to="/incidents/INC-2041">
              View event <ChevronRight size={12} />
            </Link>
          </div>
        </Panel>
        <Panel
          title="Firing alerts"
          subtitle="Open signals, with incident links where correlated"
          action={
            <Link className="text-link" to="/alerts">
              Alert centre <ChevronRight size={13} />
            </Link>
          }
        >
          <div className="anomaly-list">
            {firing.slice(0, 5).map((alert) => (
              <Link
                key={alert.id}
                to={alert.incidentId ? `/incidents/${alert.incidentId}` : "/alerts"}
              >
                <div>
                  <strong>{alert.name}</strong>
                  <small>
                    {alert.resource} · {alert.value} · {alert.firstSeen}
                    {alert.incidentId ? ` · ${alert.incidentId}` : ""}
                  </small>
                </div>
                <Badge tone={alert.severity === "Critical" ? "red" : "amber"}>
                  {alert.severity}
                </Badge>
              </Link>
            ))}
          </div>
        </Panel>
      </div>
      <div className="overview-grid">
        <Panel
          title="Service health"
          action={<Badge tone="green">97.9% healthy</Badge>}
        >
          <div className="service-health">
            {[
              ["Kubernetes clusters", "12 / 12", 100],
              ["Database instances", "48 / 48", 100],
              ["Application services", "143 / 146", 97.9],
              ["Infrastructure targets", "1,280 / 1,284", 99.7],
            ].map(([label, value, percent]) => (
              <Link to="/dashboards" key={label}>
                <div className="row-between">
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
                <div className="progress">
                  <span style={{ width: `${percent}%` }} />
                </div>
              </Link>
            ))}
          </div>
          <div className="slo-strip">
            <ShieldCheck size={19} />
            <div>
              <strong>99.95% SLO compliance</strong>
              <small>Within monthly error budget</small>
            </div>
            <Link to="/dashboards/dash-13" aria-label="View SLO dashboard">
              <ChevronRight size={16} />
            </Link>
          </div>
        </Panel>
        <Panel title="Regional health" action={<Globe2 size={16} />}>
          <div className="region-grid">
            {[
              ["EU-West", "99.94%", "Degraded"],
              ["EU-Central", "100%", "Healthy"],
              ["US-East", "99.99%", "Healthy"],
            ].map(([region, value, status]) => (
              <Link key={region} to="/dashboards">
                <span>{region}</span>
                <strong>{value}</strong>
                <Badge tone={status === "Healthy" ? "green" : "amber"}>
                  {status}
                </Badge>
              </Link>
            ))}
          </div>
        </Panel>
      </div>
      <div className="bottom-grid">
        <Panel title="Resource availability" action={<Layers3 size={16} />}>
          <div className="resource-matrix">
            {Array.from({ length: 48 }, (_, i) => (
              <Link
                key={i}
                to={`/dashboards/dash-${(i % 23) + 1}`}
                className={
                  i === 17 ? "critical" : i === 24 || i === 38 ? "warning" : ""
                }
                aria-label={`Resource ${i + 1}: ${i === 17 ? "critical" : i === 24 || i === 38 ? "warning" : "healthy"}`}
                title={`Resource ${i + 1} · ${i === 17 ? "Memory pressure" : "Reporting"}`}
              />
            ))}
          </div>
          <p className="fine-print">
            Grouped production targets · click to inspect a dashboard
          </p>
        </Panel>
        <Panel title="Investigation shortcuts">
          <div className="shortcut-list">
            <Link to="/incidents/INC-2041">Open INC-2041 investigation</Link>
            <Link to="/copilot?view=anomalies">Review anomaly intelligence</Link>
            <Link to="/dashboards/dash-1">Kubernetes Operations dashboard</Link>
            <Link to="/explore">Query fleet metrics</Link>
            <Link to="/alerts">Acknowledge firing alerts</Link>
          </div>
        </Panel>
      </div>
    </>
  );
}
