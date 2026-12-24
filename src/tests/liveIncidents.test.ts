import { describe, expect, it, vi } from "vitest";
import { ContractError, LiveApiError } from "../services/backend/errors";
import {
  anomalyFixture,
  incidentDetailFixture,
  incidentFixture,
  INCIDENT_ID,
} from "../services/backend/fixtures";
import {
  loadLiveAnomalies,
  loadLiveIncident,
  loadLiveIncidents,
} from "../services/incidents/live";
import { adaptIncident } from "../services/backend/adapters";
import { mapLiveIncident } from "../services/incidents/mapping";
import { LIVE_API_ENABLED } from "../services/live/access";
import { SERVICE_MODE } from "../services/boundary";

const authorisedSession = {
  authenticated: true,
  authorised: true,
  role: "Operator",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function liveFetcher(
  handlers: Record<string, { body: unknown; status?: number }>,
) {
  return vi.fn(async (path: string) => {
    const handler = handlers[path];
    if (!handler) return jsonResponse({ detail: "not_found" }, 404);
    return jsonResponse(handler.body, handler.status ?? 200);
  }) as unknown as typeof fetch;
}

describe("live incident and anomaly services", () => {
  it("keeps default configuration in demo mode with live API disabled", () => {
    expect(SERVICE_MODE).toBe("demo");
    expect(LIVE_API_ENABLED).toBe(false);
  });

  it("preserves backend UUIDs, lifecycle, timestamps, severity and evidence", () => {
    const view = mapLiveIncident(adaptIncident(incidentDetailFixture));
    expect(view.id).toBe(INCIDENT_ID);
    expect(view.status).toBe("open");
    expect(view.backendSeverity).toBe("warning");
    expect(view.firstDetected).toBe(1800000000);
    expect(view.evidenceRefs).toEqual(["evidence.recent.latest"]);
    expect(view.executedActions).toEqual([]);
  });

  it("loads successful live incidents and anomalies from mocked HTTP", async () => {
    const fetcher = liveFetcher({
      "/api/sentinel/session": { body: authorisedSession },
      "/api/v1/incidents?status=open": { body: { items: [incidentFixture] } },
      [`/api/v1/incidents/${INCIDENT_ID}`]: { body: incidentDetailFixture },
      "/api/v1/anomalies": { body: { items: [anomalyFixture], total: 1 } },
    });
    await expect(loadLiveIncidents("open", fetcher, true)).resolves.toMatchObject([
      { id: INCIDENT_ID, status: "open" },
    ]);
    await expect(loadLiveIncident(INCIDENT_ID, fetcher, true)).resolves.toMatchObject({
      id: INCIDENT_ID,
      history: incidentDetailFixture.history,
    });
    await expect(loadLiveAnomalies(fetcher, true)).resolves.toMatchObject({
      total: 1,
      items: [{ fingerprint: "abc123", category: "memory_growth" }],
    });
  });

  it("preserves retired lifecycle state from the existing status filter", async () => {
    const retired = {
      ...incidentFixture,
      status: "retired",
      retired_at: 1800000400,
    };
    const fetcher = liveFetcher({
      "/api/sentinel/session": { body: authorisedSession },
      "/api/v1/incidents?status=retired": { body: { items: [retired] } },
    });
    await expect(loadLiveIncidents("retired", fetcher, true)).resolves.toMatchObject([
      { id: INCIDENT_ID, status: "retired", retiredAt: 1800000400 },
    ]);
  });

  it("rejects unauthenticated live access without mock fallback", async () => {
    const fetcher = liveFetcher({
      "/api/sentinel/session": {
        body: {
          authenticated: false,
          authorised: false,
          role: null,
        },
      },
    });
    await expect(loadLiveIncidents("open", fetcher, true)).rejects.toMatchObject({
      code: "unauthenticated",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("surfaces invalid credentials and forbidden session responses", async () => {
    await expect(
      loadLiveIncidents(
        "open",
        liveFetcher({
          "/api/sentinel/session": { body: { detail: "unauthenticated" }, status: 401 },
        }),
        true,
      ),
    ).rejects.toMatchObject({ code: "unauthenticated", status: 401 });
    await expect(
      loadLiveIncidents(
        "open",
        liveFetcher({
          "/api/sentinel/session": { body: { detail: "unauthorised" }, status: 403 },
        }),
        true,
      ),
    ).rejects.toMatchObject({ code: "unauthorised", status: 403 });
  });

  it("rejects malformed incident payloads and backend failures", async () => {
    await expect(
      loadLiveIncidents(
        "open",
        liveFetcher({
          "/api/sentinel/session": { body: authorisedSession },
          "/api/v1/incidents?status=open": { body: { items: [{ id: "INC-2041" }] } },
        }),
        true,
      ),
    ).rejects.toBeInstanceOf(ContractError);
    await expect(
      loadLiveIncidents(
        "open",
        liveFetcher({
          "/api/sentinel/session": { body: authorisedSession },
          "/api/v1/incidents?status=open": {
            body: { detail: "database_unavailable" },
            status: 503,
          },
        }),
        true,
      ),
    ).rejects.toMatchObject({ status: 503 });
  });

  it("does not treat demonstration incident IDs as live identifiers", async () => {
    await expect(loadLiveIncident("INC-2041", fetch, true)).rejects.toBeInstanceOf(
      LiveApiError,
    );
  });

  it("fails closed while live API access remains disabled", async () => {
    await expect(loadLiveIncidents("open")).rejects.toMatchObject({
      code: "live_api_disabled",
    });
  });
});
