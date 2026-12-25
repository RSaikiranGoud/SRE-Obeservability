import { liveBackendService } from "../live/client";
import { requireLiveSession } from "../live/session";
import { LIVE_API_ENABLED } from "../live/access";
import { LiveApiError } from "../backend/errors";
import { mapLiveAnomaly, mapLiveIncident } from "./mapping";

type Fetcher = typeof fetch;

export async function loadLiveIncidents(
  status?: "open" | "resolved" | "retired",
  fetcher: Fetcher = fetch,
  liveApiEnabled = LIVE_API_ENABLED,
  scope: { cluster?: string; environment?: string } = {},
) {
  const session = await requireLiveSession(fetcher, liveApiEnabled);
  const items = [];
  const limit = 500;
  let offset = 0;
  while (true) {
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (scope.cluster) params.set("cluster", scope.cluster);
    if (scope.environment) params.set("environment", scope.environment);
    params.set("limit", String(limit));
    params.set("offset", String(offset));
    const page = await liveBackendService.incidents(
      session,
      fetcher,
      liveApiEnabled,
      params.toString(),
    );
    items.push(...page);
    if (page.length < limit) break;
    offset += limit;
  }
  return items.map(mapLiveIncident);
}

export async function loadLiveIncident(
  id: string,
  fetcher: Fetcher = fetch,
  liveApiEnabled = LIVE_API_ENABLED,
) {
  if (id.startsWith("INC-")) {
    throw new LiveApiError(
      "demo_id_rejected",
      "Live incident requests cannot use demonstration incident identifiers.",
    );
  }
  const session = await requireLiveSession(fetcher, liveApiEnabled);
  const incident = await liveBackendService.incident(
    id,
    session,
    fetcher,
    liveApiEnabled,
  );
  return mapLiveIncident(incident);
}

export async function loadLiveInvestigation(
  id: string,
  fetcher: Fetcher = fetch,
  liveApiEnabled = LIVE_API_ENABLED,
) {
  if (id.startsWith("INC-")) {
    throw new LiveApiError(
      "demo_id_rejected",
      "Live investigation requests cannot use demonstration incident identifiers.",
    );
  }
  const session = await requireLiveSession(fetcher, liveApiEnabled);
  return liveBackendService.investigation(id, session, fetcher, liveApiEnabled);
}

export async function loadLiveMetricsStatus(
  fetcher: Fetcher = fetch,
  liveApiEnabled = LIVE_API_ENABLED,
) {
  const session = await requireLiveSession(fetcher, liveApiEnabled);
  return liveBackendService.metricsStatus(session, fetcher, liveApiEnabled);
}

export async function loadLiveAnomalies(
  fetcher: Fetcher = fetch,
  liveApiEnabled = LIVE_API_ENABLED,
) {
  const session = await requireLiveSession(fetcher, liveApiEnabled);
  const payload = await liveBackendService.anomalies(
    session,
    fetcher,
    liveApiEnabled,
    "limit=500",
  );
  return {
    total: payload.total,
    items: payload.items.map(mapLiveAnomaly),
  };
}
