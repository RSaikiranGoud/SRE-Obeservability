import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download, MessageSquare, Plus, Send, Sparkles } from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Empty,
  PageHeader,
  Panel,
  Select,
  SeverityBadge,
} from "../../components/ui";
import { InvestigationResult } from "../../components/intelligence/Intelligence";
import { TelemetryChart } from "../../components/charts/TelemetryChart";
import { useStore } from "../../stores/useStore";
import { intelligenceService } from "../../services/mock";
import { anomalies } from "../../services/mock/data";
import { download } from "../../utils/export";
import type { AIInvestigation } from "../../types";
import { compareSeverity } from "../response/responseState";
import { liveIncidentMode } from "../../services/boundary";
import LiveAnomalies from "./LiveAnomalies";
import LiveCopilot, { LiveSavedInvestigations } from "./LiveCopilot";

const questions = [
  "Why did Elasticsearch memory usage increase?",
  "Show Kubernetes pods with unusual restart rates.",
  "Why has SQL Server blocking increased?",
  "Compare application latency against the previous seven days.",
  "Which services are affected by this incident?",
  "Generate a dashboard for Kafka consumer lag.",
];

export default function Copilot() {
  const store = useStore();
  const [params] = useSearchParams();
  const view = params.get("view");
  const [question, setQuestion] = useState(""),
    [context, setContext] = useState("Production estate"),
    [conversation, setConversation] = useState<AIInvestigation[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const activeIncident = liveIncidentMode()
    ? undefined
    : [...store.incidents]
        .filter((incident) => incident.status !== "Resolved")
        .sort((a, b) => compareSeverity(a.severity, b.severity))[0];
  async function investigate(q: string) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await intelligenceService.investigate(
        q,
        `${context} · ${store.range}`,
      );
      setConversation((c) => [...c, result]);
      store.set({ investigations: [result, ...store.investigations] });
      setQuestion("");
    } catch {
      setError("The demo investigation could not complete. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="investigation-surface">
      <PageHeader
        title={
          view === "anomalies"
            ? "Anomaly intelligence"
            : view === "saved"
              ? "Saved investigations"
              : "AI Copilot"
        }
        description={
          liveIncidentMode() && view === "anomalies"
            ? "Live backend anomalies. Copilot investigation reads stored RCA for a selected incident."
            : liveIncidentMode()
              ? "Ask grounded infrastructure questions. Answers use live evidence and the selected model."
              : "Simulated investigation workspace. Review verified evidence before acting on hypotheses."
        }
        actions={
          <>
            <Badge tone={liveIncidentMode() ? "green" : "purple"}>
              {liveIncidentMode() ? "LIVE AI · READ ONLY" : "SIMULATED · READ ONLY"}
            </Badge>
            {!liveIncidentMode() && (
              <>
                <Button
                  onClick={() =>
                    download(
                      "sentinel-conversation.json",
                      JSON.stringify(
                        { demonstration: true, conversation },
                        null,
                        2,
                      ),
                    )
                  }
                >
                  <Download size={15} /> Export
                </Button>
                <Button
                  variant="default"
                  onClick={() => {
                    setConversation([]);
                    setQuestion("");
                  }}
                >
                  <Plus size={15} /> New conversation
                </Button>
              </>
            )}
          </>
        }
      />
      {activeIncident && (
        <div className="investigation-context">
          <SeverityBadge severity={activeIncident.severity} />
          <div>
            <strong>
              Active incident {activeIncident.id} · {activeIncident.title}
            </strong>
            <p>
              {activeIncident.status} · {activeIncident.owner} ·{" "}
              {activeIncident.services.join(", ")} · {context} · {store.range}
            </p>
          </div>
          <Link className="btn btn-secondary" to={`/incidents/${activeIncident.id}`}>
            Open incident
          </Link>
        </div>
      )}
      {view === "anomalies" ? (
        liveIncidentMode() ? (
          <LiveAnomalies />
        ) : (
        <Panel
          title="Recent anomalies"
          subtitle="Deterministic anomalies from the current demonstration scenario."
        >
          <DataTable>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Resource</th>
                <th>Deviation</th>
                <th>Detected</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {anomalies.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link
                      to={`/explore?metric=${encodeURIComponent(a.metric)}`}
                    >
                      <code>{a.metric}</code>
                    </Link>
                  </td>
                  <td>{a.resource}</td>
                  <td>
                    <Badge tone="amber">{a.deviation}</Badge>
                  </td>
                  <td>{a.time} UTC</td>
                  <td>
                    <Button
                      onClick={() => {
                        void investigate(`Investigate ${a.metric}`);
                      }}
                    >
                      Investigate
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          {conversation.map((r) => (
            <InvestigationResult key={r.id} result={r} />
          ))}
        </Panel>
        )
      ) : view === "saved" ? (
        liveIncidentMode() ? (
          <LiveSavedInvestigations />
        ) : (
        <Panel title="Saved investigations">
          {store.investigations.length ? (
            store.investigations.map((r) => (
              <details className="saved-investigation" key={r.id}>
                <summary>
                  {r.question}
                  <Badge tone="purple">SIMULATED</Badge>
                </summary>
                <InvestigationResult result={r} />
              </details>
            ))
          ) : (
            <Empty
              title="No saved investigations"
              description="Ask the Copilot a question to begin."
            />
          )}
        </Panel>
        )
      ) : liveIncidentMode() ? (
        <LiveCopilot />
      ) : (
        <div className="copilot-layout">
          <Panel className="conversation-history" title="Conversations">
            <Button onClick={() => setConversation([])}>
              <Plus size={15} /> New investigation
            </Button>
            <p className="history-label">Recent investigations</p>
            {store.investigations.slice(0, 10).map((r) => (
              <button
                key={r.id}
                className="conversation-item"
                onClick={() => setConversation([r])}
              >
                <MessageSquare size={15} />
                <span>{r.question}</span>
              </button>
            ))}
            {!store.investigations.length && (
              <p className="muted">
                Your investigation history will appear here.
              </p>
            )}
            <div className="divider" />
            <p className="fine-print">
              Hypotheses are simulated. Verified evidence comes from the
              demonstration telemetry snapshot.
            </p>
          </Panel>
          <div className="conversation-workspace">
            <div className="conversation-top">
              <div className="row">
                <span className="ai-orb">
                  <Sparkles size={18} />
                </span>
                <div>
                  <strong>Sentinel intelligence</strong>
                  <small>Simulated · evidence-led investigation</small>
                </div>
              </div>
              <Select
                label="Investigation context"
                value={context}
                onChange={setContext}
                options={[
                  "Production estate",
                  "Kubernetes Operations",
                  "Elasticsearch / worker-03",
                  "Payments API",
                  "SQL Server",
                  "Kafka consumer group",
                ]}
              />
            </div>
            <div className="conversation-scroll">
              {conversation.length === 0 ? (
                <div className="copilot-welcome">
                  <h2>Start an investigation</h2>
                  <p>
                    Ask about the active incident, a metric deviation or a
                    service. Simulated answers stay labelled and do not replace
                    verified evidence.
                  </p>
                  <div className="suggested-questions">
                    {questions.map((q, i) => (
                      <button key={q} onClick={() => void investigate(q)}>
                        <span>
                          {i < 2
                            ? "Infrastructure"
                            : i < 4
                              ? "Performance"
                              : "Investigation"}
                        </span>
                        {q}
                      </button>
                    ))}
                  </div>
                  <div className="notice">
                    Demo workspace · No real model or external services are
                    connected.
                  </div>
                </div>
              ) : (
                conversation.map((r) => (
                  <div className="conversation-turn" key={r.id}>
                    <div className="user-question">
                      <span className="avatar">AM</span>
                      <strong>{r.question}</strong>
                    </div>
                    <InvestigationResult result={r} />
                    <TelemetryChart query={r.evidence[0].metric} height={210} />
                    <Button
                      onClick={() =>
                        void investigate(
                          "Which evidence would validate this hypothesis?",
                        )
                      }
                    >
                      Which evidence would validate this hypothesis?
                    </Button>
                  </div>
                ))
              )}
              {busy && (
                <div className="loading-text" role="status">
                  <Sparkles size={18} /> Assembling simulated investigation from
                  demo metrics…
                </div>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
            <form
              className="copilot-composer"
              onSubmit={(e) => {
                e.preventDefault();
                void investigate(question);
              }}
            >
              <textarea
                rows={2}
                aria-label="Ask Sentinel"
                placeholder="Ask a question about your metrics, alerts or incidents…"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void investigate(question);
                  }
                }}
              />
              <div className="row-between">
                <span>
                  Context: {context} · {store.range}
                </span>
                <Button
                  variant="default"
                  aria-label="Send investigation question"
                  disabled={busy || !question.trim()}
                >
                  <Send size={16} /> Investigate
                </Button>
              </div>
            </form>
            <p className="composer-disclaimer">
              Simulated intelligence. Review evidence before taking operational
              action.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
