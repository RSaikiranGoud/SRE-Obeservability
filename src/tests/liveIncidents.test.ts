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
  loadLiveInvestigation,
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
    expect(view.recoveryStatus).toBe("Active");
    expect(view.correlation).toBeNull();
  });

  it("maps recovery observations and correlated incident identity without replacing IDs", () => {
    const relatedId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
    const view = mapLiveIncident(
      adaptIncident({
        ...incidentDetailFixture,
        clean_scans: 1,
        correlation: {
          group_id: INCIDENT_ID,
          primary_id: INCIDENT_ID,
          role: "primary",
          related_ids: [INCIDENT_ID, relatedId],
          reason: "shared_workload_identity",
          causation_claimed: false,
          confidence: 0.8,
          timeline: [
            {
              id: INCIDENT_ID,
              category: "pod_error",
              first_detected: 1800000000,
              last_detected: 1800000300,
              summary: "Memory growing",
            },
          ],
          operator_notification: "primary",
          correlated_at: 1800000300,
        },
      }),
    );
    expect(view.id).toBe(INCIDENT_ID);
    expect(view.recoveryStatus).toBe("Recovering after consecutive clean observations");
    expect(view.correlation?.primary_id).toBe(INCIDENT_ID);
    expect(view.correlation?.related_ids).toEqual([INCIDENT_ID, relatedId]);
  });

  it("loads successful live incidents and anomalies from mocked HTTP", async () => {
    const fetcher = liveFetcher({
      "/api/sentinel/session": { body: authorisedSession },
      "/api/v1/incidents?status=open&limit=500&offset=0": { body: { items: [incidentFixture] } },
      [`/api/v1/incidents/${INCIDENT_ID}`]: { body: incidentDetailFixture },
      "/api/v1/anomalies?limit=500": { body: { items: [anomalyFixture], total: 1 } },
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
      "/api/v1/incidents?status=retired&limit=500&offset=0": { body: { items: [retired] } },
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
          "/api/v1/incidents?status=open&limit=500&offset=0": { body: { items: [{ id: "INC-2041" }] } },
        }),
        true,
      ),
    ).rejects.toBeInstanceOf(ContractError);
    await expect(
      loadLiveIncidents(
        "open",
        liveFetcher({
          "/api/sentinel/session": { body: authorisedSession },
          "/api/v1/incidents?status=open&limit=500&offset=0": {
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
    await expect(loadLiveInvestigation("INC-2041", fetch, true)).rejects.toMatchObject({
      code: "demo_id_rejected",
    });
  });

  it("pages through the backend incident list until a short page", async () => {
    const first = { ...incidentFixture, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" };
    const second = { ...incidentFixture, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };
    const fetcher = liveFetcher({
      "/api/sentinel/session": { body: authorisedSession },
      "/api/v1/incidents?status=open&limit=500&offset=0": {
        body: { items: Array.from({ length: 500 }, (_, index) => ({
          ...incidentFixture,
          id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(index).padStart(12, "0")}`,
        })) },
      },
      "/api/v1/incidents?status=open&limit=500&offset=500": {
        body: { items: [second] },
      },
    });
    const items = await loadLiveIncidents("open", fetcher, true);
    expect(items).toHaveLength(501);
    expect(items[0]?.id).toBe("aaaaaaaa-aaaa-4aaa-8aaa-000000000000");
    expect(items[500]?.id).toBe(second.id);
  });

  it("fails closed while live API access remains disabled", async () => {
    await expect(loadLiveIncidents("open")).rejects.toMatchObject({
      code: "live_api_disabled",
    });
  });
});
