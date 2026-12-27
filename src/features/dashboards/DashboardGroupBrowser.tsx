import { useMemo, useState } from "react";
import {
  Activity,
  Archive,
  ArrowUpRight,
  Blocks,
  BriefcaseBusiness,
  CalendarRange,
  CheckSquare,
  CircleDollarSign,
  ClipboardCheck,
  FolderKanban,
  Laptop,
  Network,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Empty, FilterBar, SearchInput } from "../../components/ui";
import type { Dashboard } from "../../types";
import {
  dashboardGroup,
  dashboardWorkspaces,
  groupPath,
} from "./dashboardGroups";

const icons = [
  CircleDollarSign,
  FolderKanban,
  CalendarRange,
  Network,
  Archive,
  Laptop,
  CheckSquare,
  ClipboardCheck,
  Activity,
];

export function DashboardGroupBrowser({
  workspace,
  dashboards,
}: {
  workspace: (typeof dashboardWorkspaces)[number];
  dashboards: Dashboard[];
}) {
  const [groupSearch, setGroupSearch] = useState("");
  const groups = useMemo(() => {
    const query = groupSearch.trim().toLowerCase();
    return workspace.groups.filter((group) => {
      if (!query) return true;
      const grouped = dashboards.filter(
        (dashboard) => dashboardGroup(dashboard)?.id === group.id,
      );
      return `${group.name} ${group.description} ${grouped
        .map((dashboard) => dashboard.title)
        .join(" ")}`
        .toLowerCase()
        .includes(query);
    });
  }, [dashboards, groupSearch, workspace.groups]);

  return (
    <section
      className="dashboard-group-browser"
      aria-labelledby="workspace-group-heading"
    >
      <nav aria-label="Dashboard workspaces" className="dashboard-workspaces">
        {dashboardWorkspaces.map((item, index) => {
          const Icon = [Laptop, Blocks, BriefcaseBusiness][index];
          return (
            <Link
              key={item.id}
              to={`/dashboards?workspace=${item.id}`}
              aria-current={item.id === workspace.id ? "page" : undefined}
            >
              <Icon size={17} />
              {item.name}
            </Link>
          );
        })}
      </nav>
      <div className="row-between group-section-heading">
        <h2 id="workspace-group-heading">{workspace.name}</h2>
        <Badge>{workspace.groups.length} groups</Badge>
      </div>
      <FilterBar label="Group filters">
        <SearchInput
          placeholder="Search groups…"
          value={groupSearch}
          onChange={setGroupSearch}
        />
      </FilterBar>
      {groups.length === 0 ? (
        <Empty
          title="No groups found"
          description="Try a different group name, description or dashboard title."
        />
      ) : (
        <div className="dashboard-group-grid">
          {groups.map((group) => {
            const index = workspace.groups.findIndex(
              (item) => item.id === group.id,
            );
            const Icon = icons[index % icons.length];
            const grouped = dashboards.filter(
              (dashboard) => dashboardGroup(dashboard)?.id === group.id,
            );
            const count = grouped.length;
            return (
              <Link
                className="dashboard-group-card"
                to={groupPath(group.id)}
                key={group.id}
              >
                <span className="group-icon">
                  <Icon size={16} />
                </span>
                <span className="group-copy">
                  <h3>{group.name}</h3>
                  <p>{group.description}</p>
                </span>
                <span className="group-count">
                  {count === 1
                    ? grouped[0].title
                    : `${count} ${count === 1 ? "dashboard" : "dashboards"}`}
                </span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
