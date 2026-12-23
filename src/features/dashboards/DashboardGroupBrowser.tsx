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
import { Badge } from "../../components/ui";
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
      <div className="dashboard-group-grid">
        {workspace.groups.map((group, index) => {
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
              <div className="row-between">
                <span className="group-icon">
                  <Icon size={20} />
                </span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </div>
              <h3>{group.name}</h3>
              <p>{group.description}</p>
              <span className="group-count">
                {count === 1
                  ? grouped[0].title
                  : `${count} ${count === 1 ? "dashboard" : "dashboards"}`}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
