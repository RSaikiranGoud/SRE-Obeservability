import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Activity,
  Bell,
  Bot,
  Check,
  ChevronRight,
  Database,
  Fingerprint,
  KeyRound,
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
  Modal,
  PageHeader,
  Panel,
  Select,
} from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { uid } from "../../utils/export";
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
    [testing, setTesting] = useState(""),
    [values, setValues] = useState<Record<string, string | boolean>>({
      ...store.settings,
    });
  function save() {
    store.set({ settings: { ...store.settings, ...values } });
    store.log(`Saved ${tile?.name || "administration"} preferences`);
    setNotice("Preferences saved in this browser.");
  }
  function add() {
    if (!name.trim()) return;
    if (section === "data-sources") {
      try {
        const url = new URL(endpoint);
        if (!["https:", "http:"].includes(url.protocol)) throw new Error();
      } catch {
        setNotice("Enter a valid HTTP or HTTPS endpoint.");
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
            auth: "Gateway managed",
            status: "Not tested",
            isDefault: false,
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
    <>
      <PageHeader
        eyebrow="WORKSPACE CONTROL PLANE"
        title={tile?.name || "Administration"}
        description={
          tile?.description ||
          "Configure your observability workspace. Keep your teams, data and intelligence connected."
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
              ].includes(section) && (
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
      {!section ? (
        <>
          <div className="admin-banner">
            <div className="row">
              <ShieldCheck size={24} />
              <div>
                <h3>Your workspace, configured with confidence</h3>
                <p>
                  All changes apply locally to this demonstration. No production
                  systems are connected.
                </p>
              </div>
            </div>
            <Badge tone="green">Workspace healthy</Badge>
          </div>
          <div className="admin-tiles">
            {tiles.map((t) => (
              <Link to={`/administration/${t.slug}`} key={t.slug}>
                <div className="row-between">
                  <span className="admin-icon">
                    <t.icon size={21} />
                  </span>
                  <ChevronRight size={16} />
                </div>
                <h2>{t.name}</h2>
                <p>{t.description}</p>
                <div className="tile-detail">{t.detail}</div>
              </Link>
            ))}
          </div>
        </>
      ) : section === "data-sources" ? (
        <Panel
          title="Telemetry data sources"
          subtitle="Connection tests are simulations. No endpoint is contacted."
        >
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Type / authentication</th>
                  <th>Endpoint</th>
                  <th>Status</th>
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
                      <Badge
                        tone={s.status === "Not tested" ? "amber" : "green"}
                      >
                        {s.status}
                      </Badge>
                    </td>
                    <td>
                      <div className="row">
                        <Button
                          disabled={testing === s.id}
                          onClick={() => {
                            setTesting(s.id);
                            setTimeout(() => {
                              store.set({
                                sources: store.sources.map((x) =>
                                  x.id === s.id
                                    ? { ...x, status: "Demo test passed" }
                                    : x,
                                ),
                              });
                              setTesting("");
                              setNotice(
                                "Simulated connection successful. No endpoint was contacted.",
                              );
                            }, 400);
                          }}
                        >
                          {testing === s.id ? "Testing…" : "Test connection"}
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
                          onClick={() =>
                            store.set({
                              sources: store.sources.filter(
                                (x) => x.id !== s.id,
                              ),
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
            </table>
          </div>
        </Panel>
      ) : section === "users-and-teams" ? (
        <Panel
          title="Workspace users"
          subtitle="Manage local mock users. This does not provide authentication or server-enforced access control."
        >
          <div className="table-wrap">
            <table>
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
                        options={["Viewer", "Editor", "SRE", "Administrator"]}
                      />
                    </td>
                    <td>
                      <Badge tone={u.status === "Active" ? "green" : "amber"}>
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
            </table>
          </div>
        </Panel>
      ) : section === "audit-logs" ? (
        <Panel
          title="Local audit history"
          subtitle="Browser-local events for demonstration; not a production audit trail."
        >
          {store.audit.map((a, i) => (
            <div className="audit-line" key={i}>
              <ScrollText size={14} />
              {a}
            </div>
          ))}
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
          {Object.entries(store.settings)
            .filter(([k]) => k.startsWith("service-accounts:"))
            .map(([k, v]) => (
              <div className="config-list-item" key={k}>
                <h3>{k.split(":")[1]}</h3>
                <Badge>{String(v)}</Badge>
                <Button
                  onClick={() => {
                    const settings = { ...store.settings };
                    delete settings[k];
                    store.set({ settings });
                  }}
                >
                  Remove
                </Button>
              </div>
            ))}
          <div className="notice">
            <LockKeyhole size={17} /> Service credentials will be managed by the
            future backend.
          </div>
        </Panel>
      ) : (
        <Panel
          title={
            section === "roles-and-permissions"
              ? "Folder permission configuration"
              : `${tile?.name} settings`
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
                    options={["Demonstration", "LiteLLM (configuration only)"]}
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
                <Bot size={18} /> Analysis is always simulated and read only in
                this release.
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
                  onChange={setType}
                  options={["Prometheus", "Thanos", "OpenTelemetry"]}
                />
              </label>
              <label>
                Endpoint
                <input
                  required
                  type="url"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                />
              </label>
              <p className="fine-print">
                Authentication will be gateway managed. No credentials are
                collected.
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
    </>
  );
}
