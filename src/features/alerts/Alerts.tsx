import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BellOff, Check, Plus, ShieldAlert } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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
  SeverityBadge,
} from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { uid } from "../../utils/export";
import type { Alert } from "../../types";
import {
  compareSeverity,
  firingFirst,
} from "../response/responseState";
import { liveIncidentMode } from "../../services/boundary";
import LiveAlerts from "./LiveAlerts";
const schema = z.object({
  name: z.string().min(3, "Use at least 3 characters"),
  expression: z.string().min(1, "Enter a PromQL expression"),
  threshold: z.number().min(0),
  interval: z.string(),
  pending: z.string(),
  severity: z.enum(["Critical", "Warning", "Info"]),
  policy: z.string(),
  labels: z.string(),
  annotations: z.string(),
});
type RuleForm = z.infer<typeof schema>;
export default function Alerts() {
  if (liveIncidentMode()) return <LiveAlerts />;
  const store = useStore();
  const [params] = useSearchParams();
  const view = params.get("view") || "active";
  const [search, setSearch] = useState(""),
    [severity, setSeverity] = useState("All severities"),
    [state, setState] = useState("All states"),
    [selected, setSelected] = useState<Alert>(),
    [ruleOpen, setRuleOpen] = useState(false),
    [policy, setPolicy] = useState("Email"),
    [group, setGroup] = useState("No grouping"),
    [sort, setSort] = useState("Severity"),
    [notice, setNotice] = useState("");
  const form = useForm<RuleForm>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "",
      expression: "node_memory_utilization > 90",
      threshold: 90,
      interval: "30s",
      pending: "5m",
      severity: "Warning",
      policy: "Email",
      labels: "team=platform",
      annotations: "Investigate resource saturation.",
    },
  });
  const scoped = store.alerts.filter((a) => a.environment === store.environment);
  const filtered = scoped
    .filter(
      (a) =>
        a.name.toLowerCase().includes(search.toLowerCase()) &&
        (severity === "All severities" || a.severity === severity) &&
        (state === "All states" || a.state === state),
    )
    .sort((a, b) => {
      if (group === "Resource" || sort === "Resource")
        return a.resource.localeCompare(b.resource);
      if (group === "Severity" || sort === "Severity") {
        const severityOrder = compareSeverity(a.severity, b.severity);
        return severityOrder || firingFirst(a.state, b.state);
      }
      if (sort === "First seen") return a.firstSeen.localeCompare(b.firstSeen);
      return firingFirst(a.state, b.state) || compareSeverity(a.severity, b.severity);
    });
  const current = store.alerts.find((a) => a.id === selected?.id);
  function acknowledge(id: string) {
    store.updateAlert(id, { state: "Acknowledged" });
    setNotice("Alert acknowledged locally.");
  }
  function silence(a: Alert) {
    store.set({
      silences: [
        ...store.silences,
        {
          id: uid("silence"),
          name: a.name,
          until: "1 hour from creation (local simulation)",
        },
      ],
    });
    store.updateAlert(a.id, { state: "Silenced" });
    setNotice(
      "Created a local simulated silence. No real routing has changed.",
    );
  }
  return (
    <div className="response-surface">
      <PageHeader
        title="Alert centre"
        description={`${store.environment} signals that need attention, with acknowledge, silence and incident links.`}
        actions={
          <>
            {liveIncidentMode() && <Badge tone="purple">SIMULATED</Badge>}
            <Button variant="default" onClick={() => setRuleOpen(true)}>
              <Plus size={16} /> Create alert rule
            </Button>
          </>
        }
      />
      <div className="tabs">
        {[
          ["active", "Active alerts"],
          ["rules", "Alert rules"],
          ["silences", "Silences"],
          ["policies", "Notification policies"],
        ].map(([key, label]) => (
          <Link
            key={key}
            className={view === key ? "active" : ""}
            to={key === "active" ? "/alerts" : `/alerts?view=${key}`}
          >
            {label}
          </Link>
        ))}
      </div>
      {notice && (
        <div className="notice" role="status">
          {notice}
          <Button variant="ghost" onClick={() => setNotice("")}>
            Dismiss
          </Button>
        </div>
      )}
      {view === "active" ? (
        <>
          <div className="response-summary" aria-label="Alert summary">
            <span>
              Firing <strong>{scoped.filter((a) => a.state === "Firing").length}</strong>
            </span>
            <span>
              Critical{" "}
              <strong>
                {scoped.filter((a) => a.severity === "Critical").length}
              </strong>
            </span>
            <span>
              Acknowledged{" "}
              <strong>
                {scoped.filter((a) => a.state === "Acknowledged").length}
              </strong>
            </span>
            <span>
              Rules <strong>{store.rules.length}</strong>
            </span>
          </div>
          <FilterBar label="Alert filters">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search alerts…"
            />
            <Select
              label="Filter alert severity"
              value={severity}
              onChange={setSeverity}
              options={["All severities", "Critical", "Warning", "Info"]}
            />
            <Select
              label="Filter alert state"
              value={state}
              onChange={setState}
              options={["All states", "Firing", "Acknowledged", "Silenced"]}
            />
            <Select
              label="Sort alerts"
              value={sort}
              onChange={setSort}
              options={["Severity", "Resource", "First seen"]}
            />
            <Select
              label="Group alerts"
              value={group}
              onChange={setGroup}
              options={["No grouping", "Severity", "Resource"]}
            />
            <span className="muted">{filtered.length} matching alerts</span>
          </FilterBar>
          <Panel
            title="Alerts"
            action={
              <Badge tone="red">
                {filtered.filter((a) => a.state === "Firing").length} firing
              </Badge>
            }
          >
            {filtered.length ? (
              <DataTable>
                  <thead>
                    <tr>
                      <th>Severity</th>
                      <th>Alert / resource</th>
                      <th>First seen</th>
                      <th>State</th>
                      <th>Incident</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <SeverityBadge severity={a.severity} />
                        </td>
                        <td>
                          <button
                            className="table-title"
                            onClick={() => setSelected(a)}
                          >
                            {a.name}
                          </button>
                          <small>
                            {a.resource} · {a.environment}
                          </small>
                        </td>
                        <td>
                          {a.firstSeen}
                          <small>{a.duration}</small>
                        </td>
                        <td>
                          <Badge tone={a.state === "Firing" ? "red" : "purple"}>
                            {a.state}
                          </Badge>
                        </td>
                        <td>
                          {a.incidentId ? (
                            <Link to={`/incidents/${a.incidentId}`}>
                              {a.incidentId}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td>
                          <div className="row">
                            <Button
                              disabled={a.state !== "Firing"}
                              aria-label={`Acknowledge ${a.name}`}
                              onClick={() => acknowledge(a.id)}
                            >
                              <Check size={14} /> Ack
                            </Button>
                            <Button
                              aria-label={`Silence ${a.name}`}
                              disabled={a.state === "Silenced"}
                              onClick={() => silence(a)}
                            >
                              <BellOff size={14} />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
              </DataTable>
            ) : (
              <Empty title="No matching alerts" />
            )}
          </Panel>
        </>
      ) : view === "rules" ? (
        <Panel title="Alert rules">
          {store.rules.length ? (
            store.rules.map((r) => (
              <div className="config-list-item" key={r.id}>
                <div>
                  <h3>{r.name}</h3>
                  <code>{r.expression}</code>
                  <p>
                    {r.interval} evaluation · {r.pending} pending · {r.policy}
                  </p>
                </div>
                <SeverityBadge severity={r.severity} />
                <Button
                  onClick={() => {
                    form.reset(r);
                    setRuleOpen(true);
                  }}
                >
                  Edit copy
                </Button>
                <Button
                  variant="ghost"
                  onClick={() =>
                    store.set({
                      rules: store.rules.filter((x) => x.id !== r.id),
                    })
                  }
                >
                  Delete
                </Button>
              </div>
            ))
          ) : (
            <Empty
              title="No custom rules yet"
              description="Create a local alert rule to preview evaluation settings."
            />
          )}
        </Panel>
      ) : view === "silences" ? (
        <Panel title="Local simulated silences">
          {store.silences.length ? (
            store.silences.map((s) => (
              <div className="config-list-item" key={s.id}>
                <div>
                  <h3>{s.name}</h3>
                  <p>{s.until}</p>
                </div>
                <Button
                  onClick={() => {
                    store.set({
                      silences: store.silences.filter((x) => x.id !== s.id),
                    });
                    const a = store.alerts.find((a) => a.name === s.name);
                    if (a) store.updateAlert(a.id, { state: "Firing" });
                  }}
                >
                  Remove silence
                </Button>
              </div>
            ))
          ) : (
            <Empty
              title="No active silences"
              description="Create one from an alert. Silences are demonstrations only."
            />
          )}
        </Panel>
      ) : (
        <Panel
          title="Notification policies"
          subtitle="Local simulations. No real notifications are sent."
        >
          <div className="form-stack">
            <label>
              Notification destination
              <Select
                label="Policy destination"
                value={policy}
                onChange={setPolicy}
                options={["Email", "Microsoft Teams", "Slack", "Webhook"]}
              />
            </label>
            <label>
              Route label
              <input
                placeholder="team=platform"
                defaultValue={String(
                  store.settings["policy-label"] || "team=platform",
                )}
                onBlur={(e) =>
                  store.set({
                    settings: {
                      ...store.settings,
                      "policy-label": e.target.value,
                    },
                  })
                }
              />
            </label>
            <Button
              variant="default"
              onClick={() => {
                store.set({
                  settings: {
                    ...store.settings,
                    "notification-policy": policy,
                  },
                });
                store.log(`Saved ${policy} notification policy (simulation)`);
                setNotice(
                  `${policy} notification policy saved locally. No notifications will be sent.`,
                );
              }}
            >
              Save simulated policy
            </Button>
          </div>
        </Panel>
      )}
      <Modal
        open={!!selected}
        onClose={() => setSelected(undefined)}
        title={current?.name || "Alert details"}
      >
        {current && (
          <div className="form-stack">
            <div className="row">
              <SeverityBadge severity={current.severity} />
              <Badge>{current.state}</Badge>
            </div>
            <dl className="detail-grid">
              <dt>Resource</dt>
              <dd>{current.resource}</dd>
              <dt>Current value</dt>
              <dd>{current.value}</dd>
              <dt>First observed</dt>
              <dd>{current.firstSeen}</dd>
              <dt>Environment</dt>
              <dd>{current.environment}</dd>
            </dl>
            <label>
              Owner
              <Select
                label="Alert owner"
                value={current.owner}
                onChange={(owner) => store.updateAlert(current.id, { owner })}
                options={Array.from(
                  new Set([
                    current.owner,
                    "Alex Morgan",
                    "Priya Shah",
                    "Sam Wilson",
                    "Platform SRE",
                  ]),
                )}
              />
            </label>
            <label>
              Related incident
              <Select
                label="Related incident"
                value={current.incidentId || "Unlinked"}
                onChange={(incidentId) =>
                  store.updateAlert(current.id, {
                    incidentId: incidentId === "Unlinked" ? "" : incidentId,
                  })
                }
                options={["Unlinked", ...store.incidents.map((i) => i.id)]}
              />
            </label>
            <div className="actions">
              <Button onClick={() => acknowledge(current.id)}>
                Acknowledge
              </Button>
              <Button onClick={() => silence(current)}>
                Create 1h silence
              </Button>
              {current.incidentId && (
                <Link
                  className="btn btn-primary"
                  to={`/incidents/${current.incidentId}`}
                >
                  Open incident
                </Link>
              )}
            </div>
          </div>
        )}
      </Modal>
      <Modal
        open={ruleOpen}
        onClose={() => setRuleOpen(false)}
        title="Create alert rule"
        description="Save and preview a local demonstration rule. No real notifications are sent."
      >
        <form
          className="form-stack"
          onSubmit={form.handleSubmit((values) => {
            store.set({
              rules: [
                ...store.rules,
                { ...values, id: uid("rule"), source: "Prometheus / prod" },
              ],
            });
            setRuleOpen(false);
            setNotice("Demo alert rule saved.");
          })}
        >
          <label>
            Rule name
            <input {...form.register("name")} />
            {form.formState.errors.name && (
              <small role="alert">{form.formState.errors.name.message}</small>
            )}
          </label>
          <label>
            PromQL expression
            <textarea className="code-input" {...form.register("expression")} />
            {form.formState.errors.expression && (
              <small role="alert">
                {form.formState.errors.expression.message}
              </small>
            )}
          </label>
          <div className="form-two">
            <label>
              Evaluation interval
              <input {...form.register("interval")} />
            </label>
            <label>
              Pending duration
              <input {...form.register("pending")} />
            </label>
            <label>
              Threshold
              <input
                type="number"
                {...form.register("threshold", { valueAsNumber: true })}
              />
            </label>
            <label>
              Severity
              <select {...form.register("severity")}>
                <option>Warning</option>
                <option>Critical</option>
                <option>Info</option>
              </select>
            </label>
          </div>
          <label>
            Labels
            <input {...form.register("labels")} />
          </label>
          <label>
            Annotations
            <textarea {...form.register("annotations")} />
          </label>
          <label>
            Notification policy
            <select {...form.register("policy")}>
              {["Email", "Microsoft Teams", "Slack", "Webhook"].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <div className="notice">
            <ShieldAlert size={17} /> Preview: threshold breach after the
            pending period produces a simulated alert.
          </div>
          <Button variant="default">Save alert rule</Button>
        </form>
      </Modal>
    </div>
  );
}
