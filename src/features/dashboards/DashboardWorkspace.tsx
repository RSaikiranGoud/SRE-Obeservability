import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import GridLayout, { WidthProvider, type Layout } from "react-grid-layout";
import {
  Copy,
  Download,
  GripVertical,
  Maximize2,
  Pencil,
  Plus,
  Redo2,
  Save,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  X,
  Eye,
} from "lucide-react";
import {
  Badge,
  Button,
  Empty,
  Modal,
  PageHeader,
  Panel,
  Select,
} from "../../components/ui";
import {
  dashboardLink,
  PanelVisual,
  reductions,
  usePanelData,
} from "../../components/dashboards/PanelVisual";
import { useStore } from "../../stores/useStore";
import { VariableSelect } from "../../components/dashboards/VariableSelect";
import {
  defaultQuery,
  makePanel,
  visualizations,
} from "../../services/mock/data";
import { csv, download, uid } from "../../utils/export";
import type {
  Dashboard,
  DashboardPanel,
  PanelDisplay,
  Reduction,
  Visualization,
} from "../../types";
import { dashboardGroup, dashboardGroups, groupPath } from "./dashboardGroups";

const ResponsiveGrid = WidthProvider(GridLayout);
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
          variables: existing.variables.map((variable) => {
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
          variables: [],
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
    [queryResult, setQueryResult] = useState("");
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
    if (active) updatePanel({ display: { ...active.display, ...patch } });
  }
  useEffect(() => {
    if (existing) store.visit(existing.id);
    const range = params.get("range");
    if (
      range &&
      ["Last 1 hour", "Last 6 hours", "Last 24 hours", "Last 7 days"].includes(
        range,
      )
    )
      store.set({ range });
  }, [id]);
  function change(next: Dashboard) {
    setPast((p) => [...p.slice(-29), draft]);
    setFuture([]);
    setDraft(next);
  }
  function updatePanel(patch: Partial<DashboardPanel>) {
    change({
      ...draft,
      panels: draft.panels.map((p) =>
        p.id === selected ? { ...p, ...patch } : p,
      ),
    });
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
      <Empty
        title="Dashboard not found"
        description="Return to the catalogue to choose an available dashboard."
      />
    );
  return (
    <div className="dashboard-workspace">
      {group && (
        <nav className="group-breadcrumb" aria-label="Dashboard group path">
          <Link to={`/dashboards?workspace=${group.workspace.id}`}>
            {group.workspace.name}
          </Link>
          <span aria-hidden="true">/</span>
          <Link to={groupPath(group.id)}>{group.name}</Link>
        </nav>
      )}
      <PageHeader
        eyebrow={editing ? "DASHBOARD STUDIO" : "DASHBOARD WORKSPACE"}
        title={editing ? "Dashboard Studio" : draft.title}
        description={
          editing
            ? "Build a clear operational story. Arrange panels, refine queries and save your view."
            : draft.description
        }
        actions={
          editing ? (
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
                        setNotice("Fullscreen is unavailable in this browser."),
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
          )
        }
      />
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
        {(draft.variables.length
          ? draft.variables
          : [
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
            ]
        ).map((v) => (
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
            rowHeight={65}
            margin={[14, 14]}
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
                          title="Inspect data"
                          aria-label={`Inspect ${p.title}`}
                          onClick={() => setInspect({ panel: p, mode: "data" })}
                        >
                          <Eye size={14} />
                        </Button>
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
                      </>
                    )}
                    {isEdit && (
                      <>
                        <Button
                          variant="ghost"
                          title="Duplicate panel"
                          aria-label={`Duplicate panel ${p.title}`}
                          onClick={() =>
                            change({
                              ...draft,
                              panels: [
                                ...draft.panels,
                                { ...p, id: uid("panel"), y: p.y + p.h },
                              ],
                            })
                          }
                        >
                          <Copy size={14} />
                        </Button>
                        <Button
                          variant="ghost"
                          title="Remove panel"
                          aria-label={`Remove panel ${p.title}`}
                          onClick={() =>
                            change({
                              ...draft,
                              panels: draft.panels.filter((x) => x.id !== p.id),
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                {!p.migration?.row && (
                  <PanelVisual panel={p} variables={draft.variables} />
                )}
                {!p.migration?.row && (
                  <div className="panel-bottom">
                    <button
                      onClick={() => setInspect({ panel: p, mode: "query" })}
                    >
                      Inspect query
                    </button>
                    <button
                      onClick={() => {
                        setSelected(p.id);
                        store.set({ aiOpen: true });
                      }}
                    >
                      Ask AI
                    </button>
                    {dashboardLink(p.link, store.range, draft.variables) && (
                      <Link
                        to={dashboardLink(p.link, store.range, draft.variables)}
                      >
                        Explore
                      </Link>
                    )}
                  </div>
                )}
              </div>
            ))}
          </ResponsiveGrid>
        </div>
        {isEdit && (
          <Panel
            className="panel-config"
            title="Panel configuration"
            action={<Badge tone="purple">LIVE PREVIEW</Badge>}
          >
            {active ? (
              <>
                <label>
                  Panel title
                  <input
                    value={active.title}
                    onChange={(e) => updatePanel({ title: e.target.value })}
                  />
                </label>
                <label>
                  Description
                  <textarea
                    value={active.description}
                    onChange={(e) =>
                      updatePanel({ description: e.target.value })
                    }
                  />
                </label>
                <label>
                  Visualisation
                  <Select
                    label="Visualization type"
                    value={active.visualization}
                    onChange={(visualization) =>
                      updatePanel({
                        visualization: visualization as Visualization,
                      })
                    }
                    options={visualizations}
                  />
                </label>
                <label>
                  Data source
                  <Select
                    label="Panel source"
                    value={active.source}
                    onChange={(source) => updatePanel({ source })}
                    options={["Prometheus / prod", "Thanos"]}
                  />
                </label>
                <div className="divider" />
                {active.fixture ? (
                  <div className="form-stack">
                    <p>This panel uses a bundled demo fixture.</p>
                    <Button
                      onClick={() =>
                        updatePanel({
                          fixture: undefined,
                          query: active.query || defaultQuery,
                        })
                      }
                    >
                      Switch to PromQL
                    </Button>
                  </div>
                ) : active.targets ? (
                  <div className="form-stack">
                    <h3>Grafana query targets</h3>
                    {active.targets.map((target, index) => (
                      <div key={index}>
                        <label>
                          PromQL {target.id}
                          <textarea
                            className="code-input"
                            value={target.expression}
                            onChange={(event) => {
                              const targets = active.targets!.map((item, i) =>
                                i === index
                                  ? { ...item, expression: event.target.value }
                                  : item,
                              );
                              updatePanel({
                                targets,
                                query: targets[0]?.expression ?? "",
                              });
                            }}
                          />
                        </label>
                        <label>
                          Source for {target.id}
                          <Select
                            label={`Source for ${target.id}`}
                            value={target.source}
                            options={[
                              ...new Set([
                                target.source,
                                ...store.sources.map((source) => source.name),
                              ]),
                            ]}
                            onChange={(source) =>
                              updatePanel({
                                targets: active.targets!.map((item, i) =>
                                  i === index ? { ...item, source } : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <label>
                          Alias for {target.id}
                          <input
                            value={target.alias}
                            onChange={(event) =>
                              updatePanel({
                                targets: active.targets!.map((item, i) =>
                                  i === index
                                    ? { ...item, alias: event.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <label>
                          Mode for {target.id}
                          <Select
                            label={`Mode for ${target.id}`}
                            value={target.mode}
                            options={["range", "instant", "both"]}
                            onChange={(mode) =>
                              updatePanel({
                                targets: active.targets!.map((item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        mode: mode as typeof target.mode,
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                        </label>
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={target.hidden}
                            onChange={(event) =>
                              updatePanel({
                                targets: active.targets!.map((item, i) =>
                                  i === index
                                    ? { ...item, hidden: event.target.checked }
                                    : item,
                                ),
                              })
                            }
                          />{" "}
                          Hide {target.id}
                        </label>
                      </div>
                    ))}
                    {!active.targets.length && (
                      <Button
                        onClick={() =>
                          updatePanel({
                            targets: [
                              {
                                id: "A",
                                expression: "",
                                alias: "",
                                source: store.sources[0]?.name ?? "",
                                mode: "range",
                                hidden: false,
                              },
                            ],
                          })
                        }
                      >
                        Add PromQL target
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    <h3>
                      Query A <Badge>PromQL</Badge>
                    </h3>
                    <textarea
                      className="code-input"
                      aria-label="Panel query"
                      rows={4}
                      value={active.query}
                      onChange={(e) => updatePanel({ query: e.target.value })}
                    />
                    <Button
                      onClick={() =>
                        setQueryResult(
                          active.query.trim()
                            ? "Demo query complete · 3 series · 30s resolution"
                            : "Enter a query first.",
                        )
                      }
                    >
                      Run query
                    </Button>
                    {queryResult && <small role="status">{queryResult}</small>}
                  </>
                )}
                <div className="divider" />
                <h3>Display settings</h3>
                <div className="form-two">
                  <label>
                    Units
                    <input
                      aria-label="Units"
                      value={active.unit}
                      onChange={(event) =>
                        updatePanel({ unit: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Decimals
                    <input
                      type="number"
                      min={0}
                      max={5}
                      value={active.decimals}
                      onChange={(e) =>
                        updatePanel({ decimals: Number(e.target.value) })
                      }
                    />
                  </label>
                </div>
                {[
                  "Stat",
                  "Gauge",
                  "Bar gauge",
                  "Bar chart",
                  "Table",
                  "Pie",
                  "Donut",
                ].includes(active.visualization) && (
                  <label>
                    Series reduction
                    <Select
                      label="Series reduction"
                      value={reductions[active.display?.reduction ?? "latest"]}
                      options={Object.values(reductions)}
                      onChange={(label) =>
                        updateDisplay({
                          reduction: (
                            Object.keys(reductions) as Reduction[]
                          ).find((key) => reductions[key] === label),
                        })
                      }
                    />
                  </label>
                )}
                {["Gauge", "Bar gauge", "Bar chart"].includes(
                  active.visualization,
                ) && (
                  <div className="form-two">
                    <label>
                      Minimum
                      <input
                        type="number"
                        value={active.display?.min ?? 0}
                        onChange={(event) =>
                          updateDisplay({ min: Number(event.target.value) })
                        }
                      />
                    </label>
                    <label>
                      Maximum
                      <input
                        type="number"
                        value={active.display?.max ?? 100}
                        onChange={(event) =>
                          updateDisplay({ max: Number(event.target.value) })
                        }
                      />
                    </label>
                    <label>
                      Warning threshold
                      <input
                        type="number"
                        value={active.display?.warning ?? 70}
                        onChange={(event) =>
                          updateDisplay({ warning: Number(event.target.value) })
                        }
                      />
                    </label>
                  </div>
                )}
                {active.visualization === "Stat" && (
                  <label>
                    Baseline (optional)
                    <input
                      type="number"
                      value={active.display?.baseline ?? ""}
                      onChange={(event) =>
                        updateDisplay({
                          baseline:
                            event.target.value === ""
                              ? undefined
                              : Number(event.target.value),
                        })
                      }
                    />
                  </label>
                )}
                {["Bar chart", "Bar gauge"].includes(active.visualization) && (
                  <label>
                    Ranking
                    <Select
                      label="Ranking"
                      value={
                        active.display?.descending === undefined
                          ? "Series order"
                          : active.display.descending
                            ? "Highest first"
                            : "Lowest first"
                      }
                      options={[
                        "Series order",
                        "Highest first",
                        "Lowest first",
                      ]}
                      onChange={(value) =>
                        updateDisplay({
                          descending:
                            value === "Series order"
                              ? undefined
                              : value === "Highest first",
                        })
                      }
                    />
                  </label>
                )}
                {active.visualization === "Bar chart" && (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={active.display?.horizontal ?? false}
                      onChange={(event) =>
                        updateDisplay({ horizontal: event.target.checked })
                      }
                    />{" "}
                    Horizontal bars
                  </label>
                )}
                {["Time series", "Area chart"].includes(
                  active.visualization,
                ) && (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={active.display?.connectGaps ?? false}
                      onChange={(event) =>
                        updateDisplay({ connectGaps: event.target.checked })
                      }
                    />{" "}
                    Connect missing samples
                  </label>
                )}
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={active.legend}
                    onChange={(e) => updatePanel({ legend: e.target.checked })}
                  />{" "}
                  Show legend
                </label>
                <label>
                  Critical threshold
                  <input
                    type="number"
                    value={active.threshold}
                    onChange={(e) =>
                      updatePanel({ threshold: Number(e.target.value) })
                    }
                  />
                </label>
                <label>
                  Transformation
                  <Select
                    label="Data transformation"
                    value={active.transform}
                    onChange={(transform) => updatePanel({ transform })}
                    options={["None", "Reduce to last value", "Rate of change"]}
                  />
                </label>
                <label>
                  Drill-down link
                  <input
                    value={active.link}
                    onChange={(e) => updatePanel({ link: e.target.value })}
                  />
                </label>
                <div className="divider" />
                <h3 className="purple-text">
                  <Sparkles size={15} /> AI assistance
                </h3>
                <p className="muted">
                  Review a simulated query and layout suggestion.
                </p>
                <Button onClick={() => setAiSuggestion(true)}>
                  <Sparkles size={14} /> Suggest query & layout
                </Button>
              </>
            ) : (
              <p>Select a panel to configure it.</p>
            )}
          </Panel>
        )}
      </div>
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
