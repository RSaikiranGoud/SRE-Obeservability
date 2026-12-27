import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Check, Clock3, Download, MessageSquare, Sparkles } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Empty,
  ErrorState,
  FilterBar,
  Modal,
  PageHeader,
  Panel,
  SearchInput,
  Select,
  SeverityBadge,
} from "../../components/ui";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import { Briefing } from "../../components/intelligence/Intelligence";
import { useStore } from "../../stores/useStore";
import { events, evidence } from "../../services/mock/data";
import { download } from "../../utils/export";
import { compareSeverity } from "../response/responseState";
import { liveIncidentMode } from "../../services/boundary";
import LiveIncidents from "./LiveIncidents";

const lifecycle = [
  "Detected",
  "Acknowledged",
  "Investigating",
  "Identified",
  "Mitigated",
  "Resolved",
];

export default function Incidents() {
  if (liveIncidentMode()) return <LiveIncidents />;
  return <DemoIncidents />;
}

function DemoIncidents() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const store = useStore();
  const incident = store.incidents.find((i) => i.id === id);
  const [selected, setSelected] = useState(1),
    [note, setNote] = useState(""),
    [evidenceOpen, setEvidenceOpen] = useState(false),
    [summary, setSummary] = useState(""),
    [search, setSearch] = useState(""),
    [severity, setSeverity] = useState("All severities"),
    [status, setStatus] = useState("All statuses"),
    [sort, setSort] = useState("Severity");
  if (!id) {
    const history = params.get("view") === "history";
    const list = store.incidents
      .filter((i) => (history ? i.status === "Resolved" : i.status !== "Resolved"))
      .filter(
        (i) =>
          `${i.id} ${i.title} ${i.services.join(" ")}`
            .toLowerCase()
            .includes(search.toLowerCase()) &&
          (severity === "All severities" || i.severity === severity) &&
          (status === "All statuses" || i.status === status),
      )
      .sort((a, b) =>
        sort === "Started"
          ? a.started.localeCompare(b.started)
          : sort === "Status"
            ? a.status.localeCompare(b.status)
            : compareSeverity(a.severity, b.severity),
      );
    return (
      <div className="response-surface">
        <PageHeader
          title={history ? "Incident history" : "Active incidents"}
          description="Prioritise critical incidents, then open the investigation."
        />
        <div className="tabs">
          <Link className={!history ? "active" : ""} to="/incidents">
            Active incidents
          </Link>
          <Link
            className={history ? "active" : ""}
            to="/incidents?view=history"
          >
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
            options={["All severities", "P1", "P2", "P3"]}
          />
          <Select
            label="Filter incident status"
            value={status}
            onChange={setStatus}
            options={["All statuses", ...lifecycle]}
          />
          <Select
            label="Sort incidents"
            value={sort}
            onChange={setSort}
            options={["Severity", "Status", "Started"]}
          />
          <span className="muted">{list.length} matching incidents</span>
        </FilterBar>
        <Panel
          title={`${list.length} ${history ? "resolved" : "open"} incidents`}
        >
          {list.length ? (
            <DataTable>
              <thead>
                <tr>
                  <th>Severity</th>
                  <th>Incident</th>
                  <th>Status</th>
                  <th>Affected services</th>
                  <th>Owner</th>
                  <th>Started</th>
                </tr>
              </thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <SeverityBadge severity={i.severity} />
                    </td>
                    <td>
                      <Link className="table-title" to={`/incidents/${i.id}`}>
                        {i.title}
                      </Link>
                      <small>{i.id}</small>
                    </td>
                    <td>
                      <Badge tone="purple">{i.status}</Badge>
                    </td>
                    <td>{i.services.join(", ")}</td>
                    <td>{i.owner}</td>
                    <td>{i.started}</td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <Empty
              title={
                history ? "No resolved incidents yet" : "No active incidents"
              }
              description={
                history
                  ? "Resolved incidents will appear here with their notes and resolution summary."
                  : "Your demo estate has no open incidents."
              }
            />
          )}
        </Panel>
      </div>
    );
  }
  if (!incident)
    return (
      <ErrorState
        title="Incident not found"
        description="This incident is not in the current demonstration snapshot."
        action={
          <Link className="btn btn-secondary" to="/incidents">
            Return to incidents
          </Link>
        }
      />
    );
  const index = lifecycle.indexOf(incident.status),
    related = store.alerts.filter((a) => a.incidentId === id),
    scenario = incident.id === "INC-2041",
    resources = [...new Set(related.map((alert) => alert.resource))];
  function saveNote() {
    if (!note.trim()) return;
    store.updateIncident(incident!.id, {
      notes: [
        ...incident!.notes,
        `${new Date().toISOString().slice(11, 16)} UTC · Alex Morgan: ${note.trim()}`,
      ],
    });
    setNote("");
  }
  return (
    <div className="response-surface">
      <PageHeader
        title={incident.title}
        description={`${incident.id} · Detected 01 Dec 2026 at ${incident.started} · ${store.environment} / EU-West · ${incident.services.length} affected service${incident.services.length === 1 ? "" : "s"}`}
        actions={
          <>
            <Button
              onClick={() =>
                download(
                  `${id}-report.json`,
                  JSON.stringify(
                    {
                      demonstration: true,
                      snapshot: "2026-12-01T10:00:00Z",
                      incident,
                      evidence: scenario ? evidence : [],
                      events: scenario ? events : [],
                    },
                    null,
                    2,
                  ),
                )
              }
            >
              <Download size={15} /> Export report
            </Button>
            <Button
              variant="default"
              onClick={() => store.set({ aiOpen: true })}
            >
              <Sparkles size={15} /> Investigate with AI
            </Button>
          </>
        }
      />
      <div className="incident-summary">
        <SeverityBadge severity={incident.severity} />
        <Select
          label="Incident status"
          value={incident.status}
          onChange={(next) => store.updateIncident(incident.id, { status: next })}
          options={lifecycle}
        />
        <Select
          label="Incident owner"
          value={incident.owner}
          onChange={(owner) => store.updateIncident(incident.id, { owner })}
          options={Array.from(
            new Set([
              incident.owner,
              "Alex Morgan",
              "Priya Shah",
              "Sam Wilson",
              "Platform SRE",
            ]),
          )}
        />
        <span>
          <Clock3 size={14} /> Snapshot duration: 18m
        </span>
        <div className="tag-list">
          {incident.services.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
      </div>
      <div className="lifecycle">
        {lifecycle.map((s, i) => (
          <button
            className={i <= index ? "complete" : ""}
            key={s}
            onClick={() => store.updateIncident(incident.id, { status: s })}
          >
            <span>{i < index ? <Check size={13} /> : i + 1}</span>
            {s}
          </button>
        ))}
      </div>
      <div className="incident-layout">
        <div>
          <Panel title="Impact" subtitle="Verified from the current incident record">
            <div className="impact-grid">
              <div>
                <span className="eyebrow">AFFECTED SERVICES</span>
                <p>{incident.services.join(", ")}</p>
              </div>
              <div>
                <span className="eyebrow">RELATED ALERTS</span>
                <p>
                  {related.length
                    ? `${related.length} linked · ${related.filter((a) => a.state === "Firing").length} firing`
                    : "No linked alerts"}
                </p>
              </div>
            </div>
          </Panel>
          {scenario ? (
            <>
              <Panel
                title="Correlated signals"
                subtitle="Node memory utilisation · Elasticsearch RSS · restart events"
                action={
                  <Button onClick={() => setEvidenceOpen(true)}>
                    Inspect evidence
                  </Button>
                }
              >
                <TelemetryChart
                  query="node_memory_MemAvailable_bytes"
                  type="Area chart"
                  height={240}
                  selectedTime={events[selected].time}
                />
                <div className="panel-footnote">
                  Selected event: {events[selected].time} UTC ·{" "}
                  {events[selected].title}
                </div>
              </Panel>
              <Panel
                title="Evidence timeline"
                subtitle="Select an event to highlight the corresponding time in the chart."
              >
                <div className="timeline">
                  {events.map((e, i) => (
                    <button
                      key={e.time}
                      className={selected === i ? "active" : ""}
                      onClick={() => setSelected(i)}
                    >
                      <span className="timeline-time">
                        {e.time}
                        <small>UTC</small>
                      </span>
                      <span className="timeline-node" />
                      <div>
                        <strong>{e.title}</strong>
                        <p>{e.detail}</p>
                      </div>
                    </button>
                  ))}
                </div>
              </Panel>
              <Panel
                title="Verified evidence"
                subtitle="Observed telemetry for this incident"
                action={<Badge tone="green">VERIFIED</Badge>}
              >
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
              </Panel>
            </>
          ) : (
            <Panel title="Verified evidence">
              <Empty
                title="No verified evidence"
                description="This incident has no attached telemetry evidence in the current snapshot."
              />
            </Panel>
          )}
          <Panel title="Engineer notes" action={<MessageSquare size={16} />}>
            <div className="notes-list">
              {incident.notes.length ? (
                incident.notes.map((n, i) => <p key={i}>{n}</p>)
              ) : (
                <p className="muted">
                  No notes yet. Add your findings to preserve investigation
                  context.
                </p>
              )}
            </div>
            <form
              className="form-stack"
              onSubmit={(e) => {
                e.preventDefault();
                saveNote();
              }}
            >
              <textarea
                aria-label="Investigation note"
                placeholder="Add findings, observations or a handover note…"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button
                className="self-end"
                variant="default"
                disabled={!note.trim()}
              >
                Add note
              </Button>
            </form>
          </Panel>
          <Panel title="Resolution & post-incident review">
            <label>
              Resolution summary
              <textarea
                aria-label="Resolution summary"
                value={summary || incident.resolution}
                placeholder="Record the confirmed cause, mitigation and validation of recovery…"
                onChange={(e) => setSummary(e.target.value)}
              />
            </label>
            <div className="actions">
              <Button
                onClick={() => {
                  store.updateIncident(incident.id, { resolution: summary });
                  setSummary("");
                }}
              >
                Save summary
              </Button>
              <Button
                disabled={!summary.trim() && !incident.resolution}
                variant="default"
                onClick={() => {
                  store.updateIncident(incident.id, {
                    status: "Resolved",
                    resolution: summary || incident.resolution,
                  });
                }}
              >
                Mark resolved
              </Button>
            </div>
            <p className="fine-print">
              Before resolving, validate recovery and capture follow-up actions
              in the notes.
            </p>
          </Panel>
        </div>
        <div>
          <Panel title="Related alerts" subtitle="Open the alert centre or linked incident">
            {related.length ? (
              <DataTable>
                <thead>
                  <tr>
                    <th>Severity</th>
                    <th>Alert</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>
                  {related
                    .slice()
                    .sort((a, b) => compareSeverity(a.severity, b.severity))
                    .map((a) => (
                      <tr key={a.id}>
                        <td>
                          <SeverityBadge severity={a.severity} />
                        </td>
                        <td>
                          <Link to="/alerts">{a.name}</Link>
                          <small>{a.resource}</small>
                        </td>
                        <td>{a.state}</td>
                      </tr>
                    ))}
                </tbody>
              </DataTable>
            ) : (
              <Empty
                title="No related alerts"
                description="Link an alert from the alert centre."
              />
            )}
          </Panel>
          <Panel title="Affected infrastructure">
            {resources.length ? (
              <ul className="command-services">
                {resources.map((resource) => (
                  <li key={resource}>
                    <strong>{resource}</strong>
                    <Link to="/alerts">Open alerts</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty
                title="No linked infrastructure"
                description="Resources appear when alerts are linked to this incident."
              />
            )}
          </Panel>
          {scenario ? (
            <>
              <Briefing />
              <Panel
                title="Root cause hypotheses"
                subtitle="Simulated analysis. Correlation is not proof of causation."
                action={<Badge tone="purple">SIMULATED</Badge>}
              >
                <Badge tone="amber">Moderate confidence</Badge>
                <h3>Elasticsearch memory growth</h3>
                <p>
                  Container RSS increased 34% before the memory pressure alert.
                </p>
                <h4>Supporting evidence</h4>
                {evidence.map((e) => (
                  <Link
                    className="evidence-line"
                    key={e.id}
                    to={`/explore?metric=${encodeURIComponent(e.metric)}`}
                  >
                    {e.id} · {e.title}
                  </Link>
                ))}
                <h4>Contradictory / missing evidence</h4>
                <p>
                  CPU remains in range. No OOM-kill log or deployment event has
                  been verified.
                </p>
              </Panel>
              <Panel
                title="Recommended investigation"
                action={<Badge tone="purple">SIMULATED</Badge>}
              >
                <ol className="step-list">
                  <li>
                    <Link to="/explore?metric=container_memory_working_set_bytes">
                      Compare heap and container limits.
                    </Link>
                  </li>
                  <li>Inspect workload changes around 09:34 UTC.</li>
                  <li>Review OOM and garbage collection logs.</li>
                  <li>Validate recovery across search services.</li>
                </ol>
              </Panel>
            </>
          ) : (
            <Panel
              title="AI hypotheses"
              action={<Badge tone="purple">SIMULATED</Badge>}
            >
              <p>
                {incident.services.join(", ")} requires investigation. Review
                correlated metrics and alert evidence before determining the
                cause.
              </p>
            </Panel>
          )}
        </div>
      </div>
      <Modal
        open={evidenceOpen}
        onClose={() => setEvidenceOpen(false)}
        title="Underlying evidence"
        description="Deterministic mock evidence for this demonstration."
      >
        {evidence.map((e) => (
          <div className="evidence-card" key={e.id}>
            <Badge tone="green">VERIFIED</Badge>
            <h3>
              {e.id} · {e.title}
            </h3>
            <p>{e.detail}</p>
            <Link to={`/explore?metric=${encodeURIComponent(e.metric)}`}>
              Inspect {e.metric}
            </Link>
          </div>
        ))}
      </Modal>
    </div>
  );
}
