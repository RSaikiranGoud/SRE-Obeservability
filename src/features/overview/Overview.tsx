import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ChevronRight,
  CircleAlert,
  Server,
  ShieldCheck,
  TrendingUp,
  ArrowUpRight,
  MoreHorizontal,
  Globe2,
  Layers3,
} from "lucide-react";
import { Badge, Button, PageHeader, Panel } from "../../components/ui";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import { Briefing } from "../../components/intelligence/Intelligence";
import { useStore } from "../../stores/useStore";
import { seriesFor } from "../../services/mock";
export default function Overview() {
  const store = useStore(),
    navigate = useNavigate();
  const active = store.incidents.filter((i) => i.status !== "Resolved");
  return (
    <>
      <PageHeader
        eyebrow="YOUR ESTATE, AT A GLANCE"
        title="Operations command centre"
        description="Estate health, prioritised signals and the intelligence to act with confidence."
        actions={
          <Link className="btn btn-secondary" to="/dashboards">
            <LayoutIcon /> Browse dashboards
          </Link>
        }
      />
      <div className="health-banner">
        <div className="health-score">
          <ShieldCheck size={22} />
          <div>
            <strong>
              98.4<span>/ 100</span>
            </strong>
            <small>Overall estate health</small>
          </div>
        </div>
        <div className="health-summary">
          <strong>Operational, with areas requiring attention</strong>
          <span>
            {active.length} active incidents across your production estate. Most
            services are performing within their baseline.
          </span>
        </div>
        <Link to="/incidents">
          Review incidents <ChevronRight size={16} />
        </Link>
      </div>
      <div className="kpi-grid">
        {[
          {
            label: "SERVICE AVAILABILITY",
            value: "99.98",
            unit: "%",
            detail: "+0.03% vs previous period",
            icon: Activity,
            tone: "green",
            path: "/dashboards/dash-13",
            spark: [2, 4, 3, 5, 4, 6, 5, 6, 7, 6, 8],
          },
          {
            label: "ACTIVE INCIDENTS",
            value: String(active.length).padStart(2, "0"),
            unit: "",
            detail: `${active.filter((i) => i.severity === "P1").length} critical · requires attention`,
            icon: CircleAlert,
            tone: "red",
            path: "/incidents",
            spark: [2, 2, 3, 2, 3, 4, 3, 4, 4, 4, 4],
          },
          {
            label: "ALERTS FIRING",
            value: String(
              store.alerts.filter((a) => a.state === "Firing").length,
            ).padStart(2, "0"),
            unit: "",
            detail: `${store.alerts.filter((a) => a.state === "Firing" && a.severity === "Critical").length} critical · correlated into incidents`,
            icon: Activity,
            tone: "amber",
            path: "/alerts",
            spark: [3, 5, 3, 6, 4, 8, 5, 6, 8, 7, 9],
          },
          {
            label: "MONITORED TARGETS",
            value: "1,284",
            unit: "",
            detail: "99.7% reporting · 4 missing samples",
            icon: Server,
            tone: "green",
            path: "/dashboards",
            spark: [6, 6, 6, 7, 7, 6, 7, 7, 8, 8, 8],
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
                  points={k.spark
                    .map((v, i) => `${i * 10},${35 - v * 3}`)
                    .join(" ")}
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
                92.8<span>%</span>
              </strong>
              <small className="red-text">Above baseline</small>
            </div>
            <div>
              <span className="legend-dot blue" />
              CPU
              <strong>
                64.2<span>%</span>
              </strong>
              <small>Within range</small>
            </div>
            <div>
              <span className="legend-dot teal" />
              I/O saturation
              <strong>
                34.6<span>%</span>
              </strong>
              <small>Within range</small>
            </div>
          </div>
          <TelemetryChart
            series={[
              {
                ...seriesFor(
                  "node_memory_MemAvailable_bytes",
                  store.environment,
                  store.range,
                )[0],
                name: "Memory",
              },
              {
                ...seriesFor(
                  "node_cpu_seconds_total",
                  store.environment,
                  store.range,
                )[0],
                name: "CPU",
              },
              {
                ...seriesFor(
                  "node_cpu_seconds_total",
                  store.environment,
                  store.range,
                )[2],
                name: "I/O saturation",
              },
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
        <Briefing />
        <Panel
          title="Priority incidents"
          subtitle="Issues with the greatest operational impact"
          action={
            <Link className="text-link" to="/incidents">
              View all <ChevronRight size={13} />
            </Link>
          }
        >
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Incident / affected resource</th>
                  <th>Status</th>
                  <th>Owner</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {active.slice(0, 3).map((i) => (
                  <tr key={i.id}>
                    <td>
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
                    </td>
                    <td>
                      <Link className="table-title" to={`/incidents/${i.id}`}>
                        {i.title}
                      </Link>
                      <small>
                        {i.id} · {i.services[0]} · EU-West
                      </small>
                    </td>
                    <td>
                      <span className="status-label">
                        <span className="status-dot amber" />
                        {i.status}
                      </span>
                      <small>Since {i.started}</small>
                    </td>
                    <td>
                      <span className="small-avatar">
                        {i.owner
                          .split(" ")
                          .map((n) => n[0])
                          .join("")
                          .slice(0, 2)}
                      </span>
                    </td>
                    <td>
                      <Link
                        to={`/incidents/${i.id}`}
                        aria-label={`Investigate ${i.id}`}
                      >
                        <ChevronRight size={16} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mini-metrics">
            <Link to="/incidents">
              <span>Mean time to acknowledge</span>
              <strong>
                3m 24s <span className="green-text">−18%</span>
              </strong>
            </Link>
            <Link to="/incidents?view=history">
              <span>Mean time to resolve</span>
              <strong>
                24m 12s <span className="green-text">−12%</span>
              </strong>
            </Link>
            <Link to="/copilot?view=anomalies">
              <span>Recent anomalies</span>
              <strong>
                03 <span className="muted">last 6h</span>
              </strong>
            </Link>
          </div>
        </Panel>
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
      </div>
      <div className="bottom-grid">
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
        <Panel title="Resource availability" action={<Layers3 size={16} />}>
          <div className="resource-matrix">
            {Array.from({ length: 48 }, (_, i) => (
              <Link
                key={i}
                to={`/dashboards/dash-${(i % 14) + 1}`}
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
      </div>
    </>
  );
}
function LayoutIcon() {
  return <ArrowUpRight size={15} />;
}
