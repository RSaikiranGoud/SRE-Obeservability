import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Sparkles, ShieldCheck, X, Minus, BookOpen, Send } from "lucide-react";
import { Badge, Button, Panel } from "../ui";
import { evidence } from "../../services/mock/data";
import { intelligenceService } from "../../services/mock";
import { useStore } from "../../stores/useStore";
import type { AIInvestigation } from "../../types";
import {
  formatRangeLabel,
  workspaceTimeZone,
} from "../../features/time/timeRange";
function aiWindow(pathname: string, range: string, timeZone: string) {
  if (
    pathname === "/overview" ||
    pathname.startsWith("/alerts") ||
    pathname.startsWith("/incidents")
  )
    return "Snapshot 10:00 UTC";
  return formatRangeLabel(range, timeZone);
}
export function Briefing({ compact = false }: { compact?: boolean }) {
  return (
    <Panel
      className="briefing"
      title={
        <>
          <Sparkles size={16} /> Sentinel intelligence
        </>
      }
      action={<Badge tone="purple">SIMULATED</Badge>}
    >
      <div className="briefing-meta">
        <span className="pulse-dot" /> Briefing · 10:00 UTC
      </div>
      <h3>Memory pressure on worker-03</h3>
      <p>
        Elevated Elasticsearch memory may be contributing to pod restarts in
        EU-West.
      </p>
      <div className="confidence">
        <Badge tone="amber">Moderate confidence</Badge>
        <span>3 evidence links</span>
      </div>
      {!compact && (
        <>
          <div className="divider" />
          <span className="eyebrow">MOST LIKELY CONTRIBUTOR</span>
          <p className="strong">
            Container RSS increased before the memory pressure alert.
          </p>
          <div className="evidence-links">
            {evidence.map((e) => (
              <Link
                key={e.id}
                to={`/explore?metric=${encodeURIComponent(e.metric)}`}
              >
                <span>{e.id}</span>
                {e.title}
                <BookOpen size={13} />
              </Link>
            ))}
          </div>
          <p className="fine-print">
            Correlated signals suggest a hypothesis; causation is unconfirmed.
          </p>
        </>
      )}
      <div className="actions">
        <Link className="btn btn-primary" to="/incidents/INC-2041">
          Investigate incident
        </Link>
        <Link className="btn btn-secondary" to="/copilot">
          Ask Sentinel
        </Link>
      </div>
    </Panel>
  );
}
export function InvestigationResult({ result }: { result: AIInvestigation }) {
  const [saved, setSaved] = useState(false);
  const store = useStore();
  return (
    <div className="investigation-result">
      <div className="row-between">
        <Badge tone="purple">
          <Sparkles size={12} /> Simulated investigation
        </Badge>
        <Button
          variant="ghost"
          onClick={() => {
            store.set({
              investigations: [
                result,
                ...store.investigations.filter((x) => x.id !== result.id),
              ],
            });
            setSaved(true);
          }}
        >
          {saved ? "Saved" : "Save investigation"}
        </Button>
      </div>
      <h3>{result.synopsis}</h3>
      <div className="investigation-section">
        <div className="row-between">
          <h4>Verified evidence</h4>
          <Badge tone="green">VERIFIED</Badge>
        </div>
        <div className="evidence-cards">
          {result.evidence.map((e) => (
            <Link
              to={`/explore?metric=${encodeURIComponent(e.metric)}`}
              className="evidence-card"
              key={e.id}
            >
              <span>{e.id} · metric evidence</span>
              <strong>{e.title}</strong>
              <p>{e.detail}</p>
            </Link>
          ))}
        </div>
      </div>
      <div className="investigation-section">
        <div className="row-between">
          <h4>Observations</h4>
          <Badge tone="purple">SIMULATED</Badge>
        </div>
        <ul>
          {result.observations.map((o) => (
            <li key={o}>{o}</li>
          ))}
        </ul>
        <h4>Potential impact</h4>
        <p>{result.impact}</p>
      </div>
      <div className="investigation-section">
        <div className="row-between">
          <h4>Root cause hypotheses</h4>
          <Badge tone="purple">SIMULATED</Badge>
        </div>
        {result.hypotheses.map((h) => (
          <p key={h}>{h}</p>
        ))}
      </div>
      <div className="notice">
        <ShieldCheck size={18} />
        <p>{result.uncertainty}</p>
      </div>
      <div className="investigation-section">
        <div className="row-between">
          <h4>Recommended next steps</h4>
          <Badge tone="purple">SIMULATED</Badge>
        </div>
        <ol>
          {result.nextSteps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </div>
      <Link className="text-link" to="/incidents/INC-2041">
        Open related incident INC-2041
      </Link>
    </div>
  );
}
export function ContextualAI() {
  const store = useStore();
  const location = useLocation();
  const windowLabel = aiWindow(
    location.pathname,
    store.range,
    workspaceTimeZone(store.settings),
  );
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AIInvestigation>();
  const [busy, setBusy] = useState(false);
  const [mini, setMini] = useState(false);
  async function run() {
    if (!question.trim()) return;
    setBusy(true);
    setResult(
      await intelligenceService.investigate(
        question,
        `${location.pathname} · ${store.environment} · ${windowLabel}`,
      ),
    );
    setBusy(false);
    setQuestion("");
  }
  if (!store.aiOpen) return null;
  return (
    <aside
      className={`ai-drawer ${mini ? "minimized" : ""}`}
      aria-label="Contextual AI intelligence"
    >
      <div className="panel-heading">
        <h2>
          <Sparkles size={17} /> Sentinel AI
        </h2>
        <div>
          <Button
            variant="ghost"
            aria-label="Collapse AI panel"
            onClick={() => setMini(!mini)}
          >
            <Minus size={16} />
          </Button>
          <Button
            variant="ghost"
            aria-label="Close AI panel"
            onClick={() => store.set({ aiOpen: false })}
          >
            <X size={16} />
          </Button>
        </div>
      </div>
      {!mini && (
        <>
          <div className="drawer-scroll">
            <Badge tone="purple">DEMONSTRATION · READ ONLY</Badge>
            <p className="muted">
              {store.environment} · {windowLabel} · {location.pathname}
            </p>
            {result ? (
              <InvestigationResult result={result} />
            ) : (
              <Briefing compact />
            )}
            {busy && (
              <p role="status" className="loading-text">
                Correlating demonstration evidence…
              </p>
            )}
          </div>
          <form
            className="ai-input"
            onSubmit={(e) => {
              e.preventDefault();
              void run();
            }}
          >
            <input
              aria-label="Ask contextual AI"
              placeholder="Ask about this workspace…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <Button
              variant="default"
              disabled={busy || !question.trim()}
              aria-label="Send AI question"
            >
              <Send size={16} />
            </Button>
          </form>
        </>
      )}
    </aside>
  );
}
