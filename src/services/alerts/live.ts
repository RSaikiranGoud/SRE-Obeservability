import type { Alert, Severity } from "../../types";
import { liveBackendService } from "../live/client";
import { requireLiveSession } from "../live/session";

type LiveAlertPayload = {
  status?: string;
  items?: Array<Partial<Alert> & { fingerprint?: string }>;
};

function asSeverity(value: string | undefined): Severity {
  if (value === "Critical" || value === "Warning" || value === "Info") return value;
  return "Info";
}

export function mapLiveAlerts(payload: unknown): Alert[] {
  const body = payload as LiveAlertPayload;
  if (!body || (body.status !== "ok" && body.status !== "empty") || !Array.isArray(body.items)) {
    throw new Error("Live alerts returned an unexpected result.");
  }
  return body.items.map((item, index) => ({
    id: item.id || item.fingerprint || `alert-${index + 1}`,
    name: item.name || "Alert",
    resource: item.resource || "unspecified",
    severity: asSeverity(item.severity),
    environment: item.environment || "",
    firstSeen: item.firstSeen || "",
    duration: item.duration || "",
    state: item.state || "Firing",
    owner: item.owner || "Unavailable",
    incidentId: item.incidentId || "",
    value: item.value || "",
  }));
}

export async function loadLiveAlerts() {
  const session = await requireLiveSession();
  return mapLiveAlerts(await liveBackendService.alerts(session));
}
