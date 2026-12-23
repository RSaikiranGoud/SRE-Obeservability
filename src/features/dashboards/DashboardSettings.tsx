import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, House, Moon, Plus, Save, Sun } from "lucide-react";
import { Button, Empty, Select, TimeRangeSelect } from "../../components/ui";
import { useStore } from "../../stores/useStore";
import type { Dashboard, DashboardVariable } from "../../types";
import { readStudioDraft, writeStudioDraft } from "./studioDraft";

const starterVariable = (index: number): DashboardVariable => ({
  name: `Variable ${index + 1}`,
  values: ["All", "production", "staging"],
  selected: ["All"],
  includeAll: true,
});

export default function DashboardSettings() {
  const { id = "" } = useParams();
  const store = useStore();
  const saved = store.dashboards.find((dashboard) => dashboard.id === id);
  const drafted = readStudioDraft(id);
  const source = drafted ?? saved;
  const [section, setSection] = useState<"general" | "variables">("variables");
  const [draft, setDraft] = useState<Dashboard | undefined>(source);
  const [notice, setNotice] = useState("");
  const editing = Boolean(drafted) || id === "new";
  useEffect(() => {
    if (editing && draft) writeStudioDraft(id, draft);
  }, [draft, editing, id]);
  if (!draft)
    return (
      <div className="dashboard-workspace">
        <div className="dashboard-chrome-bar">
          <Link className="btn btn-secondary" to="/dashboards">
            <ArrowLeft size={15} /> Back
          </Link>
        </div>
        <Empty
          title="Dashboard not found"
          description="Return to the catalogue to choose an available dashboard."
        />
      </div>
    );
  const backTo = editing ? `/dashboards/${id}/edit` : `/dashboards/${draft.id}`;
  function updateVariable(index: number, patch: Partial<DashboardVariable>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            variables: current.variables.map((variable, itemIndex) =>
              itemIndex === index ? { ...variable, ...patch } : variable,
            ),
          }
        : current,
    );
  }
  function save() {
    if (!draft) return;
    if (!draft.title.trim()) {
      setNotice("A dashboard title is required.");
      return;
    }
    const next: Dashboard = {
      ...draft,
      modified:
        new Date().toISOString().slice(0, 16).replace("T", ", ") + " UTC",
    };
    if (saved || !editing) store.saveDashboard(next);
    if (editing) writeStudioDraft(id, next);
    setDraft(next);
    setNotice("Dashboard settings saved in this browser.");
  }
  return (
    <div
      className={`dashboard-workspace dashboard-settings ${editing ? "dashboard-edit" : "dashboard-view"}`}
    >
      <div className="dashboard-chrome">
        <div className="dashboard-chrome-bar">
          <Link className="btn btn-secondary" to={backTo}>
            <ArrowLeft size={15} /> {editing ? "Back to editor" : "Back"}
          </Link>
          <Link className="btn btn-secondary" to="/overview">
            <House size={15} /> Home
          </Link>
          <h1>Dashboard settings</h1>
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
            <Button variant="default" onClick={save}>
              <Save size={15} /> Save settings
            </Button>
          </div>
        </div>
      </div>
      {notice && (
        <div className="notice" role="status">
          {notice}
          <Button variant="ghost" onClick={() => setNotice("")}>
            Dismiss
          </Button>
        </div>
      )}
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Dashboard settings">
          <button
            type="button"
            aria-current={section === "general" ? "page" : undefined}
            onClick={() => setSection("general")}
          >
            General
          </button>
          <button
            type="button"
            aria-current={section === "variables" ? "page" : undefined}
            onClick={() => setSection("variables")}
          >
            Variables
          </button>
        </nav>
        <div className="settings-body panel">
          {section === "general" ? (
            <>
              <label>
                Dashboard title
                <input
                  aria-label="Dashboard title"
                  value={draft.title}
                  onChange={(event) =>
                    setDraft({ ...draft, title: event.target.value })
                  }
                />
              </label>
              <label>
                Description
                <textarea
                  aria-label="Dashboard description"
                  value={draft.description}
                  onChange={(event) =>
                    setDraft({ ...draft, description: event.target.value })
                  }
                />
              </label>
              <Select
                label="Dashboard data source"
                value={draft.source}
                onChange={(sourceName) =>
                  setDraft({ ...draft, source: sourceName })
                }
                options={["Prometheus / prod", "Thanos"]}
              />
            </>
          ) : (
            <div className="variable-editor">
              <div className="row-between">
                <strong>Variables</strong>
                <Button
                  onClick={() =>
                    setDraft({
                      ...draft,
                      variables: [
                        ...draft.variables,
                        starterVariable(draft.variables.length),
                      ],
                    })
                  }
                >
                  <Plus size={15} /> Add variable
                </Button>
              </div>
              {draft.variables.length === 0 && (
                <span className="muted">
                  Add a variable to filter this dashboard.
                </span>
              )}
              {draft.variables.map((variable, index) => (
                <div
                  className="variable-editor-row"
                  key={`${index}-${variable.name}`}
                >
                  <input
                    aria-label={`Variable ${index + 1} name`}
                    value={variable.name}
                    onChange={(event) =>
                      updateVariable(index, { name: event.target.value })
                    }
                  />
                  <input
                    aria-label={`Variable ${variable.name} values`}
                    value={variable.values.join(", ")}
                    onChange={(event) => {
                      const values = event.target.value
                        .split(",")
                        .map((value) => value.trim())
                        .filter(Boolean);
                      const selected = variable.selected.filter((value) =>
                        values.includes(value),
                      );
                      updateVariable(index, {
                        values,
                        selected: selected.length
                          ? selected
                          : values.includes("All")
                            ? ["All"]
                            : values.slice(0, 1),
                        includeAll: values.includes("All"),
                      });
                    }}
                  />
                  <Button
                    aria-label={`Remove variable ${variable.name}`}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        variables: draft.variables.filter(
                          (_, itemIndex) => itemIndex !== index,
                        ),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
