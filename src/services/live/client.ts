import {
  adaptAnalysisRun,
  adaptAnomalyList,
  adaptHealth,
  adaptIncident,
  adaptIncidentList,
  adaptInvestigation,
  adaptMetricsStatus,
  adaptReady,
} from "../backend/adapters";
import { LiveApiError } from "../backend/errors";
import { apiErrorSchema } from "../backend/schemas";
import {
  evaluateLiveAccess,
  type LiveSession,
  currentLiveSession,
} from "./access";
import { isAllowlistedLiveRequest } from "./allowlist";
import { requireLiveSession } from "./session";

type Fetcher = typeof fetch;

function errorCode(status: number, body: unknown): string {
  const parsed = apiErrorSchema.safeParse(body);
  if (parsed.success && typeof parsed.data.detail === "string")
    return parsed.data.detail;
  if (status === 401) return "unauthenticated";
  if (status === 403) return "unauthorised";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 429) return "rate_limited";
  if (status === 503) return "live_api_unavailable";
  return "live_request_failed";
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new LiveApiError(
      "invalid_json",
      "Live API returned a non-JSON response.",
      response.status,
    );
  }
}

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|; )sentinel_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

function browserHeaders(initHeaders: HeadersInit | undefined, method: string): Headers {
  const headers = new Headers(initHeaders);
  headers.delete("Authorization");
  headers.set("Accept", "application/json");
  if (method !== "GET") {
    const csrf = csrfToken();
    if (csrf) headers.set("X-CSRF-Token", csrf);
  }
  return headers;
}

export async function liveRequest(
  path: string,
  init: RequestInit = {},
  session: LiveSession = currentLiveSession(),
  fetcher: Fetcher = fetch,
  liveApiEnabled?: boolean,
): Promise<unknown> {
  const access = evaluateLiveAccess(session, liveApiEnabled);
  if (!access.allowed) {
    throw new LiveApiError(
      access.reason,
      `Live API access denied: ${access.reason}.`,
    );
  }
  const method = (init.method ?? "GET").toUpperCase();
  if (!isAllowlistedLiveRequest(path, method)) {
    throw new LiveApiError("path_not_allowlisted", "Live API path is not allowlisted.");
  }
  const response = await fetcher(path, {
    ...init,
    method,
    credentials: "same-origin",
    headers: browserHeaders(init.headers, method),
  });
  const body = await readJson(response);
  if (!response.ok) {
    throw new LiveApiError(
      errorCode(response.status, body),
      `Live API request failed with ${response.status}.`,
      response.status,
    );
  }
  return body;
}

export const liveBackendService = {
  health: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    adaptHealth(
      await liveRequest(
        "/api/sentinel/health",
        {},
        session,
        fetcher,
        liveApiEnabled,
      ),
    ),
  ready: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    adaptReady(
      await liveRequest("/api/sentinel/ready", {}, session, fetcher, liveApiEnabled),
    ),
  metricsStatus: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    adaptMetricsStatus(
      await liveRequest(
        "/api/v1/metrics/status",
        {},
        session,
        fetcher,
        liveApiEnabled,
      ),
    ),
  anomalies: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
    query = "",
  ) =>
    adaptAnomalyList(
      await liveRequest(
        query ? `/api/v1/anomalies?${query}` : "/api/v1/anomalies",
        {},
        session,
        fetcher,
        liveApiEnabled,
      ),
    ),
  incidents: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
    query = "",
  ) =>
    adaptIncidentList(
      await liveRequest(
        query ? `/api/v1/incidents?${query}` : "/api/v1/incidents",
        {},
        session,
        fetcher,
        liveApiEnabled,
      ),
    ),
  incident: async (
    id: string,
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    adaptIncident(
      await liveRequest(
        `/api/v1/incidents/${id}`,
        {},
        session,
        fetcher,
        liveApiEnabled,
      ),
    ),
  logs: async (
    id: string,
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest(
      `/api/v1/incidents/${id}/logs`,
      {},
      session,
      fetcher,
      liveApiEnabled,
    ),
  investigation: async (
    id: string,
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    adaptInvestigation(
      await liveRequest(
        `/api/v1/incidents/${id}/investigation`,
        {},
        session,
        fetcher,
        liveApiEnabled,
      ),
    ),
  runAnalysis: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    adaptAnalysisRun(
      await liveRequest(
        "/api/v1/analysis/run",
        { method: "POST" },
        session,
        fetcher,
        liveApiEnabled,
      ),
    ),
  investigate: async (
    id: string,
    selection?: { provider?: string; model?: string },
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    adaptInvestigation(
      await liveRequest(
        `/api/v1/incidents/${id}/investigate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(selection ?? {}),
        },
        session,
        fetcher,
        liveApiEnabled,
      ),
    ),
  investigationModels: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest(
      "/api/v1/investigation/models",
      {},
      session,
      fetcher,
      liveApiEnabled,
    ),
  telemetryCatalogue: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest(
      "/api/v1/telemetry/catalogue",
      {},
      session,
      fetcher,
      liveApiEnabled,
    ),
  inventory: async (
    params: Record<string, string> = {},
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest(
      Object.keys(params).length ? `/api/v1/inventory?${new URLSearchParams(params)}` : "/api/v1/inventory",
      {},
      session,
      fetcher,
      liveApiEnabled,
    ),
  alerts: async (
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest("/api/v1/alerts", {}, session, fetcher, liveApiEnabled),
  intelligence: async (
    session?: LiveSession,
    fetcher: Fetcher = fetch,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest(
      "/api/v1/intelligence",
      {},
      session ?? (await requireLiveSession(fetcher, liveApiEnabled)),
      fetcher,
      liveApiEnabled,
    ),
  datasources: async (
    session?: LiveSession,
    fetcher: Fetcher = fetch,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest(
      "/api/v1/datasources",
      {},
      session ?? (await requireLiveSession(fetcher, liveApiEnabled)),
      fetcher,
      liveApiEnabled,
    ),
  testDataSource: async (
    sourceId: string,
    session?: LiveSession,
    fetcher: Fetcher = fetch,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest(
      `/api/v1/datasources/${sourceId}/test`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
      session ?? (await requireLiveSession(fetcher, liveApiEnabled)),
      fetcher,
      liveApiEnabled,
    ),
  telemetryQuery: async (
    params: Record<string, string>,
    session?: LiveSession,
    fetcher?: Fetcher,
    liveApiEnabled?: boolean,
  ) =>
    liveRequest(
      `/api/v1/telemetry/query?${new URLSearchParams(params)}`,
      {},
      session,
      fetcher,
      liveApiEnabled,
    ),
};
