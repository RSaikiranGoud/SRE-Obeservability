import { describe, expect, it } from "vitest";
import { liveRequest } from "../services/live/client";

describe("browser secret boundary", () => {
  it("does not attach a backend bearer token on live requests", async () => {
    const session = {
      authenticated: true,
      authorised: true,
      role: "Operator",
      source: "gateway" as const,
    };
    const fetcher = async (_path: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      expect(headers.get("Authorization")).toBeNull();
      expect([...headers.keys()].map((key) => key.toLowerCase())).not.toContain(
        "authorization",
      );
      return new Response(JSON.stringify({ status: "alive", version: "0.2.1", mode: "read_only" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };
    await liveRequest(
      "/api/sentinel/health",
      { headers: { Authorization: "Bearer browser-token" } },
      session,
      fetcher as unknown as typeof fetch,
      true,
    );
  });
});
