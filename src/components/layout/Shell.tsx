import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  LayoutDashboard,
  Compass,
  Bell,
  CircleAlert,
  Sparkles,
  Settings,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun,
  Moon,
  Star,
  Clock3,
  Command,
  Building2,
  X,
  LogOut,
} from "lucide-react";
import { Badge, Button, Modal, Select, StaleBanner, TimeRangeSelect } from "../ui";
import { useStore } from "../../stores/useStore";
import { ContextualAI } from "../intelligence/Intelligence";
import { useAuth } from "../../features/auth/AuthContext";
import { liveIncidentMode } from "../../services/boundary";
import {
  liveRuntimeBanner,
  liveRuntimeFooter,
} from "../../services/live/runtimeStatus";
const groups = [
  {
    label: "Overview",
    path: "/overview",
    icon: Activity,
    items: [["Command centre", "/overview"]],
  },
  {
    label: "Dashboards",
    path: "/dashboards",
    icon: LayoutDashboard,
    items: [
      ["Predefined dashboards", "/dashboards"],
      ["All dashboards", "/dashboards?view=all"],
      ["User dashboards", "/dashboards?view=user"],
      ["Favourites", "/dashboards?view=favorites"],
      ["Recent", "/dashboards?view=recent"],
      ["Templates", "/dashboards?view=templates"],
      ["Create dashboard", "/dashboards/new/edit"],
    ],
  },
  {
    label: "Explore",
    path: "/explore",
    icon: Compass,
    items: [["Metrics explorer", "/explore"]],
  },
  {
    label: "Alerts",
    path: "/alerts",
    icon: Bell,
    items: [
      ["Active alerts", "/alerts"],
      ["Alert rules", "/alerts?view=rules"],
      ["Silences", "/alerts?view=silences"],
      ["Notification policies", "/alerts?view=policies"],
    ],
  },
  {
    label: "Incidents",
    path: "/incidents",
    icon: CircleAlert,
    items: [
      ["Active incidents", "/incidents"],
      ["Investigation", "/incidents/INC-2041"],
      ["Incident history", "/incidents?view=history"],
    ],
  },
  {
    label: "AI Intelligence",
    path: "/copilot",
    icon: Sparkles,
    items: [
      ["AI Copilot", "/copilot"],
      ["Anomalies", "/copilot?view=anomalies"],
      ["Saved investigations", "/copilot?view=saved"],
    ],
  },
  {
    label: "Administration",
    path: "/administration",
    icon: Settings,
    items: [
      ["Configuration", "/administration"],
      ["First-time setup", "/setup"],
      ["Data sources", "/administration/data-sources"],
      ["Users and teams", "/administration/users-and-teams"],
      ["System health", "/administration/system-health"],
    ],
  },
];
export function Shell() {
  const store = useStore();
  const location = useLocation(),
    navigate = useNavigate();
  const auth = useAuth();
  const live =
    location.pathname === "/explore" &&
    new URLSearchParams(location.search).get("view") === "live";
  const dashboardCanvas =
    /^\/dashboards\/[^/]+(?:\/edit|\/settings|\/panels\/[^/]+\/edit)?$/.test(
      location.pathname,
    );
  const explore = location.pathname.startsWith("/explore");
  const watch =
    location.pathname === "/overview" ||
    location.pathname.startsWith("/alerts") ||
    location.pathname.startsWith("/incidents");
  const showTimeRange = explore;
  const showRefresh = explore || watch;
  const liveIncidentWatch =
    liveIncidentMode() &&
    (location.pathname === "/overview" || location.pathname.startsWith("/incidents"));
  const showAi = (explore || watch) && !liveIncidentWatch;
  const [expanded, setExpanded] = useState<string[]>(["Overview"]);
  const [search, setSearch] = useState(false),
    [term, setTerm] = useState(""),
    [menu, setMenu] = useState("");
  const [refreshed, setRefreshed] = useState("10:00:00");
  const searchRef = useRef<HTMLInputElement>(null);
  const liveIncidents = liveIncidentMode();
  const capabilities = auth.session?.capabilities;
  const capabilitiesLoading = liveIncidents && !auth.ready;
  const navGroups = liveIncidents
    ? groups.map((item) =>
        item.label === "Incidents"
          ? {
              ...item,
              items: item.items.map(([label, path]) =>
                path === "/incidents/INC-2041" ? [label, "/copilot"] : [label, path],
              ),
            }
          : item.label === "Alerts"
            ? { ...item, items: [["Active alerts", "/alerts"]] }
            : item,
      )
    : groups;
  const group =
    navGroups.find((g) => location.pathname.startsWith(g.path)) || navGroups[0];
  useEffect(() => {
    document.documentElement.dataset.theme = store.theme;
  }, [store.theme]);
  useEffect(() => {
    setExpanded((s) => (s.includes(group.label) ? s : [...s, group.label]));
    setMenu("");
  }, [group.label, location.pathname]);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (
        (e.key === "/" &&
          !["INPUT", "TEXTAREA", "SELECT"].includes(
            (e.target as HTMLElement).tagName,
          )) ||
        (e.key === "k" && (e.ctrlKey || e.metaKey))
      ) {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  useEffect(() => {
    if (store.refresh === "Paused") return;
    const timer = setInterval(
      () => setRefreshed(new Date().toISOString().slice(11, 19)),
      store.refresh === "10s" ? 10000 : store.refresh === "1m" ? 60000 : 30000,
    );
    return () => clearInterval(timer);
  }, [store.refresh]);
  const links = [
    ...groups.map((g) => ({
      label: g.label,
      path: g.path,
      group: "Pages",
    })),
    ...store.dashboards.map((d) => ({
      label: d.title,
      path: `/dashboards/${d.id}`,
      group: "Dashboards",
    })),
    ...(liveIncidents
      ? []
      : store.incidents.map((i) => ({
          label: `${i.id} ${i.title}`,
          path: `/incidents/${i.id}`,
          group: "Incidents",
        }))),
  ].filter((x) => x.label.toLowerCase().includes(term.toLowerCase()));
  return (
    <div
      className={`app-shell ${store.collapsed ? "sidebar-collapsed" : ""} ${dashboardCanvas ? "dashboard-focus" : ""}`}
    >
      <a className="skip-link" href="#main">
        Skip to workspace
      </a>
      {!dashboardCanvas && <aside className="sidebar">
        <NavLink
          to="/overview"
          className="brand"
          aria-label="Aurowise Sentinel Observability Cloud"
        >
          <img
            className="brand-lockup"
            src="/brand/aurowise-logo-lockup-dark-theme.svg"
            alt=""
            width={175}
            height={28}
          />
          <span className="brand-product">Sentinel</span>
          <img
            className="brand-mark-img"
            src="/brand/sentinel-mark.svg"
            alt=""
            width={28}
            height={28}
          />
        </NavLink>
        <div className="workspace-label">
          {store.collapsed ? (
            <Building2 size={16} />
          ) : (
            <>
              <span className="workspace-square">A</span>
              <div>
                {store.organization} workspace
                <small>{store.environment} / EU-West</small>
              </div>
              <ChevronDown size={14} />
            </>
          )}
        </div>
        <div className="sidebar-section-label">
          {!store.collapsed && "WORKSPACE"}
        </div>
        <nav aria-label="Main navigation">
          {navGroups.map((g) => (
            <div key={g.label}>
              <div
                className={`nav-row ${group.label === g.label ? "active" : ""}`}
              >
                <NavLink to={g.path} title={g.label}>
                  <g.icon size={18} />
                  {!store.collapsed && (
                    <>
                      <span>{g.label}</span>
                      {g.label === "Alerts" && !liveIncidents && (
                        <span className="nav-count">
                          {
                            store.alerts.filter((a) => a.state === "Firing")
                              .length
                          }
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
                {!store.collapsed && (
                  <button
                    aria-label={`${expanded.includes(g.label) ? "Collapse" : "Expand"} ${g.label} menu`}
                    aria-expanded={expanded.includes(g.label)}
                    onClick={() =>
                      setExpanded((s) =>
                        s.includes(g.label)
                          ? s.filter((x) => x !== g.label)
                          : [...s, g.label],
                      )
                    }
                  >
                    {expanded.includes(g.label) ? (
                      <ChevronDown size={13} />
                    ) : (
                      <ChevronRight size={13} />
                    )}
                  </button>
                )}
              </div>
              {!store.collapsed && expanded.includes(g.label) && (
                <div className="subnav">
                  {g.items.map(([label, path]) => (
                    <NavLink
                      key={path}
                      to={path}
                      className={
                        location.pathname + location.search === path
                          ? "selected"
                          : ""
                      }
                    >
                      <span />
                      {label}
                    </NavLink>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>
        {!store.collapsed && (
          <div className="pinned">
            <div className="sidebar-section-label">
              PINNED DASHBOARDS <Star size={11} />
            </div>
            {store.dashboards
              .filter((d) => store.favorites.includes(d.id))
              .slice(0, 4)
              .map((d) => (
                <NavLink to={`/dashboards/${d.id}`} key={d.id}>
                  <LayoutDashboard size={13} />
                  {d.title}
                </NavLink>
              ))}
            {store.recent.length > 0 && (
              <>
                <div className="sidebar-section-label">RECENTLY VISITED</div>
                {store.recent.slice(0, 2).map((id) => (
                  <NavLink key={id} to={`/dashboards/${id}`}>
                    <Clock3 size={13} />
                    {store.dashboards.find((d) => d.id === id)?.title}
                  </NavLink>
                ))}
              </>
            )}
          </div>
        )}
        <div className="sidebar-bottom">
          {!store.collapsed && (
            <>
              <div className="demo-status">
                <span className="pulse-dot" />{" "}
                {liveIncidents ? "Live incidents and anomalies" : "Demo telemetry available"}
              </div>
              <small>
                {liveIncidents
                  ? "LIVE INCIDENT MODE · UTC"
                  : "LOCAL DEMONSTRATION · UTC"}
              </small>
            </>
          )}
          <button
            className="collapse-sidebar"
            aria-label={
              store.collapsed ? "Expand navigation" : "Collapse navigation"
            }
            onClick={() => store.set({ collapsed: !store.collapsed })}
          >
            {store.collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <>
                <PanelLeftClose size={17} />
                <span>Collapse sidebar</span>
                <kbd>[</kbd>
              </>
            )}
          </button>
        </div>
      </aside>}
      <div className="workspace">
        {!dashboardCanvas && <header className="topbar">
          <div className="breadcrumbs">
            Workspace <ChevronRight size={12} />
            <span>{group.label}</span>
          </div>
          <button className="global-search" onClick={() => setSearch(true)}>
            <Search size={15} />
            <span>Search workspace…</span>
            <kbd>⌘ K</kbd>
          </button>
          <div className="row">
            <span className="environment-dot" />
            {live ? (
              <Badge tone="green">LIVE · KUBERNETES</Badge>
            ) : liveIncidents ? (
              <>
                <Badge tone="green">LIVE INCIDENTS</Badge>
                <Badge>BOUNDED LIVE READS</Badge>
              </>
            ) : (
              <>
                <Select
                  label="Global environment"
                  value={store.environment}
                  onChange={(environment) => store.set({ environment })}
                  options={["Production", "Staging", "Development"]}
                />
                <Badge>DEMO DATA</Badge>
              </>
            )}
            {showAi && (
              <Button
                className={store.aiOpen ? "ai-toggle active" : "ai-toggle"}
                aria-pressed={store.aiOpen}
                disabled={live}
                onClick={() => store.set({ aiOpen: !store.aiOpen })}
              >
                <Sparkles size={15} /> AI Mode{" "}
                <span className="toggle-indicator" />
              </Button>
            )}
            {showRefresh && (
              <Select
                label="Auto refresh"
                value={store.refresh}
                onChange={(refresh) => store.set({ refresh })}
                options={["Paused", "10s", "30s", "1m"]}
              />
            )}
            {showTimeRange && (
              <TimeRangeSelect
                value={store.range}
                onChange={(range) => store.set({ range })}
              />
            )}
          </div>
          <div className="topbar-controls">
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
            <div className="popover-parent">
              <Button
                variant="ghost"
                aria-label="Notifications"
                onClick={() =>
                  setMenu(menu === "notifications" ? "" : "notifications")
                }
              >
                <Bell size={17} />
                <span className="notification-dot" />
              </Button>
              {menu === "notifications" && (
                <div className="popover">
                  <h3>
                    Notifications <Badge tone="purple">Demo</Badge>
                  </h3>
                  {store.alerts.slice(0, 3).map((a) => (
                    <button key={a.id} onClick={() => navigate("/alerts")}>
                      <CircleAlert size={15} />
                      <div>
                        <strong>{a.name}</strong>
                        <small>
                          {a.resource} · {a.firstSeen}
                        </small>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="popover-parent">
              <button
                className="avatar"
                aria-label="User profile"
                onClick={() => setMenu(menu === "profile" ? "" : "profile")}
              >
                {(auth.session?.name || auth.session?.subject || "AM")
                  .split(/\s+/)
                  .map((part) => part[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </button>
              {menu === "profile" && (
                <div className="popover">
                  {auth.session ? (
                    <>
                      <h3>{auth.session.name || auth.session.subject}</h3>
                      <p>{auth.session.role} · Authenticated</p>
                      <button onClick={() => { window.location.href = "/oauth2/sign_out"; }}>
                        <LogOut size={15} /> Sign out
                      </button>
                    </>
                  ) : (
                    <>
                      <h3>Alex Morgan</h3>
                      <p>Platform SRE · Demo administrator</p>
                      <label>
                        Organization
                        <Select
                          label="Organization"
                          value={store.organization}
                          onChange={(organization) => store.set({ organization })}
                          options={["Aurowise", "Acme Demo"]}
                        />
                      </label>
                      <button
                        onClick={() => navigate("/administration/users-and-teams")}
                      >
                        <Settings size={15} /> Manage local profile
                      </button>
                      <button onClick={() => navigate("/login")}>
                        Sign in with SSO
                      </button>
                      <button
                        onClick={() => {
                          store.set({
                            theme: "dark",
                            range: "Last 6 hours",
                            environment: "Production",
                          });
                          setMenu("");
                        }}
                      >
                        Reset session preferences
                      </button>
                      <button onClick={() => navigate("/login")}>
                        <LogOut size={15} /> Sign out
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>}
        <main id="main" tabIndex={-1}>
          {liveIncidents && !dashboardCanvas && (
            <p className="fine-print" role="status">
              {liveRuntimeBanner(capabilities, Boolean(capabilitiesLoading), auth.session?.role)}
            </p>
          )}
          <Outlet />
          {!dashboardCanvas && <footer className="workspace-footer">
            {live ? (
              <span>
                Source: Kubernetes Prometheus · Read-only aggregate metrics
              </span>
            ) : liveIncidents ? (
              <span>
                <span className="pulse-dot" /> {liveRuntimeFooter(capabilities, Boolean(capabilitiesLoading))}
              </span>
            ) : (
              <>
                <span>
                  <span className="pulse-dot" /> All systems reporting ·
                  demonstration environment
                </span>
                <StaleBanner>
                  Snapshot: 01 Dec 2026, 10:00 UTC · Refreshed {refreshed} UTC
                </StaleBanner>
              </>
            )}
          </footer>}
        </main>
      </div>
      {!live && !liveIncidentWatch && <ContextualAI />}
      <Modal
        open={search}
        onClose={() => setSearch(false)}
        title="Search your workspace"
        description="Find dashboards, incidents and platform screens."
      >
        <div className="search-input command-input">
          <Search size={18} />
          <input
            ref={searchRef}
            autoFocus
            placeholder="Search dashboards, incidents, pages…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            aria-label="Global search"
          />
        </div>
        <div className="command-results">
          {["Pages", "Dashboards", "Incidents"].map((section) => {
            const items = links.filter((item) => item.group === section);
            if (!items.length) return null;
            return (
              <div key={section}>
                <div className="command-group">{section}</div>
                {items.map((l) => (
                  <button
                    key={l.path}
                    onClick={() => {
                      navigate(l.path);
                      setSearch(false);
                      setTerm("");
                    }}
                  >
                    <Command size={16} />
                    <span>{l.label}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            );
          })}
          {links.length === 0 && <p>No matching workspace items.</p>}
        </div>
      </Modal>
    </div>
  );
}
