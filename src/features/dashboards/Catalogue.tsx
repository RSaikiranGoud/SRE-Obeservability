import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Copy,
  Download,
  Folder,
  FolderOpen,
  Grid2X2,
  List,
  Plus,
  Search,
  Star,
  Upload,
  LayoutDashboard,
  Pencil,
  ChevronRight,
} from "lucide-react";
import { z } from "zod";
import {
  Badge,
  Button,
  Empty,
  Modal,
  PageHeader,
  Panel,
  SearchInput,
  Select,
} from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { download, uid } from "../../utils/export";
import { dashboards as templates } from "../../services/mock/data";
import type { Dashboard } from "../../types";
import { GrafanaImport } from "./GrafanaImport";
import { DashboardGroupBrowser } from "./DashboardGroupBrowser";
import {
  dashboardGroup,
  dashboardGroups,
  dashboardTechnologyTeam,
  dashboardWorkspaces,
  groupPath,
  technologyTeams,
  type TechnologyTeam,
} from "./dashboardGroups";
export const importSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  description: z.string(),
  folder: z.string(),
  source: z.string(),
  owner: z.string(),
  status: z.string(),
  modified: z.string(),
  tags: z.array(z.string()),
  grafanaUid: z.string().optional(),
  groupId: z.string().max(100).nullish(),
  technologyTeam: z.enum(technologyTeams).nullish(),
  variables: z.array(
    z.object({
      name: z.string(),
      values: z.array(z.string()),
      selected: z.array(z.string()),
      includeAll: z.boolean(),
      multi: z.boolean().optional(),
      allValue: z.string().optional(),
      kind: z.string().optional(),
      definition: z.string().optional(),
      source: z.string().optional(),
      dependencies: z.array(z.string()).optional(),
      optionLabels: z.record(z.string(), z.string()).optional(),
      sourceMappings: z.record(z.string(), z.string()).optional(),
    }),
  ),
  panels: z
    .array(
      z.object({
        id: z.string(),
        title: z.string(),
        description: z.string(),
        query: z.string(),
        visualization: z.enum([
          "Time series",
          "Area chart",
          "Bar chart",
          "Stacked bar",
          "Pie",
          "Donut",
          "Stat",
          "Gauge",
          "Bar gauge",
          "Table",
          "Heatmap",
          "Histogram",
          "Scatter plot",
          "State timeline",
          "Status history",
          "Treemap",
          "Topology",
          "Text",
        ]),
        x: z.number().min(0).max(11),
        y: z.number().min(0),
        w: z.number().min(1).max(12),
        h: z.number().min(1).max(200),
        unit: z.string(),
        decimals: z.number().min(0).max(5),
        threshold: z.number(),
        legend: z.boolean(),
        source: z.string(),
        transform: z.string(),
        link: z.string(),
        fixture: z.string().optional(),
        targets: z
          .array(
            z.object({
              id: z.string(),
              expression: z.string(),
              alias: z.string(),
              source: z.string(),
              hidden: z.boolean(),
              mode: z.enum(["range", "instant", "both"]),
              minStep: z.string().optional(),
            }),
          )
          .optional(),
        display: z
          .object({
            min: z.number().optional(),
            max: z.number().optional(),
            warning: z.number().optional(),
            reduction: z.enum(["latest", "average", "maximum"]).optional(),
            horizontal: z.boolean().optional(),
            descending: z.boolean().optional(),
            connectGaps: z.boolean().optional(),
            baseline: z.number().optional(),
            displayName: z.string().optional(),
            mappings: z.record(z.string(), z.string()).optional(),
            eventTime: z.string().optional(),
            peakOnly: z.boolean().optional(),
          })
          .optional(),
        migration: z
          .object({
            unsupported: z.string().optional(),
            row: z.boolean().optional(),
            parent: z.string().optional(),
            collapsed: z.boolean().optional(),
            transforms: z.array(z.string()).optional(),
            maxDataPoints: z.number().optional(),
            minInterval: z.string().optional(),
          })
          .optional(),
      }),
    )
    .max(500),
});
export default function Catalogue() {
  const store = useStore(),
    navigate = useNavigate();
  const [params] = useSearchParams();
  const view = params.get("view") || "groups";
  const group = dashboardGroups.find((item) => item.id === params.get("group"));
  const teamArea =
    group?.workspace.id === "technology"
      ? technologyTeams.find((team) => team === params.get("team"))
      : undefined;
  const workspace =
    group?.workspace ??
    dashboardWorkspaces.find((item) => item.id === params.get("workspace")) ??
    dashboardWorkspaces[0];
  const [search, setSearch] = useState(""),
    [folder, setFolder] = useState("All dashboards"),
    [team, setTeam] = useState("All teams"),
    [source, setSource] = useState("All data sources"),
    [grid, setGrid] = useState(false),
    [edit, setEdit] = useState<Dashboard>(),
    [message, setMessage] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [grafana, setGrafana] = useState(false);
  const folders = [
    "All dashboards",
    "Platform engineering",
    "Database operations",
    "Application services",
    "Infrastructure",
  ];
  const collection = view === "templates" ? templates : store.dashboards;
  const browseGroups =
    view === "groups" &&
    !group &&
    !search.trim() &&
    folder === "All dashboards" &&
    team === "All teams" &&
    source === "All data sources";
  const ownerOptions = [
    ...new Set(collection.map((dashboard) => dashboard.owner)),
  ].sort();
  const sourceOptions = [
    ...new Set(collection.map((dashboard) => dashboard.source).filter(Boolean)),
  ].sort();
  const list = collection.filter(
    (d) =>
      (view !== "favorites" || store.favorites.includes(d.id)) &&
      (view !== "recent" || store.recent.includes(d.id)) &&
      (view !== "ungrouped" || !dashboardGroup(d)) &&
      (!group || dashboardGroup(d)?.id === group.id) &&
      (!teamArea || dashboardTechnologyTeam(d) === teamArea) &&
      (folder === "All dashboards" || d.folder === folder) &&
      (team === "All teams" || d.owner === team) &&
      (source === "All data sources" || d.source === source) &&
      `${d.title} ${d.description} ${d.tags.join(" ")}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  async function importFile(file: File) {
    try {
      if (file.size > 5_000_000) throw new Error("Import is too large");
      const parsed = importSchema.parse(JSON.parse(await file.text()));
      const d = {
        ...parsed,
        id: uid("dash"),
        groupId:
          group?.id ??
          (parsed.groupId === undefined
            ? dashboardGroup(parsed)?.id
            : parsed.groupId),
        technologyTeam:
          parsed.technologyTeam === undefined
            ? dashboardTechnologyTeam(parsed)
            : parsed.technologyTeam,
      };
      store.saveDashboard(d);
      setMessage(`Imported ${d.title}.`);
    } catch {
      setMessage(
        "Import failed: use a valid exported Sentinel dashboard JSON file.",
      );
    }
    if (input.current) input.current.value = "";
  }
  function duplicate(d: Dashboard) {
    const copy = {
      ...d,
      id: uid("dash"),
      title: `${d.title} — copy`,
      groupId: dashboardGroup(d)?.id ?? null,
      technologyTeam: dashboardTechnologyTeam(d) ?? null,
    };
    store.saveDashboard(copy);
    navigate(`/dashboards/${copy.id}/edit`);
  }
  return (
    <>
      <PageHeader
        eyebrow="BUILD YOUR OPERATIONAL PERSPECTIVE"
        title="Dashboard catalogue"
        description="Your team's shared views into the health and performance of your estate."
        actions={
          <>
            <details className="variable-select">
              <summary>
                <Upload size={15} /> Import dashboard
              </summary>
              <div className="variable-options">
                <Button onClick={() => input.current?.click()}>
                  Sentinel JSON
                </Button>
                <Button onClick={() => setGrafana(true)}>Grafana JSON</Button>
              </div>
            </details>
            <Link
              className="btn btn-primary"
              to={
                group
                  ? `/dashboards/new/edit?group=${group.id}`
                  : "/dashboards/new/edit"
              }
            >
              <Plus size={16} /> New dashboard
            </Link>
          </>
        }
      />
      {grafana && (
        <GrafanaImport groupId={group?.id} onClose={() => setGrafana(false)} />
      )}
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importFile(f);
        }}
      />
      {message && (
        <div className="notice" role="status">
          {message}
          <Button variant="ghost" onClick={() => setMessage("")}>
            Dismiss
          </Button>
        </div>
      )}
      <div className="catalogue-layout">
        <Panel className="folder-panel" title="Browse dashboards">
          <Link
            className={
              browseGroups || group ? "folder-button active" : "folder-button"
            }
            to={`/dashboards?workspace=${workspace.id}`}
            onClick={() => {
              setFolder("All dashboards");
              setSearch("");
              setTeam("All teams");
              setSource("All data sources");
            }}
          >
            <Grid2X2 size={16} /> Browse groups
          </Link>
          <Link
            className={
              view === "all" && folder === "All dashboards"
                ? "folder-button active"
                : "folder-button"
            }
            to="/dashboards?view=all"
            onClick={() => setFolder("All dashboards")}
          >
            <LayoutDashboard size={16} /> All dashboards{" "}
            <span>{store.dashboards.length}</span>
          </Link>
          <Link
            className={
              view === "ungrouped" ? "folder-button active" : "folder-button"
            }
            to="/dashboards?view=ungrouped"
            onClick={() => setFolder("All dashboards")}
          >
            <Folder size={16} /> Ungrouped{" "}
            <span>
              {
                store.dashboards.filter(
                  (dashboard) => !dashboardGroup(dashboard),
                ).length
              }
            </span>
          </Link>
          <Link
            className={
              view === "favorites" ? "folder-button active" : "folder-button"
            }
            to="/dashboards?view=favorites"
          >
            <Star size={16} /> Favourites <span>{store.favorites.length}</span>
          </Link>
          <Link className="folder-button" to="/dashboards?view=recent">
            <ClockIcon /> Recently opened
          </Link>
          <div className="divider" />
          <div className="eyebrow">TEAM FOLDERS</div>
          {folders.slice(1).map((f) => (
            <NavLinkButton
              active={folder === f}
              key={f}
              onClick={() => {
                setFolder(f);
                navigate("/dashboards?view=all");
              }}
            >
              {folder === f ? <FolderOpen size={16} /> : <Folder size={16} />}{" "}
              {f}
            </NavLinkButton>
          ))}
          <div className="divider" />
          <Link className="folder-button" to="/dashboards?view=templates">
            <Grid2X2 size={16} /> Dashboard templates
          </Link>
          <div className="folder-tip">
            <SparkIcon />
            <strong>A view for every team</strong>
            <p>
              Start with a curated template, then make it yours in Dashboard
              Studio.
            </p>
            <Link to="/dashboards?view=templates">
              Explore templates <ChevronRight size={13} />
            </Link>
          </div>
        </Panel>
        <div className="catalogue-main">
          {group && (
            <nav className="group-breadcrumb" aria-label="Dashboard group path">
              <Link to="/dashboards">Workspaces</Link>
              <ChevronRight size={14} />
              <Link to={`/dashboards?workspace=${workspace.id}`}>
                {workspace.name}
              </Link>
              <ChevronRight size={14} />
              <span aria-current="page">{group.name}</span>
            </nav>
          )}
          <div className="filterbar">
            <SearchInput
              placeholder="Search dashboards, tags…"
              value={search}
              onChange={setSearch}
            />
            <Select
              label="Filter by team"
              value={team}
              onChange={setTeam}
              options={["All teams", ...ownerOptions]}
            />
            <Select
              label="Filter by source"
              value={source}
              onChange={setSource}
              options={["All data sources", ...sourceOptions]}
            />
            {group?.workspace.id === "technology" && (
              <Select
                label="Technology team"
                value={teamArea ?? "All technology teams"}
                options={["All technology teams", ...technologyTeams]}
                onChange={(value) => {
                  navigate(
                    groupPath(group.id) +
                      (value === "All technology teams"
                        ? ""
                        : `&team=${encodeURIComponent(value)}`),
                  );
                }}
              />
            )}
            {!browseGroups && (
              <div className="segmented">
                <Button
                  aria-label="Table view"
                  className={!grid ? "selected" : ""}
                  onClick={() => setGrid(false)}
                >
                  <List size={16} />
                </Button>
                <Button
                  aria-label="Grid view"
                  className={grid ? "selected" : ""}
                  onClick={() => setGrid(true)}
                >
                  <Grid2X2 size={16} />
                </Button>
              </div>
            )}
          </div>
          {browseGroups ? (
            <DashboardGroupBrowser
              workspace={workspace}
              dashboards={store.dashboards}
            />
          ) : (
            <Panel
              title={
                view === "favorites"
                  ? "Favourite dashboards"
                  : view === "recent"
                    ? "Recently opened"
                    : view === "templates"
                      ? "Dashboard templates"
                      : view === "ungrouped"
                        ? "Ungrouped dashboards"
                        : (group?.name ?? folder)
              }
              action={<Badge tone="purple">{list.length} dashboards</Badge>}
            >
              {list.length === 0 ? (
                <Empty
                  title={
                    group
                      ? "No dashboards in this group yet"
                      : "No dashboards found"
                  }
                  description={
                    group
                      ? "Create or import a dashboard here, or move one using Dashboard details."
                      : undefined
                  }
                />
              ) : grid ? (
                <div className="dashboard-grid">
                  {list.map((d) => (
                    <div className="dashboard-card" key={d.id}>
                      <div className="row-between">
                        <LayoutDashboard size={22} />
                        <Button
                          variant="ghost"
                          aria-label={`Favourite ${d.title}`}
                          onClick={() => store.favorite(d.id)}
                        >
                          <Star
                            size={17}
                            className={
                              store.favorites.includes(d.id) ? "starred" : ""
                            }
                          />
                        </Button>
                      </div>
                      <Link to={`/dashboards/${d.id}`}>
                        <h3>{d.title}</h3>
                      </Link>
                      <p>{d.description}</p>
                      <div className="row-between">
                        <Badge
                          tone={d.status === "Healthy" ? "green" : "amber"}
                        >
                          {d.status}
                        </Badge>
                        <small>{d.folder}</small>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th />
                        <th>Dashboard</th>
                        <th>Data source</th>
                        <th>Health</th>
                        <th>Modified</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((d) => (
                        <tr key={d.id}>
                          <td>
                            <Button
                              variant="ghost"
                              aria-label={`Favourite ${d.title}`}
                              onClick={() => store.favorite(d.id)}
                            >
                              <Star
                                size={16}
                                className={
                                  store.favorites.includes(d.id)
                                    ? "starred"
                                    : ""
                                }
                              />
                            </Button>
                          </td>
                          <td>
                            <Link
                              className="table-title"
                              to={`/dashboards/${d.id}`}
                            >
                              {d.title}
                            </Link>
                            <small>
                              {dashboardGroup(d)?.name ?? "Ungrouped"} ·{" "}
                              {dashboardTechnologyTeam(d) ?? d.folder} ·{" "}
                              {d.panels.length} panels
                            </small>
                            <div className="tag-list">
                              {Array.from(new Set(d.tags)).map((t) => (
                                <span key={t}>{t}</span>
                              ))}
                            </div>
                          </td>
                          <td>
                            <span className="source-icon">P</span>
                            {d.source}
                          </td>
                          <td>
                            <Badge
                              tone={d.status === "Healthy" ? "green" : "amber"}
                            >
                              {d.status}
                            </Badge>
                          </td>
                          <td>
                            <small>{d.modified}</small>
                            <small>{d.owner}</small>
                          </td>
                          <td>
                            <div className="row">
                              <Button
                                variant="ghost"
                                title="Rename or move dashboard"
                                aria-label={`Rename ${d.title}`}
                                onClick={() => setEdit({ ...d })}
                              >
                                <Pencil size={14} />
                              </Button>
                              <Button
                                variant="ghost"
                                title="Duplicate dashboard"
                                aria-label={`Duplicate ${d.title}`}
                                onClick={() => duplicate(d)}
                              >
                                <Copy size={14} />
                              </Button>
                              <Button
                                variant="ghost"
                                title="Export dashboard"
                                aria-label={`Export ${d.title}`}
                                onClick={() =>
                                  download(
                                    `${d.title}.json`,
                                    JSON.stringify(d, null, 2),
                                  )
                                }
                              >
                                <Download size={14} />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="panel-footnote">
                {list.length} dashboards · All changes are saved in this
                browser.
              </div>
            </Panel>
          )}
        </div>
      </div>
      <Modal
        open={!!edit}
        onClose={() => setEdit(undefined)}
        title="Dashboard details"
      >
        {edit && (
          <form
            className="form-stack"
            onSubmit={(e) => {
              e.preventDefault();
              store.saveDashboard(edit);
              setEdit(undefined);
            }}
          >
            <label>
              Dashboard name
              <input
                required
                value={edit.title}
                onChange={(e) => setEdit({ ...edit, title: e.target.value })}
              />
            </label>
            <label>
              Description
              <textarea
                value={edit.description}
                onChange={(e) =>
                  setEdit({ ...edit, description: e.target.value })
                }
              />
            </label>
            <label>
              Folder
              <Select
                label="Dashboard folder"
                value={edit.folder}
                onChange={(folder) => setEdit({ ...edit, folder })}
                options={folders.slice(1)}
              />
            </label>
            <label>
              Workspace group
              <select
                value={dashboardGroup(edit)?.id ?? ""}
                onChange={(event) =>
                  setEdit({ ...edit, groupId: event.target.value || null })
                }
              >
                <option value="">Ungrouped</option>
                {dashboardWorkspaces.map((workspace) => (
                  <optgroup key={workspace.id} label={workspace.name}>
                    {workspace.groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {dashboardGroup(edit)?.workspace.id === "technology" && (
              <label>
                Technology team
                <select
                  value={dashboardTechnologyTeam(edit) ?? ""}
                  onChange={(event) =>
                    setEdit({
                      ...edit,
                      technologyTeam: (event.target.value ||
                        null) as TechnologyTeam | null,
                    })
                  }
                >
                  <option value="">Unassigned</option>
                  {technologyTeams.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            )}
            {dashboardGroup(edit) && (
              <Link
                className="text-link"
                to={groupPath(dashboardGroup(edit)!.id)}
                onClick={() => setEdit(undefined)}
              >
                Open current group
              </Link>
            )}
            <Button variant="default">Save changes</Button>
          </form>
        )}
      </Modal>
    </>
  );
}
function NavLinkButton({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`folder-button ${active ? "active" : ""}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
function ClockIcon() {
  return <Search size={16} />;
}
function SparkIcon() {
  return <LayoutDashboard size={22} />;
}
