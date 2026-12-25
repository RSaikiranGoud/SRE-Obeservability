import { useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Copy,
  Download,
  Grid2X2,
  List,
  Plus,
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
  DataTable,
  Empty,
  FilterBar,
  Modal,
  PageHeader,
  Panel,
  SearchInput,
  Select,
} from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { download, uid } from "../../utils/export";
import {
  dashboards as templates,
  isUserDashboard,
} from "../../services/mock/data";
import type { Dashboard } from "../../types";
import { GrafanaImport } from "./GrafanaImport";
import { liveIncidentMode } from "../../services/boundary";
import { loadLiveTelemetryCatalogue } from "../../services/telemetry/live";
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
            xAxisLabel: z.string().optional(),
            yAxisLabel: z.string().optional(),
            yMin: z.number().optional(),
            yMax: z.number().optional(),
            showGrid: z.boolean().optional(),
            xAxisRotate: z.number().optional(),
            palette: z
              .enum(["Sentinel", "Ocean", "Ember", "Spectrum", "Mono"])
              .optional(),
            lineWidth: z.number().optional(),
            fillOpacity: z.number().optional(),
            showPoints: z.boolean().optional(),
            legendPlacement: z.enum(["bottom", "right", "hidden"]).optional(),
            showThresholds: z.boolean().optional(),
            unitOnAxis: z.boolean().optional(),
            overrides: z
              .array(
                z.object({
                  matcher: z.string(),
                  color: z.string().optional(),
                  displayName: z.string().optional(),
                  unit: z.string().optional(),
                }),
              )
              .optional(),
            transforms: z
              .array(
                z.object({
                  id: z.enum([
                    "reduce",
                    "rate",
                    "labelsToFields",
                    "fieldsToLabels",
                    "hide",
                    "groupBy",
                    "merge",
                    "sortBy",
                    "limit",
                    "rename",
                  ]),
                  field: z.string().optional(),
                  matcher: z.string().optional(),
                  displayName: z.string().optional(),
                  reduction: z.enum(["latest", "average", "maximum"]).optional(),
                  descending: z.boolean().optional(),
                  count: z.number().optional(),
                }),
              )
              .optional(),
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
  const liveCatalogue = useQuery({
    queryKey: ["live-telemetry-catalogue"],
    queryFn: loadLiveTelemetryCatalogue,
    enabled: liveIncidentMode(),
    retry: false,
  });
  const liveTelemetry = Boolean(liveCatalogue.data?.enabled);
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
    [team, setTeam] = useState("All teams"),
    [source, setSource] = useState("All data sources"),
    [grid, setGrid] = useState(false),
    [sort, setSort] = useState("Title"),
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
      ((view !== "user" && view !== "ungrouped") || isUserDashboard(d)) &&
      (!group || dashboardGroup(d)?.id === group.id) &&
      (!teamArea || dashboardTechnologyTeam(d) === teamArea) &&
      (team === "All teams" || d.owner === team) &&
      (source === "All data sources" || d.source === source) &&
      `${d.title} ${d.description} ${d.tags.join(" ")}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const sorted = [...list].sort((a, b) => {
    if (sort === "Health") {
      const rank = (status: string) => (status === "Healthy" ? 1 : 0);
      return rank(a.status) - rank(b.status) || a.title.localeCompare(b.title);
    }
    if (sort === "Modified") return b.modified.localeCompare(a.modified);
    if (sort === "Data source")
      return a.source.localeCompare(b.source) || a.title.localeCompare(b.title);
    return a.title.localeCompare(b.title);
  });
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
    <div className="catalogue-surface">
      <PageHeader
        title="Dashboard catalogue"
        description="Find dashboards by workspace, group, team, data source or tag."
        actions={
          <>
            {liveIncidentMode() && (
              <Badge tone={liveTelemetry ? "green" : "amber"}>
                {liveTelemetry ? "LIVE TELEMETRY" : "UNAVAILABLE"}
              </Badge>
            )}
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
          <FilterBar label="Dashboard filters">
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
            {!browseGroups && (
              <Select
                label="Sort dashboards"
                value={sort}
                onChange={setSort}
                options={["Title", "Health", "Modified", "Data source"]}
              />
            )}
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
          </FilterBar>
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
                      : view === "user" || view === "ungrouped"
                        ? "User dashboards"
                        : (group?.name ?? "All dashboards")
              }
              action={<Badge tone="purple">{list.length} dashboards</Badge>}
            >
              {sorted.length === 0 ? (
                <Empty
                  title={
                    group
                      ? "No dashboards in this group yet"
                      : "No dashboards found"
                  }
                  description={
                    group
                      ? "Create or import a dashboard here, or move one using Dashboard details."
                      : view === "user" || view === "ungrouped"
                        ? "Create or import a dashboard to keep it with your user dashboards."
                        : undefined
                  }
                />
              ) : grid ? (
                <div className="dashboard-grid">
                  {sorted.map((d) => (
                    <div className="dashboard-card" key={d.id}>
                      <div className="row-between">
                        <LayoutDashboard size={16} />
                        <Button
                          variant="ghost"
                          aria-label={`Favourite ${d.title}`}
                          onClick={() => store.favorite(d.id)}
                        >
                          <Star
                            size={16}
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
                      <div className="row dashboard-card-actions">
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
                    </div>
                  ))}
                </div>
              ) : (
                <DataTable>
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
                      {sorted.map((d) => (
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
                              {isUserDashboard(d) ? "User" : "Predefined"} ·{" "}
                              {dashboardGroup(d)?.name ?? "No group"} ·{" "}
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
                </DataTable>
              )}
              <div className="panel-footnote">
                {sorted.length} dashboards · All changes are saved in this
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
                <option value="">No group</option>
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
    </div>
  );
}
