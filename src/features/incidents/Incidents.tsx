import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Check, Clock3, Download, MessageSquare, Sparkles } from "lucide-react";
import {
  Badge,
  Button,
  Empty,
  Modal,
  PageHeader,
  Panel,
  Select,
} from "../../components/ui";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import { Briefing } from "../../components/intelligence/Intelligence";
import { useStore } from "../../stores/useStore";
import { events, evidence } from "../../services/mock/data";
import { download } from "../../utils/export";
const lifecycle = [
  "Detected",
  "Acknowledged",
  "Investigating",
  "Identified",
  "Mitigated",
  "Resolved",
];
export default function Incidents() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const store = useStore();
  const incident = store.incidents.find((i) => i.id === id);
  const [selected, setSelected] = useState(1),
    [note, setNote] = useState(""),
    [evidenceOpen, setEvidenceOpen] = useState(false),
    [summary, setSummary] = useState("");
  if (!id) {
    const history = params.get("view") === "history";
    const list = store.incidents.filter((i) =>
      history ? i.status === "Resolved" : i.status !== "Resolved",
    );
    return (
      <>
        <PageHeader
          eyebrow="UNDERSTAND THE IMPACT"
          title={history ? "Incident history" : "Active incidents"}
          description="Correlate the evidence, coordinate your response and track recovery."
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
        <Panel
          title={`${list.length} ${history ? "resolved" : "open"} incidents`}
        >
          {list.length ? (
            <div className="table-wrap">
              <table>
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
                        <Badge tone={i.severity === "P1" ? "red" : "amber"}>
                          {i.severity}
                        </Badge>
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
              </table>
            </div>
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
      </>
    );
  }
  if (!incident) return <Empty title="Incident not found" />;
  const index = lifecycle.indexOf(incident.status),
    related = store.alerts.filter((a) => a.incidentId === id);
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
    <>
      <PageHeader
        eyebrow={`INCIDENT INVESTIGATION / ${incident.id}`}
        title={incident.title}
        description={`Detected 01 Dec 2026 at ${incident.started} · Production / EU-West · ${incident.services.length} affected services`}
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
                      evidence,
                      events,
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
        <Badge tone="red">
          {incident.severity} ·{" "}
          {incident.severity === "P1" ? "Critical" : "Elevated"}
        </Badge>
        <Select
          label="Incident status"
          value={incident.status}
          onChange={(status) => store.updateIncident(incident.id, { status })}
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
          <Panel
            title="Executive synopsis"
            action={<Badge tone="purple">SIMULATED ANALYSIS</Badge>}
          >
            <p className="lead">
              {incident.id === "INC-2041"
                ? "Node memory pressure is affecting search workloads in EU-West. Elasticsearch container RSS increased before memory saturation and three pod restarts."
                : `${incident.services.join(", ")} requires investigation. Review correlated metrics and alert evidence before determining the cause.`}
            </p>
            <div className="impact-grid">
              <div>
                <span className="eyebrow">POTENTIAL BUSINESS IMPACT</span>
                <p>
                  Intermittent search delays may affect product discovery. No
                  confirmed data loss.
                </p>
              </div>
              <div>
                <span className="eyebrow">INVESTIGATION FOCUS</span>
                <p>
                  Validate container memory limits, heap settings and recent
                  workload changes.
                </p>
              </div>
            </div>
          </Panel>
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
              height={280}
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
          <Briefing />
          <Panel title="Root cause hypotheses">
            <Badge tone="amber">Moderate confidence</Badge>
            <h3>Elasticsearch memory growth</h3>
            <p>Container RSS increased 34% before the memory pressure alert.</p>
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
              CPU remains in range. No OOM-kill log or deployment event has been
              verified.
            </p>
            <div className="notice">Correlation is not proof of causation.</div>
          </Panel>
          <Panel title="Recommended investigation">
            <ol className="step-list">
              <li>Compare heap and container limits.</li>
              <li>Inspect workload changes around 09:34 UTC.</li>
              <li>Review OOM and garbage collection logs.</li>
              <li>Validate recovery across search services.</li>
            </ol>
          </Panel>
          <Panel title="Related alerts">
            {related.map((a) => (
              <Link className="related-alert" key={a.id} to="/alerts">
                <Badge tone={a.severity === "Critical" ? "red" : "amber"}>
                  {a.severity}
                </Badge>
                <strong>{a.name}</strong>
                <small>
                  {a.resource} · {a.state}
                </small>
              </Link>
            ))}
          </Panel>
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
            <Badge tone="purple">{e.id}</Badge>
            <h3>{e.title}</h3>
            <p>{e.detail}</p>
            <Link to={`/explore?metric=${encodeURIComponent(e.metric)}`}>
              Inspect {e.metric}
            </Link>
          </div>
        ))}
      </Modal>
    </>
  );
}
