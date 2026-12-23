import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import GridLayout, { WidthProvider, type Layout } from "react-grid-layout";
import {
  ArrowLeft,
  Download,
  GripVertical,
  House,
  Maximize2,
  Moon,
  MoreVertical,
  Pencil,
  Plus,
  Redo2,
  Save,
  Share2,
  Sparkles,
  Star,
  Sun,
  Undo2,
  Eye,
} from "lucide-react";
import {
  Badge,
  Button,
  Empty,
  Modal,
  Panel,
  Select,
  TimeRangeSelect,
} from "../../components/ui";
import {
  dashboardLink,
  PanelVisual,
  usePanelData,
} from "../../components/dashboards/PanelVisual";
import { useStore } from "../../stores/useStore";
import { VariableSelect } from "../../components/dashboards/VariableSelect";
import { defaultQuery, makePanel } from "../../services/mock/data";
import { csv, download, uid } from "../../utils/export";
import type {
  Dashboard,
  DashboardPanel,
  DashboardVariable,
  PanelDisplay,
  Visualization,
} from "../../types";
import { dashboardGroup, dashboardGroups, groupPath } from "./dashboardGroups";
import { isKnownRange } from "../time/timeRange";
import {
  PanelDesign,
  PanelEditorOverlay,
  QueryDock,
} from "./PanelEditor";

const ResponsiveGrid = WidthProvider(GridLayout);
const starterVariables: DashboardVariable[] = [
  {
    name: "Cluster",
    values: ["All", "prod-eu-01", "prod-eu-02"],
    selected: ["All"],
    includeAll: true,
  },
  {
    name: "Namespace",
    values: ["All", "production", "search"],
    selected: ["All"],
    includeAll: true,
  },
];
function useDetailsMenu() {
  const root = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = root.current;
    if (!details) return;
    const close = (event: PointerEvent) => {
      if (details.open && !details.contains(event.target as Node))
        details.open = false;
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") details.open = false;
    };
    const onToggle = () => {
      if (!details.open) return;
      document
        .querySelectorAll<HTMLDetailsElement>(
          "details.panel-menu[open], details.variable-select[open]",
        )
        .forEach((node) => {
          if (node !== details) node.open = false;
        });
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", onKey);
    details.addEventListener("toggle", onToggle);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", onKey);
      details.removeEventListener("toggle", onToggle);
    };
  }, []);
  return root;
}
function PanelMenu({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const root = useDetailsMenu();
  return (
    <details className="panel-menu" ref={root}>
      <summary aria-label={`Panel menu ${title}`}>
        <MoreVertical size={14} />
      </summary>
      <div
        className="panel-menu-options"
        onClick={() => {
          if (root.current) root.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}
function LinksMenu({ links }: { links: string[] }) {
  const root = useDetailsMenu();
  return (
    <details className="variable-select dashboard-links" ref={root}>
      <summary aria-label="Dashboard links">
        <span>Links</span>
        <strong>{links.length}</strong>
      </summary>
      <div
        className="variable-options"
        onClick={() => {
          if (root.current) root.current.open = false;
        }}
      >
        {links.map((href) => (
          <Link key={href} to={href}>
            {canvasLinkLabel(href)}
          </Link>
        ))}
      </div>
    </details>
  );
}
function canvasLinkLabel(href: string) {
  const path = href.split(/[?#]/)[0] ?? href;
  if (path.startsWith("/incidents/"))
    return `Incident ${path.slice("/incidents/".length)}`;
  if (path.startsWith("/explore")) return "Metrics explorer";
  if (path.startsWith("/alerts")) return "Alerts";
  if (path.startsWith("/overview")) return "Command centre";
  return path;
}
export default function DashboardWorkspace({
  editing = false,
}: {
  editing?: boolean;
}) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const store = useStore(),
    navigate = useNavigate();
  const existing = store.dashboards.find((d) => d.id === id);
  const [draft, setDraft] = useState<Dashboard>(() =>
    existing
      ? {
          ...existing,
          variables: (existing.variables.length
            ? existing.variables
            : editing
              ? starterVariables
              : []
          ).map((variable) => {
            const fromLink = params
              .getAll(`var-${variable.name}`)
              .filter((value) => variable.values.includes(value));
            return fromLink.length
              ? {
                  ...variable,
                  selected:
                    variable.multi === false ? fromLink.slice(0, 1) : fromLink,
                }
              : variable;
          }),
        }
      : {
          id: uid("dash"),
          title: "Untitled dashboard",
          description: "A new perspective on your production estate.",
          folder: "Platform engineering",
          source: "Prometheus / prod",
          owner: "Platform SRE",
          tags: ["production"],
          status: "Healthy",
          modified: "01 Dec 2026",
          panels: [makePanel("p-1")],
          variables: starterVariables,
          groupId: dashboardGroups.find(
            (group) => group.id === params.get("group"),
          )?.id,
        },
  );
  const [selected, setSelected] = useState(draft.panels[0]?.id),
    [inspect, setInspect] = useState<{ panel: DashboardPanel; mode: string }>(),
    [preview, setPreview] = useState(false),
    [past, setPast] = useState<Dashboard[]>([]),
    [future, setFuture] = useState<Dashboard[]>([]),
    [notice, setNotice] = useState(""),
    [aiSuggestion, setAiSuggestion] = useState(false),
    [queryResult, setQueryResult] = useState(""),
    [editorOpen, setEditorOpen] = useState(false),
    [focusQuery, setFocusQuery] = useState(false);
  const isEdit = editing && !preview;
  const active = draft.panels.find((p) => p.id === selected);
  const group = dashboardGroup(draft);
  const inspected = usePanelData(inspect?.panel, draft.variables);
  const visiblePanels = draft.panels.filter(
    (panel) =>
      !panel.migration?.parent ||
      !draft.panels.find((row) => row.id === panel.migration?.parent)?.migration
        ?.collapsed,
  );
  function updateDisplay(patch: PanelDisplay) {
    setPast((history) => [...history.slice(-29), draft]);
    setFuture([]);
    setDraft((current) => ({
      ...current,
      panels: current.panels.map((panel) =>
        panel.id === selected
          ? { ...panel, display: { ...panel.display, ...patch } }
          : panel,
      ),
    }));
  }
  useEffect(() => {
    if (existing) store.visit(existing.id);
    const range = params.get("range");
    if (
      range &&
      isKnownRange(range)
    )
      store.set({ range });
  }, [id]);
  function change(next: Dashboard) {
    setPast((p) => [...p.slice(-29), draft]);
    setFuture([]);
    setDraft(next);
  }
  function updatePanel(patch: Partial<DashboardPanel>) {
    setPast((history) => [...history.slice(-29), draft]);
    setFuture([]);
    setDraft((current) => ({
      ...current,
      panels: current.panels.map((panel) =>
        panel.id === selected ? { ...panel, ...patch } : panel,
      ),
    }));
  }
  function undo() {
    const prev = past[past.length - 1];
    if (prev) {
      setFuture((f) => [draft, ...f]);
      setPast((p) => p.slice(0, -1));
      setDraft(prev);
    }
  }
  function redo() {
    const next = future[0];
    if (next) {
      setPast((p) => [...p, draft]);
      setFuture((f) => f.slice(1));
      setDraft(next);
    }
  }
  function save() {
    if (!draft.title.trim()) {
      setNotice("A dashboard title is required.");
      return;
    }
    store.saveDashboard({
      ...draft,
      modified:
        new Date().toISOString().slice(0, 16).replace("T", ", ") + " UTC",
    });
    navigate(`/dashboards/${draft.id}`);
    setNotice("Dashboard saved in this browser.");
    setPast([]);
  }
  function layoutChanged(layout: Layout[]) {
    const panels = draft.panels.map((p) => {
      const l = layout.find((x) => x.i === p.id);
      return l ? { ...p, x: l.x, y: l.y, w: l.w, h: l.h } : p;
    });
    if (
      panels.some(
        (p, i) =>
          p.x !== draft.panels[i].x ||
          p.y !== draft.panels[i].y ||
          p.w !== draft.panels[i].w ||
          p.h !== draft.panels[i].h,
      )
    )
      change({ ...draft, panels });
  }
  if (!existing && id !== "new")
    return (
      <div className="dashboard-workspace">
        <div className="dashboard-chrome-bar">
          <Link className="btn btn-secondary" to="/dashboards">
            <ArrowLeft size={15} /> Back
          </Link>
          <Link className="btn btn-secondary" to="/overview">
            <House size={15} /> Home
          </Link>
        </div>
        <Empty
          title="Dashboard not found"
          description="Return to the catalogue to choose an available dashboard."
        />
      </div>
    );
  const backTo = group ? groupPath(group.id) : "/dashboards";
  const dashboardLinks = [
    ...new Set(
      draft.panels
        .map((panel) => dashboardLink(panel.link, store.range, draft.variables))
        .filter((href): href is string => Boolean(href)),
    ),
  ];
  return (
    <div className="dashboard-workspace">
      <div className="dashboard-chrome">
        <div className="dashboard-chrome-bar">
          <Link className="btn btn-secondary" to={backTo}>
            <ArrowLeft size={15} /> Back
          </Link>
          <Link className="btn btn-secondary" to="/overview">
            <House size={15} /> Home
          </Link>
          <h1>{editing ? draft.title || "Dashboard Studio" : draft.title}</h1>
          {editing && <Badge tone="purple">Studio</Badge>}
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
            {editing ? (
              <>
                <Button
                  aria-label="Undo dashboard change"
                  disabled={!past.length}
                  onClick={undo}
                >
                  <Undo2 size={16} />
                </Button>
                <Button
                  aria-label="Redo dashboard change"
                  disabled={!future.length}
                  onClick={redo}
                >
                  <Redo2 size={16} />
                </Button>
                <Button onClick={() => setPreview(!preview)}>
                  <Eye size={15} />
                  {preview ? "Back to editor" : "Preview"}
                </Button>
                <Button
                  onClick={() =>
                    navigate(
                      existing ? `/dashboards/${existing.id}` : "/dashboards",
                    )
                  }
                >
                  Cancel
                </Button>
                <Button variant="default" onClick={save}>
                  <Save size={15} /> Save dashboard
                </Button>
              </>
            ) : (
              <>
                <Button
                  aria-label="Favourite dashboard"
                  onClick={() => store.favorite(draft.id)}
                >
                  <Star
                    size={16}
                    className={
                      store.favorites.includes(draft.id) ? "starred" : ""
                    }
                  />
                </Button>
                <Button
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(location.href)
                      .then(() =>
                        setNotice(
                          "Dashboard link copied. This link opens your local demo workspace.",
                        ),
                      )
                      .catch(() => setNotice(location.href));
                  }}
                >
                  <Share2 size={15} /> Share
                </Button>
                <Button
                  onClick={() =>
                    download(
                      `${draft.title}.json`,
                      JSON.stringify(draft, null, 2),
                    )
                  }
                >
                  <Download size={15} /> Export
                </Button>
                <Button
                  aria-label="Full screen dashboard"
                  onClick={() => {
                    if (document.fullscreenElement)
                      void document.exitFullscreen();
                    else
                      void document.documentElement
                        .requestFullscreen()
                        .catch(() =>
                          setNotice(
                            "Fullscreen is unavailable in this browser.",
                          ),
                        );
                  }}
                >
                  <Maximize2 size={15} />
                </Button>
                <Link
                  className="btn btn-primary"
                  to={`/dashboards/${draft.id}/edit`}
                >
                  <Pencil size={15} /> Edit dashboard
                </Link>
              </>
            )}
            <Button
              className={store.aiOpen ? "ai-toggle active" : "ai-toggle"}
              aria-pressed={store.aiOpen}
              onClick={() => store.set({ aiOpen: !store.aiOpen })}
            >
              <Sparkles size={15} /> AI Mode{" "}
              <span className="toggle-indicator" />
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
      {notice && (
        <div className="notice" role="status">
          {notice}
          <Button variant="ghost" onClick={() => setNotice("")}>
            Dismiss
          </Button>
        </div>
      )}
      <div className="filterbar dashboard-variables">
        {editing && (
          <label className="inline-label">
            Title
            <input
              aria-label="Dashboard title"
              value={draft.title}
              onChange={(e) => change({ ...draft, title: e.target.value })}
            />
          </label>
        )}
        <Select
          label="Dashboard data source"
          value={draft.source}
          onChange={(source) => change({ ...draft, source })}
          options={["Prometheus / prod", "Thanos"]}
        />
        {(draft.variables.length ? draft.variables : starterVariables).map((v) => (
          <VariableSelect
            key={v.name}
            variable={v}
            onChange={(selected) => {
              const variables = draft.variables.some((x) => x.name === v.name)
                ? draft.variables.map((x) =>
                    x.name === v.name ? { ...x, selected } : x,
                  )
                : [...draft.variables, { ...v, selected }];
              change({ ...draft, variables });
              if (!editing && existing) {
                const dashboards = useStore.getState().dashboards;
                store.set({
                  dashboards: dashboards.map((dashboard) =>
                    dashboard.id === draft.id
                      ? { ...dashboard, variables }
                      : dashboard,
                  ),
                });
              }
            }}
          />
        ))}
        {dashboardLinks.length > 0 && <LinksMenu links={dashboardLinks} />}
        {editing && (
          <>
            <Button
              onClick={() => {
                const p = makePanel(
                  uid("panel"),
                  "New panel",
                  draft.panels.length,
                );
                change({ ...draft, panels: [...draft.panels, p] });
                setSelected(p.id);
              }}
            >
              <Plus size={15} /> Add panel
            </Button>
            <Button
              onClick={() =>
                change({
                  ...draft,
                  panels: [
                    ...draft.panels,
                    {
                      ...makePanel(
                        uid("row"),
                        "Section heading",
                        draft.panels.length,
                      ),
                      visualization: "Text",
                      w: 12,
                      h: 2,
                    },
                  ],
                })
              }
            >
              Add row
            </Button>
            <Button
              onClick={() =>
                change({
                  ...draft,
                  variables: [
                    ...draft.variables,
                    {
                      name: `Variable ${draft.variables.length + 1}`,
                      values: ["All", "production", "staging"],
                      selected: ["All"],
                      includeAll: true,
                    },
                  ],
                })
              }
            >
              Add variable
            </Button>
          </>
        )}
      </div>
      {isEdit && (
        <div className="variable-editor">
          <strong>Edit variables</strong>
          {draft.variables.length === 0 && (
            <span className="muted">Add a variable to filter this dashboard.</span>
          )}
          {draft.variables.map((variable, index) => (
            <div className="variable-editor-row" key={`${index}-${variable.name}`}>
              <input
                aria-label={`Variable ${index + 1} name`}
                value={variable.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setPast((history) => [...history.slice(-29), draft]);
                  setFuture([]);
                  setDraft((current) => ({
                    ...current,
                    variables: current.variables.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, name } : item,
                    ),
                  }));
                }}
              />
              <input
                aria-label={`Variable ${variable.name} values`}
                defaultValue={variable.values.join(", ")}
                onChange={(e) => {
                  const values = e.target.value
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean);
                  setPast((history) => [...history.slice(-29), draft]);
                  setFuture([]);
                  setDraft((current) => ({
                    ...current,
                    variables: current.variables.map((item, itemIndex) => {
                      if (itemIndex !== index) return item;
                      const selected = item.selected.filter((value) =>
                        values.includes(value),
                      );
                      return {
                        ...item,
                        values,
                        selected: selected.length
                          ? selected
                          : values.includes("All")
                            ? ["All"]
                            : values.slice(0, 1),
                        includeAll: values.includes("All"),
                      };
                    }),
                  }));
                }}
              />
              <Button
                aria-label={`Remove variable ${variable.name}`}
                onClick={() => {
                  setPast((history) => [...history.slice(-29), draft]);
                  setFuture([]);
                  setDraft((current) => ({
                    ...current,
                    variables: current.variables.filter(
                      (_, itemIndex) => itemIndex !== index,
                    ),
                  }));
                }}
              >
                Remove
              </Button>
            </div>
          ))}
        </div>
      )}
      </div>
      {(draft.id === "dash-1" || draft.id === "dash-5") && (
        <div className="insight-strip">
          <Sparkles size={16} />
          <strong>Sentinel synopsis</strong>
          <span>
            {draft.id === "dash-5"
              ? "Eight blocked sessions on sql-prod-02. Check the LCK_M_X wait and the 09:30 UTC onset."
              : "Memory pressure on worker-03. Three restarts correlate with a 34% increase in Elasticsearch RSS."}
          </span>
          <Badge tone="purple">SIMULATED</Badge>
          <Button variant="ghost" onClick={() => store.set({ aiOpen: true })}>
            Inspect context
          </Button>
        </div>
      )}
      <div className={`studio-layout ${isEdit ? "editing" : ""}`}>
        <div className="studio-main">
        <div className="grid-workspace">
          {draft.panels.length === 0 && (
            <Empty
              title="Your dashboard starts here"
              description="Add a panel to visualise your metrics."
            />
          )}
          <ResponsiveGrid
            className="dashboard-canvas"
            cols={12}
            rowHeight={76}
            margin={[8, 8]}
            containerPadding={[0, 0]}
            isDraggable={isEdit}
            isResizable={isEdit}
            draggableHandle=".panel-drag"
            compactType={
              draft.grafanaUid || draft.panels.some((p) => p.migration)
                ? null
                : "vertical"
            }
            layout={visiblePanels.map((p) => ({
              i: p.id,
              x: p.x,
              y: p.y,
              w: p.w,
              h: p.h,
              minW: Math.min(p.w, 3),
              minH: Math.min(p.h, 3),
            }))}
            onDragStop={layoutChanged}
            onResizeStop={layoutChanged}
          >
            {visiblePanels.map((p) => (
              <div
                key={p.id}
                className={`dashboard-panel panel ${p.migration?.row ? "migration-row" : ""} ${isEdit && selected === p.id ? "panel-selected" : ""}`}
              >
                <div className="panel-heading">
                  <button
                    className="panel-drag"
                    title={p.title}
                    onClick={() => setSelected(p.id)}
                  >
                    {isEdit && <GripVertical size={15} />}
                    <h2>{p.title}</h2>
                  </button>
                  <div className="panel-actions">
                    {p.migration?.row ? (
                      <Button
                        aria-expanded={!p.migration.collapsed}
                        onClick={() => {
                          change({
                            ...draft,
                            panels: draft.panels.map((panel) =>
                              panel.id === p.id
                                ? {
                                    ...panel,
                                    migration: {
                                      ...p.migration,
                                      collapsed: !p.migration?.collapsed,
                                    },
                                  }
                                : panel,
                            ),
                          });
                        }}
                      >
                        {p.migration.collapsed ? "Expand row" : "Collapse row"}
                      </Button>
                    ) : (
                      <>
                        <Button
                          variant="ghost"
                          title="Expand panel"
                          aria-label={`Expand ${p.title}`}
                          onClick={() =>
                            setInspect({ panel: p, mode: "expand" })
                          }
                        >
                          <Maximize2 size={14} />
                        </Button>
                        <PanelMenu title={p.title}>
                          <button
                            type="button"
                            onClick={() =>
                              setInspect({ panel: p, mode: "data" })
                            }
                          >
                            Inspect data
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setInspect({ panel: p, mode: "query" })
                            }
                          >
                            Inspect query
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelected(p.id);
                              store.set({ aiOpen: true });
                            }}
                          >
                            Ask AI
                          </button>
                          {dashboardLink(
                            p.link,
                            store.range,
                            draft.variables,
                          ) && (
                            <Link
                              to={dashboardLink(
                                p.link,
                                store.range,
                                draft.variables,
                              )}
                            >
                              Explore
                            </Link>
                          )}
                          {isEdit ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelected(p.id);
                                  setFocusQuery(true);
                                }}
                              >
                                Query
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelected(p.id);
                                  setEditorOpen(true);
                                }}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  change({
                                    ...draft,
                                    panels: [
                                      ...draft.panels,
                                      {
                                        ...p,
                                        id: uid("panel"),
                                        y: p.y + p.h,
                                      },
                                    ],
                                  })
                                }
                              >
                                Duplicate
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  change({
                                    ...draft,
                                    panels: draft.panels.filter(
                                      (x) => x.id !== p.id,
                                    ),
                                  })
                                }
                              >
                                Remove
                              </button>
                            </>
                          ) : (
                            <Link to={`/dashboards/${draft.id}/edit`}>
                              Edit
                            </Link>
                          )}
                        </PanelMenu>
                      </>
                    )}
                  </div>
                </div>
                {!p.migration?.row && (
                  <PanelVisual panel={p} variables={draft.variables} />
                )}
              </div>
            ))}
          </ResponsiveGrid>
        </div>
        {isEdit && !editorOpen && (
          <QueryDock
            panel={active}
            sources={store.sources.map((source) => source.name)}
            queryResult={queryResult}
            onQueryResult={setQueryResult}
            onChange={updatePanel}
            onEdit={() => setEditorOpen(true)}
            focusQuery={focusQuery}
          />
        )}
        </div>
        {isEdit && !editorOpen && (
          <Panel
            className="panel-config"
            title="Design"
            action={<Badge tone="purple">LIVE PREVIEW</Badge>}
          >
            {active ? (
              <PanelDesign
                panel={active}
                onChange={updatePanel}
                onDisplay={updateDisplay}
                onSuggest={() => setAiSuggestion(true)}
              />
            ) : (
              <p>Select a panel to configure it.</p>
            )}
          </Panel>
        )}
      </div>
      {isEdit && editorOpen && active && (
        <PanelEditorOverlay
          panel={active}
          variables={draft.variables}
          sources={store.sources.map((source) => source.name)}
          queryResult={queryResult}
          onQueryResult={setQueryResult}
          onChange={updatePanel}
          onDisplay={updateDisplay}
          onSuggest={() => setAiSuggestion(true)}
          onClose={() => setEditorOpen(false)}
        />
      )}
      <Modal
        open={!!inspect}
        onClose={() => setInspect(undefined)}
        title={inspect?.panel.title || "Panel"}
        description="Inspect the deterministic telemetry or query behind this panel."
      >
        {inspect && (
          <>
            <div className="filterbar">
              <Button onClick={() => setInspect({ ...inspect, mode: "data" })}>
                Data
              </Button>
              <Button onClick={() => setInspect({ ...inspect, mode: "query" })}>
                Query
              </Button>
              <Button
                onClick={() =>
                  download(
                    "panel-data.csv",
                    csv([
                      ["timestamp", "series", "value"],
                      ...inspected.series.flatMap((s) =>
                        s.values.map((v, i) => [s.times[i], s.name, v]),
                      ),
                    ]),
                    "text/csv",
                  )
                }
              >
                <Download size={14} /> Download CSV
              </Button>
            </div>
            {inspect.mode === "query" ? (
              <div>
                <pre>
                  {inspect.panel.fixture
                    ? `Bundled demo fixture: ${inspect.panel.fixture}`
                    : inspect.panel.targets
                      ? inspect.panel.targets
                          .map(
                            (target) =>
                              `${target.id} · ${target.source} · ${target.mode}${target.hidden ? " · hidden" : ""}\n${target.expression}`,
                          )
                          .join("\n\n")
                      : inspect.panel.query}
                </pre>
                {inspect.panel.targets && (
                  <>
                    <h3>Resolved demo requests</h3>
                    {inspected.issues.map((issue) => (
                      <p key={issue}>{issue}</p>
                    ))}
                    {inspected.requests.map(({ id, query }) => (
                      <pre key={id}>
                        {id} · {query.source} · {query.step}s{"\n"}
                        {query.expression}
                      </pre>
                    ))}
                  </>
                )}
              </div>
            ) : inspect.mode === "expand" ? (
              <PanelVisual
                panel={inspect.panel}
                variables={draft.variables}
                expanded
              />
            ) : (
              <div className="table-wrap inspect-table">
                <table>
                  <thead>
                    <tr>
                      <th>Time (UTC)</th>
                      <th>Instance</th>
                      <th>Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspected.series.flatMap((s) =>
                      s.values.slice(-10).map((v, i) => (
                        <tr key={s.name + i}>
                          <td>
                            {s.times[
                              Math.max(0, s.times.length - 10) + i
                            ]?.slice(11, 19)}
                          </td>
                          <td>{s.name}</td>
                          <td>{v ?? "Missing sample"}</td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Modal>
      <Modal
        open={aiSuggestion}
        onClose={() => setAiSuggestion(false)}
        title="Review AI proposal"
        description="Simulated suggestion. Nothing is applied until you accept."
      >
        <Badge tone="purple">DEMONSTRATION</Badge>
        <p>
          Use a time series to compare node memory saturation against the
          critical threshold.
        </p>
        <pre>{defaultQuery}</pre>
        <p>
          Suggested layout: two columns, equal panel widths. Review before
          applying.
        </p>
        <Button
          variant="default"
          onClick={() => {
            change({
              ...draft,
              panels: draft.panels.map((p, i) => ({
                ...p,
                ...(p.id === selected
                  ? {
                      query: defaultQuery,
                      visualization: "Time series" as Visualization,
                    }
                  : {}),
                x: (i % 2) * 6,
                y: Math.floor(i / 2) * 4,
                w: 6,
                h: 4,
              })),
            });
            setAiSuggestion(false);
          }}
        >
          Apply reviewed proposal
        </Button>
      </Modal>
    </div>
  );
}
