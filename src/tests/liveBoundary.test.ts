import { describe, expect, it, vi } from "vitest";
import { LiveApiError } from "../services/backend/errors";
import { incidentFixture } from "../services/backend/fixtures";
import { liveBackendService, liveRequest } from "../services/live/client";
import {
  currentLiveSession,
  evaluateLiveAccess,
  LIVE_API_ENABLED,
} from "../services/live/access";
import {
  activeServiceMode,
  demoServices,
  liveServices,
} from "../services/boundary";
import { intelligenceService } from "../services/mock";

const authorisedSession = {
  authenticated: true,
  authorised: true,
  role: "Operator",
  source: "gateway" as const,
};

describe("demo and live service boundary", () => {
  it("keeps the console in demo mode and live API disabled", () => {
    expect(LIVE_API_ENABLED).toBe(false);
    expect(activeServiceMode()).toBe("demo");
    expect(demoServices().intelligenceService).toBe(intelligenceService);
    expect(() => liveServices()).toThrow(/disabled/);
  });

  it("does not treat demonstration administration users as a live session", () => {
    expect(currentLiveSession()).toEqual({
      authenticated: false,
      authorised: false,
      role: null,
      source: "none",
    });
    expect(
      evaluateLiveAccess(
        {
          authenticated: true,
          authorised: true,
          role: "Administrator",
          source: "demo-administration",
        },
        true,
      ),
    ).toEqual({ allowed: false, reason: "demo_identity_not_sufficient" });
  });

  it("requires authentication and authorisation before live access", () => {
    expect(evaluateLiveAccess(authorisedSession, true)).toEqual({ allowed: true });
    expect(
      evaluateLiveAccess(
        { ...authorisedSession, authenticated: false },
        true,
      ),
    ).toEqual({ allowed: false, reason: "unauthenticated" });
    expect(
      evaluateLiveAccess({ ...authorisedSession, role: "Viewer" }, true),
    ).toEqual({ allowed: true });
    expect(
      evaluateLiveAccess({ ...authorisedSession, role: "Editor" }, true),
    ).toEqual({ allowed: false, reason: "unauthorised" });
  });

  it("fails closed without falling back to simulated incidents", async () => {
    await expect(liveBackendService.incidents()).rejects.toMatchObject({
      code: "live_api_disabled",
    });
    const fetcher = vi.fn();
    await expect(
      liveRequest("/api/v1/incidents", {}, authorisedSession, fetcher, false),
    ).rejects.toBeInstanceOf(LiveApiError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not send a backend bearer token from the browser client", async () => {
    const fetcher = vi.fn(async (_path: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("Authorization")).toBeNull();
      return new Response(JSON.stringify({ items: [incidentFixture] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const items = await liveRequest(
      "/api/v1/incidents",
      { headers: { Authorization: "Bearer browser-token" } },
      authorisedSession,
      fetcher as unknown as typeof fetch,
      true,
    );
    expect(items).toEqual({ items: [incidentFixture] });
  });

  it("rejects paths outside the live API allowlist", async () => {
    const fetcher = vi.fn();
    await expect(
      liveRequest(
        "/api/v1/query?query=up",
        {},
        authorisedSession,
        fetcher as unknown as typeof fetch,
        true,
      ),
    ).rejects.toMatchObject({ code: "path_not_allowlisted" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("does not convert a contract failure into simulated incidents", async () => {
    const fetcher = vi.fn(async () => {
      return new Response(JSON.stringify({ items: [{ id: "INC-2041" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    await expect(
      liveBackendService.incidents(
        authorisedSession,
        fetcher as unknown as typeof fetch,
        true,
      ),
    ).rejects.toMatchObject({ name: "ContractError" });
  });

  it("surfaces live failures instead of mock payloads", async () => {
    const fetcher = vi.fn(async () => {
      return new Response(JSON.stringify({ detail: "invalid_credentials" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    });
    await expect(
      liveRequest(
        "/api/v1/incidents",
        {},
        authorisedSession,
        fetcher as unknown as typeof fetch,
        true,
      ),
    ).rejects.toMatchObject({ code: "invalid_credentials", status: 401 });
  });

  it("loads live intelligence only after an authorised session probe", async () => {
    const fetcher = vi.fn(async (path: string) => {
      if (path === "/api/sentinel/session") {
        return new Response(
          JSON.stringify({
            authenticated: true,
            authorised: true,
            role: "Administrator",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (path === "/api/v1/intelligence") {
        return new Response(
          JSON.stringify({
            kafka: { configured: true, health: "ok", snapshot: { brokers_online: 3 } },
            postgresql: { configured: false },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ detail: "not_found" }), { status: 404 });
    });
    const payload = (await liveBackendService.intelligence(
      undefined,
      fetcher as unknown as typeof fetch,
      true,
    )) as { kafka: { configured: boolean } };
    expect(payload.kafka.configured).toBe(true);
    expect(fetcher.mock.calls.map((call) => call[0])).toEqual([
      "/api/sentinel/session",
      "/api/v1/intelligence",
    ]);
  });
});
