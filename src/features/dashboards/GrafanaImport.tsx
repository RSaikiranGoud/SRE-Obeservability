import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Modal, Select } from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { uid } from "../../utils/export";
import { convertGrafana, readGrafana, type GrafanaPreview } from "./grafana";
import { dashboardGroup, dashboardTechnologyTeam } from "./dashboardGroups";

export function GrafanaImport({
  onClose,
  groupId,
}: {
  onClose: () => void;
  groupId?: string;
}) {
  const store = useStore();
  const navigate = useNavigate();
  const [json, setJson] = useState("");
  const [preview, setPreview] = useState<GrafanaPreview>();
  const [mappings, setMappings] = useState(new Map<string, string>());
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState("Create a copy");
  const [destination, setDestination] = useState("Viewer");
  const existing = preview?.uid
    ? store.dashboards.find((d) => d.grafanaUid === preview.uid)
    : undefined;
  const unmapped =
    preview && [...preview.required.keys()].some((ref) => !mappings.get(ref));
  function review() {
    try {
      const parsed = readGrafana(json);
      setPreview(parsed);
      setMappings(new Map());
      setConflict("Create a copy");
      setError("");
    } catch (cause) {
      setPreview(undefined);
      setError(cause instanceof Error ? cause.message : "Invalid JSON.");
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Import Grafana JSON"
      description="Review the migration and map telemetry sources before saving. Imported queries use demo fixtures when available."
    >
      <div className="form-stack">
        <label>
          Grafana JSON file
          <input
            type="file"
            accept=".json,application/json"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setPreview(undefined);
              try {
                if (file.size > 5_000_000)
                  throw new Error("Choose a JSON file smaller than 5 MB.");
                setJson(await file.text());
                setError("");
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "Could not read the file.",
                );
              }
            }}
          />
        </label>
        <label>
          Paste Grafana JSON
          <textarea
            value={json}
            onChange={(event) => {
              setJson(event.target.value);
              setPreview(undefined);
            }}
            rows={5}
          />
        </label>
        <Button onClick={review} disabled={!json.trim()}>
          Review migration
        </Button>
        {error && <p role="alert">{error}</p>}
        {preview && (
          <>
            <h3>{preview.title}</h3>
            <p>
              {
                preview.reports.filter(({ panel }) => !panel.migration?.row)
                  .length
              }{" "}
              panels · Grafana schema {preview.version} ·{" "}
              {preview.required.size} source references
            </p>
            <p>
              Variables:{" "}
              {preview.variables.map((v) => v.name).join(", ") || "None"}
            </p>
            {preview.variables
              .filter((v) => v.kind === "query")
              .map((v) => (
                <p key={v.name}>
                  {v.name}: exported options only.{" "}
                  {v.dependencies?.length
                    ? `Depends on ${v.dependencies.join(", ")}. `
                    : ""}
                  {!v.selected.length
                    ? "No default value. Queries that depend on it are paused."
                    : "Live option refresh requires the backend."}
                </p>
              ))}
            {[...preview.required].map(([ref, label]) => (
              <label key={ref}>
                {label}
                {label !== ref ? ` (${ref})` : ""}
                <Select
                  label={`Map ${ref}`}
                  value={mappings.get(ref) || "Choose Sentinel source"}
                  options={[
                    "Choose Sentinel source",
                    ...store.sources.map((s) => s.name),
                  ]}
                  onChange={(value) =>
                    setMappings((old) =>
                      new Map(old).set(
                        ref,
                        value === "Choose Sentinel source" ? "" : value,
                      ),
                    )
                  }
                />
              </label>
            ))}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Panel</th>
                    <th>Compatibility</th>
                    <th>Settings to review</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.reports.map(({ panel, status, notes }) => (
                    <tr key={panel.id}>
                      <td>{panel.title}</td>
                      <td>
                        <Badge tone={status === "Imported" ? "green" : "amber"}>
                          {status}
                        </Badge>
                      </td>
                      <td style={{ whiteSpace: "normal" }}>
                        {notes.join("; ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {existing && (
              <label>
                Existing Grafana identifier
                <Select
                  label="Identifier conflict"
                  value={conflict}
                  onChange={setConflict}
                  options={["Create a copy", "Overwrite existing dashboard"]}
                />
              </label>
            )}
            <label>
              Open after import
              <Select
                label="Open after import"
                value={destination}
                onChange={setDestination}
                options={["Viewer", "Studio"]}
              />
            </label>
            <Button
              variant="default"
              disabled={Boolean(unmapped)}
              onClick={() => {
                const overwrite =
                  existing && conflict === "Overwrite existing dashboard";
                const dashboard = convertGrafana(
                  preview,
                  mappings,
                  overwrite ? existing.id : uid("dash"),
                );
                if (existing && !overwrite) dashboard.title += " — copy";
                dashboard.groupId =
                  groupId ??
                  (existing ? dashboardGroup(existing)?.id : undefined);
                dashboard.technologyTeam = existing
                  ? dashboardTechnologyTeam(existing)
                  : undefined;
                store.saveDashboard(dashboard);
                navigate(
                  `/dashboards/${dashboard.id}${destination === "Studio" ? "/edit" : ""}`,
                );
              }}
            >
              Confirm Grafana import
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}
