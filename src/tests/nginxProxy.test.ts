import { describe, expect, it } from "vitest";
import { isAllowlistedLiveRequest } from "../services/live/allowlist";

describe("live API allowlist", () => {
  it("allowlists only documented live API paths", () => {
    expect(isAllowlistedLiveRequest("/api/sentinel/health")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/sentinel/session")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/incidents")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/incidents?status=open")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/incidents?status=retired")).toBe(true);
    expect(
      isAllowlistedLiveRequest(
        "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/investigation",
      ),
    ).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/analysis/run", "POST")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/investigation/models")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/datasources")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/intelligence")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/intelligence/fixtures")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/datasources/sqlserver/test", "POST")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/detectors/shadow")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/telemetry/catalogue")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/alerts")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/inventory?scope=incident&namespace=demo&name=api")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/clusters")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/incidents?cluster=prod-a&environment=prod")).toBe(true);
    expect(
      isAllowlistedLiveRequest(
        "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/logs",
      ),
    ).toBe(true);
    expect(
      isAllowlistedLiveRequest(
        "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/investigate",
        "POST",
      ),
    ).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/query?query=up")).toBe(false);
    expect(isAllowlistedLiveRequest("/api/v1/incidents?status=Investigating")).toBe(
      false,
    );
    expect(isAllowlistedLiveRequest("/health")).toBe(false);
    expect(isAllowlistedLiveRequest("/api/v1/analysis/run", "GET")).toBe(false);
    expect(isAllowlistedLiveRequest("/api/v1/copilot/models")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/copilot/conversations", "POST")).toBe(true);
    expect(
      isAllowlistedLiveRequest(
        "/api/v1/copilot/conversations/3fa85f64-5717-4562-b3fc-2c963f66afa6/messages",
        "POST",
      ),
    ).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/integrations/jira")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/integrations/jira/projects")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/integrations/jira/issue-types")).toBe(true);
    expect(
      isAllowlistedLiveRequest(
        "/api/v1/incidents/3fa85f64-5717-4562-b3fc-2c963f66afa6/jira/create",
        "POST",
      ),
    ).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/copilot/query?q=up")).toBe(false);
  });
});
