import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Moon, Sun } from "lucide-react";
import { Button, Empty, Select, TimeRangeSelect } from "../../components/ui";
import { useStore } from "../../stores/useStore";
import type { Dashboard, DashboardPanel, PanelDisplay } from "../../types";
import { PanelEditorOverlay } from "./PanelEditor";
import { readStudioDraft, writeStudioDraft } from "./studioDraft";

export default function DashboardPanelPage() {
  const { id = "", panelId = "" } = useParams();
  const store = useStore();
  const navigate = useNavigate();
  const drafted = readStudioDraft(id);
  const saved = store.dashboards.find((dashboard) => dashboard.id === id);
  const [draft, setDraft] = useState<Dashboard | undefined>(drafted ?? saved);
  const [queryResult, setQueryResult] = useState("");
  const backRef = useRef<HTMLButtonElement>(null);
  const panel = draft?.panels.find((item) => item.id === panelId);
  useEffect(() => {
    backRef.current?.focus();
  }, [panelId]);
  useEffect(() => {
    if (draft) writeStudioDraft(id, draft);
  }, [draft, id]);
  if (!draft || !panel)
    return (
      <div className="dashboard-workspace">
        <Empty
          title="Panel not found"
          description="Return to the dashboard editor to choose an available panel."
        />
        <Link className="btn btn-secondary" to={`/dashboards/${id}/edit`}>
          Back to editor
        </Link>
      </div>
    );
  function updatePanel(patch: Partial<DashboardPanel>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            panels: current.panels.map((item) =>
              item.id === panelId ? { ...item, ...patch } : item,
            ),
          }
        : current,
    );
  }
  function updateDisplay(patch: PanelDisplay) {
    setDraft((current) =>
      current
        ? {
            ...current,
            panels: current.panels.map((item) =>
              item.id === panelId
                ? { ...item, display: { ...item.display, ...patch } }
                : item,
            ),
          }
        : current,
    );
  }
  function close() {
    if (draft) writeStudioDraft(id, draft);
    navigate(`/dashboards/${id}/edit`);
  }
  return (
    <div className="dashboard-workspace dashboard-edit">
      <div className="dashboard-chrome">
        <div className="dashboard-chrome-bar">
          <Button ref={backRef} onClick={close}>
            Back to editor
          </Button>
          <h1>{panel.title}</h1>
          <div className="dashboard-chrome-actions">
            <Button
              variant="ghost"
              aria-label="Toggle theme"
              title="Toggle light and dark theme"
              onClick={() =>
                store.set({ theme: store.theme === "light" ? "dark" : "light" })
              }
            >
              {store.theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
            </Button>
            <Select
              label="Auto refresh"
              value={store.refresh}
              onChange={(refresh) => store.set({ refresh })}
              options={["Paused", "10s", "30s", "1m"]}
            />
            <TimeRangeSelect
              value={store.range}
              onChange={(range) => store.set({ range })}
            />
          </div>
        </div>
      </div>
      <PanelEditorOverlay
        page
        panel={panel}
        variables={draft.variables}
        sources={store.sources.map((source) => source.name)}
        queryResult={queryResult}
        onQueryResult={setQueryResult}
        onChange={updatePanel}
        onDisplay={updateDisplay}
        onSuggest={() => store.set({ aiOpen: true })}
        onClose={close}
      />
    </div>
  );
}
