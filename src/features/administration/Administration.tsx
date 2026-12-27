import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Activity,
  Bell,
  Bot,
  Check,
  Database,
  Fingerprint,
  KeyRound,
  Link2,
  LockKeyhole,
  Plus,
  ScrollText,
  Settings2,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  DataTable,
  Empty,
  Modal,
  PageHeader,
  Panel,
  Select,
} from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { uid } from "../../utils/export";
import { liveIncidentMode, liveServices } from "../../services/boundary";
import {
  DATA_SOURCE_CATALOGUE,
  DASHBOARD_TEMPLATES,
  canRecordLocalDataSource,
  dataSourceStateLabel,
  validateDataSourceEndpoint,
} from "../../services/administration/datasources";
import { JiraIntegrations } from "./JiraIntegrations";

const tiles = [
  {
    name: "Data sources",
    slug: "data-sources",
    icon: Database,
    description: "Connect and manage your telemetry sources.",
    detail: "2 demo sources configured",
  },
  {
    name: "Users and teams",
    slug: "users-and-teams",
    icon: Users,
    description: "Manage your people and team memberships.",
    detail: "3 users · 2 teams",
  },
  {
    name: "Roles and permissions",
    slug: "roles-and-permissions",
    icon: ShieldCheck,
    description: "Control access to dashboards and capabilities.",
    detail: "4 built-in roles",
  },
  {
    name: "Authentication",
    slug: "authentication",
    icon: Fingerprint,
    description: "Configure sign-in and session policies.",
    detail: "Local demonstration mode",
  },
  {
    name: "Notification channels",
    slug: "notification-channels",
    icon: Bell,
    description: "Define where operational signals are routed.",
    detail: "Email, Teams, Slack and webhook",
  },
  {
    name: "AI configuration",
    slug: "ai-configuration",
    icon: Bot,
    description: "Set intelligence providers and analysis policies.",
    detail: "Read-only simulated intelligence",
  },
  {
    name: "Integrations",
    slug: "integrations",
    icon: Link2,
    description: "Configure Jira Cloud and other outbound integrations.",
    detail: "Jira Cloud",
  },
  {
    name: "Service accounts",
    slug: "service-accounts",
    icon: KeyRound,
    description: "Manage machine identities and access scope.",
    detail: "No production credentials",
  },
  {
    name: "Audit logs",
    slug: "audit-logs",
    icon: ScrollText,
    description: "Review local configuration and activity history.",
    detail: "Browser-local event history",
  },
  {
    name: "Platform settings",
    slug: "platform-settings",
    icon: Settings2,
    description: "Tailor your Sentinel workspace preferences.",
    detail: "Timezone, retention and defaults",
  },
  {
    name: "System health",
    slug: "system-health",
    icon: Activity,
    description: "Inspect platform and telemetry availability.",
    detail: "Demo services available",
  },
];

function sourceTone(status: string) {
  if (status === "Not tested") return "amber";
  if (/fail|error|unavailable/i.test(status)) return "red";
  return "green";
}

export default function Administration() {
  const { section } = useParams();
  const store = useStore();
  const tile = tiles.find((t) => t.slug === section);
  const [notice, setNotice] = useState(""),
    [dialog, setDialog] = useState(false),
    [name, setName] = useState(""),
    [endpoint, setEndpoint] = useState("https://prometheus.example.internal"),
    [role, setRole] = useState("Viewer"),
    [type, setType] = useState("Prometheus"),
    [credentialRef, setCredentialRef] = useState("sentinel-secrets"),
    [dashboardTemplate, setDashboardTemplate] = useState("dash-1"),
    [liveSources, setLiveSources] = useState<
      {
        id: string;
        health: string;
        configured: boolean;
        last_successful_collection: string | number | null;
        capabilities?: string[];
        dashboard_templates?: string[];
        credential_reference?: string;
      }[]
    >([]),
    [pendingRemove, setPendingRemove] = useState<{
      kind: "source" | "account";
      id: string;
      name: string;
    }>(),
    [values, setValues] = useState<Record<string, string | boolean>>({
      ...store.settings,
    });
  const serviceAccounts = Object.entries(store.settings).filter(([k]) =>
    k.startsWith("service-accounts:"),
  );
  useEffect(() => {
    if (!liveIncidentMode() || section !== "data-sources") return;
    liveServices()
      .datasources()
      .then((payload) => {
        const items = (payload as { items?: typeof liveSources }).items ?? [];
        setLiveSources(items);
      })
      .catch(() => {
        setNotice("Live data-source catalogue is unavailable. No simulated catalogue was loaded.");
      });
  }, [section]);
  function save() {
    store.set({ settings: { ...store.settings, ...values } });
    store.log(`Saved ${tile?.name || "administration"} preferences`);
    setNotice("Preferences saved in this browser.");
  }
  function add() {
    if (!name.trim()) return;
    if (section === "data-sources") {
      const invalid = validateDataSourceEndpoint(endpoint, type);
      if (invalid) {
        setNotice(invalid);
        return;
      }
      if (!canRecordLocalDataSource(type)) {
        setNotice(`${type} is planned and cannot be recorded as configured.`);
        return;
      }
      store.set({
        sources: [
          ...store.sources,
          {
            id: uid("ds"),
            name: name.trim(),
            endpoint,
            type,
            auth: credentialRef.trim() ? `Secret ${credentialRef.trim()}` : "Server secret",
            status: "Not tested",
            isDefault: false,
            credentialRef: credentialRef.trim(),
            dashboardTemplate,
          },
        ],
      });
    } else if (section === "users-and-teams") {
      store.set({
        users: [
          ...store.users,
          {
            id: uid("user"),
            name: name.trim(),
            email: `${name.toLowerCase().replace(/\s/g, ".")}@example.test`,
            role,
            team: "Platform SRE",
            status: "Active",
          },
        ],
      });
    } else {
      store.set({
        settings: { ...store.settings, [`${section}:${name}`]: role },
      });
    }
    store.log(`Added ${name} in ${section}`);
    setDialog(false);
    setName("");
    setNotice("Local configuration added.");
  }
  function confirmRemove() {
    if (!pendingRemove) return;
    if (pendingRemove.kind === "source") {
      store.set({
        sources: store.sources.filter((x) => x.id !== pendingRemove.id),
      });
      store.log(`Removed data source ${pendingRemove.name}`);
      setNotice(`Removed ${pendingRemove.name}.`);
    } else {
      const settings = { ...store.settings };
      delete settings[pendingRemove.id];
      store.set({ settings });
      store.log(`Removed service account ${pendingRemove.name}`);
      setNotice(`Removed ${pendingRemove.name}.`);
    }
    setPendingRemove(undefined);
  }
  if (section && !tile)
    return (
      <Panel title="Configuration not found">
        <Link to="/administration">Back to administration</Link>
      </Panel>
    );
  const settingsFields =
    section === "ai-configuration"
      ? [
          "Provider",
          "Model",
          "LiteLLM gateway URL",
          "Analysis frequency",
          "Baseline duration",
          "Token limit",
          "Read-only analysis",
        ]
      : section === "authentication"
        ? [
            "Authentication mode",
            "OIDC issuer URL",
            "Session duration",
            "Require MFA",
          ]
        : section === "notification-channels"
          ? ["Channel name", "Channel type", "Destination URL", "Enabled"]
          : section === "roles-and-permissions"
            ? [
                "Folder",
                "Role",
                "Read dashboards",
                "Edit dashboards",
                "Manage alerts",
                "Manage administration",
              ]
            : [
                "Default timezone",
                "Retention period",
                "Default environment",
                "Compact tables",
                "Show demo labels",
              ];
  return (
    <div className="admin-surface">
      <PageHeader
        title={tile?.name || "Administration"}
        description={
          tile?.description ||
          "Configure data sources, access, notifications and workspace preferences."
        }
        actions={
          section ? (
            <>
              <Link className="btn btn-secondary" to="/administration">
                All settings
              </Link>
              {[
                "data-sources",
                "users-and-teams",
                "service-accounts",
                "roles-and-permissions",
              ].includes(section) &&
                !(section === "data-sources" && liveIncidentMode()) && (
                <Button variant="default" onClick={() => setDialog(true)}>
                  <Plus size={15} /> Add{" "}
                  {section === "data-sources"
                    ? "data source"
                    : section === "users-and-teams"
                      ? "user"
                      : section === "service-accounts"
                        ? "account"
                        : "role"}
                </Button>
              )}
            </>
          ) : (
            <Badge tone="purple">DEMO ADMINISTRATOR</Badge>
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
      <div className="admin-layout">
        <nav className="admin-nav" aria-label="Administration sections">
          <Link
            to="/administration"
            aria-current={!section ? "page" : undefined}
          >
            Overview
          </Link>
          {tiles.map((item) => (
            <Link
              key={item.slug}
              to={`/administration/${item.slug}`}
              aria-current={section === item.slug ? "page" : undefined}
            >
              <item.icon size={15} />
              {item.name}
            </Link>
          ))}
        </nav>
        <div className="admin-main">
          {!section ? (
            <>
              <div className="admin-status">
                <div>
                  <strong>Local demonstration workspace</strong>
                  <p>
                    Changes apply in this browser. Connection tests are
                    simulated and no production system is contacted.
                  </p>
                </div>
                <Badge tone="green">Workspace healthy</Badge>
              </div>
              <Panel
                title="Data source connections"
                subtitle="Existing telemetry sources and their current connection state."
              >
                {store.sources.length === 0 ? (
                  <Empty
                    title="No data sources"
                    description="Add a data source to record a local connection."
                  />
                ) : (
                  <DataTable>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Type</th>
                        <th>Connection state</th>
                        <th>Default</th>
                      </tr>
                    </thead>
                    <tbody>
                      {store.sources.map((source) => (
                        <tr key={source.id}>
                          <td>
                            <Link
                              className="table-title"
                              to="/administration/data-sources"
                            >
                              {source.name}
                            </Link>
                            <small>{source.endpoint}</small>
                          </td>
                          <td>{source.type}</td>
                          <td>
                            <Badge tone={sourceTone(source.status)}>
                              {source.status}
                            </Badge>
                          </td>
                          <td>
                            {source.isDefault ? (
                              <Badge tone="purple">Default</Badge>
                            ) : (
                              <small>Standby</small>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </DataTable>
                )}
              </Panel>
              <Panel title="Settings">
                <DataTable>
                  <thead>
                    <tr>
                      <th>Section</th>
                      <th>Purpose</th>
                      <th>Current state</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tiles.map((item) => (
                      <tr key={item.slug}>
                        <td>
                          <Link
                            className="table-title"
                            to={`/administration/${item.slug}`}
                          >
                            {item.name}
                          </Link>
                        </td>
                        <td>
                          <small>{item.description}</small>
                        </td>
                        <td>
                          <small>
                            {item.slug === "data-sources"
                              ? `${store.sources.length} sources · ${
                                  store.sources.filter(
                                    (source) => source.status !== "Not tested",
                                  ).length
                                } tested or available`
                              : item.slug === "users-and-teams"
                                ? `${store.users.length} users`
                                : item.slug === "service-accounts"
                                  ? `${serviceAccounts.length} local accounts`
                                  : item.detail}
                          </small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              </Panel>
            </>
          ) : section === "data-sources" ? (
            <>
            <Panel
              title="Supported integrations"
              subtitle="Implemented adapters. This table is not the live connection state."
            >
              <DataTable>
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>State</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {DATA_SOURCE_CATALOGUE.map((item) => (
                    <tr key={item.id}>
                      <td>{item.name}</td>
                      <td>
                        <Badge tone={item.state === "planned" ? "amber" : "green"}>
                          {dataSourceStateLabel(item.state)}
                        </Badge>
                      </td>
                      <td>{item.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </Panel>
            {liveIncidentMode() && (
            <Panel
              title="Registered data sources"
              subtitle="Live configured, connected, unavailable and unconfigured states. Credentials are never returned to the browser."
            >
              {liveSources.length === 0 ? (
                <Empty
                  title="No live catalogue"
                  description="The live data-source catalogue has not been loaded."
                />
              ) : (
                <DataTable>
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th>Health</th>
                      <th>Capabilities</th>
                      <th>Templates</th>
                      <th>Credential reference</th>
                      <th>Last collection</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liveSources.map((item) => (
                      <tr key={item.id}>
                        <td>{item.id}</td>
                        <td>
                          <Badge
                            tone={
                              item.health === "connected" ||
                              item.health === "configured" ||
                              item.health === "ok"
                                ? "green"
                                : item.configured
                                  ? "amber"
                                  : "neutral"
                            }
                          >
                            {item.configured
                              ? item.health === "ok"
                                ? "connected"
                                : item.health
                              : "unconfigured"}
                          </Badge>
                        </td>
                        <td>{(item.capabilities || []).join(", ") || "None"}</td>
                        <td>{(item.dashboard_templates || []).join(", ") || "None"}</td>
                        <td>{item.credential_reference || "unconfigured"}</td>
                        <td>{item.last_successful_collection || "Not collected"}</td>
                        <td>
                          <Button
                            onClick={() => {
                              liveServices()
                                .testDataSource(item.id)
                                .then((payload) => {
                                  const result = payload as { health?: string; fabricated?: boolean };
                                  if (result.fabricated) {
                                    setNotice("The server refused a fabricated connection result.");
                                    return;
                                  }
                                  setNotice(`Connection health: ${result.health || "unknown"}.`);
                                })
                                .catch(() => {
                                  setNotice("Live connection test failed. No simulated result was recorded.");
                                });
                            }}
                          >
                            Test connection
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </Panel>
            )}
            {!liveIncidentMode() && (
            <Panel
              title="Telemetry data sources"
              subtitle="Local demonstration records only. Connection tests are not executed and no result is fabricated."
            >
              {store.sources.length === 0 ? (
                <Empty
                  title="No data sources"
                  description="Add a data source to record a local connection."
                />
              ) : (
                <DataTable>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type / authentication</th>
                      <th>Endpoint</th>
                      <th>Connection state</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {store.sources.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <strong>{s.name}</strong>
                          {s.isDefault && <Badge tone="purple">Default</Badge>}
                        </td>
                        <td>
                          {s.type}
                          <small>{s.auth}</small>
                        </td>
                        <td>
                          <code>{s.endpoint}</code>
                        </td>
                        <td>
                          <Badge tone={sourceTone(s.status)}>{s.status}</Badge>
                        </td>
                        <td>
                          <div className="row">
                            <Button
                              onClick={() => {
                                setNotice(
                                  "Connection tests require server-side configuration. No endpoint was contacted and no result was recorded.",
                                );
                              }}
                            >
                              Test connection
                            </Button>
                            <Button
                              disabled={s.isDefault}
                              onClick={() =>
                                store.set({
                                  sources: store.sources.map((x) => ({
                                    ...x,
                                    isDefault: x.id === s.id,
                                  })),
                                })
                              }
                            >
                              Set default
                            </Button>
                            <Button
                              variant="ghost"
                              disabled={s.isDefault}
                              aria-label={`Remove ${s.name}`}
                              onClick={() =>
                                setPendingRemove({
                                  kind: "source",
                                  id: s.id,
                                  name: s.name,
                                })
                              }
                            >
                              Remove
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </Panel>
            )}
            </>
          ) : section === "users-and-teams" ? (
            <Panel
              title="Workspace users"
              subtitle="Manage local mock users. This does not provide authentication or server-enforced access control."
            >
              {store.users.length === 0 ? (
                <Empty
                  title="No users"
                  description="Add a local mock user to this demonstration workspace."
                />
              ) : (
                <DataTable>
                  <thead>
                    <tr>
                      <th>User</th>
                      <th>Team</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {store.users.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.name}</strong>
                          <small>{u.email}</small>
                        </td>
                        <td>
                          <Select
                            label={`Team for ${u.name}`}
                            value={u.team}
                            onChange={(team) =>
                              store.set({
                                users: store.users.map((x) =>
                                  x.id === u.id ? { ...x, team } : x,
                                ),
                              })
                            }
                            options={[
                              "Platform SRE",
                              "Application team",
                              "Database team",
                            ]}
                          />
                        </td>
                        <td>
                          <Select
                            label={`Role for ${u.name}`}
                            value={u.role}
                            onChange={(role) =>
                              store.set({
                                users: store.users.map((x) =>
                                  x.id === u.id ? { ...x, role } : x,
                                ),
                              })
                            }
                            options={[
                              "Viewer",
                              "Editor",
                              "SRE",
                              "Administrator",
                            ]}
                          />
                        </td>
                        <td>
                          <Badge
                            tone={u.status === "Active" ? "green" : "amber"}
                          >
                            {u.status}
                          </Badge>
                        </td>
                        <td>
                          <Button
                            onClick={() =>
                              store.set({
                                users: store.users.map((x) =>
                                  x.id === u.id
                                    ? {
                                        ...x,
                                        status:
                                          x.status === "Active"
                                            ? "Suspended"
                                            : "Active",
                                      }
                                    : x,
                                ),
                              })
                            }
                          >
                            {u.status === "Active" ? "Suspend" : "Activate"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </Panel>
          ) : section === "audit-logs" ? (
            <Panel
              title="Local audit history"
              subtitle="Browser-local events for demonstration; not a production audit trail."
            >
              {store.audit.length === 0 ? (
                <Empty
                  title="No audit events"
                  description="Local configuration changes will appear here."
                />
              ) : (
                <DataTable>
                  <thead>
                    <tr>
                      <th>Event</th>
                    </tr>
                  </thead>
                  <tbody>
                    {store.audit.map((event, index) => (
                      <tr key={`${event}-${index}`}>
                        <td>
                          <span className="audit-line">
                            <ScrollText size={14} />
                            {event}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </DataTable>
              )}
            </Panel>
          ) : section === "system-health" ? (
            <>
              <div className="stat-strip">
                {[
                  "Frontend",
                  "Mock telemetry",
                  "Local storage",
                  "AI simulation",
                ].map((s) => (
                  <div key={s}>
                    <span>{s}</span>
                    <strong className="green-text">
                      <Check size={22} /> Available
                    </strong>
                  </div>
                ))}
              </div>
              <Panel
                title="System status"
                subtitle="This frontend has no production backend connectivity."
              >
                <dl className="detail-grid">
                  <dt>Snapshot</dt>
                  <dd>01 Dec 2026, 10:00 UTC</dd>
                  <dt>Clusters</dt>
                  <dd>12</dd>
                  <dt>Database instances</dt>
                  <dd>48</dd>
                  <dt>Application services</dt>
                  <dd>146</dd>
                  <dt>Monitored targets</dt>
                  <dd>1,284</dd>
                  <dt>Data access</dt>
                  <dd>Deterministic mock services</dd>
                </dl>
              </Panel>
            </>
          ) : section === "service-accounts" ? (
            <Panel
              title="Local service account definitions"
              subtitle="Metadata only. Tokens are never generated or stored."
            >
              {serviceAccounts.length === 0 ? (
                <Empty
                  title="No service accounts"
                  description="Add a local account definition. Tokens are never generated or stored."
                />
              ) : (
                <DataTable>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Role</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {serviceAccounts.map(([key, value]) => {
                      const accountName = key.split(":")[1];
                      return (
                        <tr key={key}>
                          <td>
                            <strong>{accountName}</strong>
                          </td>
                          <td>
                            <Badge>{String(value)}</Badge>
                          </td>
                          <td>
                            <Button
                              aria-label={`Remove ${accountName}`}
                              onClick={() =>
                                setPendingRemove({
                                  kind: "account",
                                  id: key,
                                  name: accountName,
                                })
                              }
                            >
                              Remove
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </DataTable>
              )}
              <div className="notice">
                <LockKeyhole size={17} /> Service credentials will be managed by
                the future backend.
              </div>
            </Panel>
          ) : section === "integrations" ? (
            <JiraIntegrations />
          ) : (
            <Panel
              title={
                section === "roles-and-permissions"
                  ? "Folder permission configuration"
                  : (tile?.name ?? "Settings")
              }
              subtitle="Non-sensitive preferences only. Do not enter passwords, API keys or tokens."
            >
              {section === "roles-and-permissions" && (
                <div className="role-grid">
                  {[
                    "Viewer",
                    "Editor",
                    "SRE",
                    "Administrator",
                    ...Object.keys(store.settings)
                      .filter((k) => k.startsWith("roles-and-permissions:"))
                      .map((k) => k.split(":")[1]),
                  ].map((r) => (
                    <div key={r}>
                      <ShieldCheck size={20} />
                      <strong>{r}</strong>
                      <small>
                        {r === "Viewer"
                          ? "Read dashboards"
                          : r === "Editor"
                            ? "Build and edit views"
                            : r === "SRE"
                              ? "Investigate and manage alerts"
                              : "Manage workspace"}
                      </small>
                    </div>
                  ))}
                </div>
              )}
              <form
                className="settings-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  save();
                }}
              >
                {settingsFields.map((field) => (
                  <label key={field}>
                    {field}
                    {/^(Read |Edit |Manage |Require|Enabled|Compact|Show)/.test(
                      field,
                    ) ? (
                      <input
                        type="checkbox"
                        checked={Boolean(values[field] ?? true)}
                        onChange={(e) =>
                          setValues({ ...values, [field]: e.target.checked })
                        }
                      />
                    ) : field === "Provider" ? (
                      <Select
                        label={field}
                        value={String(values[field] || "Demonstration")}
                        onChange={(value) =>
                          setValues({ ...values, [field]: value })
                        }
                        options={[
                          "Demonstration",
                          "LiteLLM (configuration only)",
                        ]}
                      />
                    ) : (
                      <input
                        value={String(
                          values[field] ??
                            (field === "Model"
                              ? "Sentinel demo v1"
                              : field === "Authentication mode"
                                ? "Local demonstration"
                                : ""),
                        )}
                        placeholder={
                          field.includes("URL")
                            ? "https://example.internal"
                            : "Configure preference"
                        }
                        onChange={(e) =>
                          setValues({ ...values, [field]: e.target.value })
                        }
                      />
                    )}
                  </label>
                ))}
                {section === "ai-configuration" && (
                  <div className="notice">
                    <Bot size={18} />{" "}
                    {liveIncidentMode()
                      ? "Live Copilot uses validated server-side models. Infrastructure access remains read only."
                      : "Analysis is simulated and read only in demonstration mode."}
                  </div>
                )}
                {section === "notification-channels" && (
                  <div className="notice">No real notifications are sent.</div>
                )}
                <Button variant="default" type="submit">
                  Save preferences
                </Button>
              </form>
            </Panel>
          )}
        </div>
      </div>
      <Modal
        open={dialog}
        onClose={() => setDialog(false)}
        title={`Add ${section === "data-sources" ? "data source" : section === "users-and-teams" ? "user" : "configuration"}`}
      >
        <form
          className="form-stack"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <label>
            Name
            <input
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          {section === "data-sources" ? (
            <>
              <label>
                Type
                <Select
                  label="Data source type"
                  value={type}
                      onChange={(value) => {
                        setType(value);
                        setDashboardTemplate(DASHBOARD_TEMPLATES[value] || "");
                        if (value === "SQL Server") setEndpoint("sqlserver.example.internal:1433");
                        else if (value === "Kafka") setEndpoint("kafka.example.internal:9092");
                        else setEndpoint("https://prometheus.example.internal");
                      }}
                  options={[
                    "Prometheus",
                    "Thanos",
                    "Alertmanager",
                    "Loki",
                    "Kubernetes",
                    "SQL Server",
                    "PostgreSQL",
                    "Elasticsearch",
                    "Kafka",
                    "Jaeger / Tempo",
                  ]}
                />
              </label>
              <label>
                Endpoint
                <input
                  required
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                />
              </label>
              <label>
                Credential reference
                <input
                  value={credentialRef}
                  onChange={(e) => setCredentialRef(e.target.value)}
                  aria-label="Credential reference"
                />
              </label>
              <label>
                Dashboard template
                <input
                  value={dashboardTemplate}
                  onChange={(e) => setDashboardTemplate(e.target.value)}
                  aria-label="Dashboard template"
                />
              </label>
              <p className="fine-print">
                Store only a secret name. Passwords and tokens stay in server-side
                secret configuration and are never collected here.
              </p>
            </>
          ) : (
            <label>
              Role
              <Select
                label="Role"
                value={role}
                onChange={setRole}
                options={["Viewer", "Editor", "SRE", "Administrator"]}
              />
            </label>
          )}
          <Button variant="default">Add locally</Button>
        </form>
      </Modal>
      <Modal
        open={!!pendingRemove}
        onClose={() => setPendingRemove(undefined)}
        title={
          pendingRemove?.kind === "account"
            ? "Remove service account"
            : "Remove data source"
        }
        description={
          pendingRemove
            ? `Remove ${pendingRemove.name} from this local demonstration workspace?`
            : "Confirm this local removal."
        }
      >
        <div className="row">
          <Button onClick={() => setPendingRemove(undefined)}>Cancel</Button>
          <Button variant="danger" onClick={confirmRemove}>
            Confirm remove
          </Button>
        </div>
      </Modal>
    </div>
  );
}
