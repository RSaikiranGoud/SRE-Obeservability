import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Empty } from "../../components/ui";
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
  const panel = draft?.panels.find((item) => item.id === panelId);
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
    <div className="dashboard-workspace">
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
