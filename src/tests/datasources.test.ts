import { describe, expect, it, vi } from "vitest";
import {
  DATA_SOURCE_CATALOGUE,
  canRecordLocalDataSource,
  validateDataSourceEndpoint,
} from "../services/administration/datasources";
import { liveBackendService } from "../services/live/client";

describe("data source administration", () => {
  it("lists implemented and planned integrations without secrets", () => {
    expect(DATA_SOURCE_CATALOGUE.map((item) => item.id)).toEqual([
      "prometheus",
      "thanos",
      "alertmanager",
      "loki",
      "kubernetes",
      "tracing",
      "postgresql",
      "sqlserver",
      "elasticsearch",
      "kafka",
    ]);
    expect(DATA_SOURCE_CATALOGUE.filter((item) => item.state === "planned")).toHaveLength(0);
    expect(JSON.stringify(DATA_SOURCE_CATALOGUE)).not.toMatch(/password|token|secret/i);
    expect(JSON.stringify(DATA_SOURCE_CATALOGUE)).not.toMatch(/Query flags? stay disabled/i);
  });

  it("rejects credentialed endpoints and planned local records", () => {
    expect(validateDataSourceEndpoint("https://user:pass@prometheus.example")).toMatch(/credentials/);
    expect(validateDataSourceEndpoint("https://prometheus.example")).toBe("");
    expect(validateDataSourceEndpoint("sql.example:1433", "SQL Server")).toBe("");
    expect(validateDataSourceEndpoint("user:pass@sql.example", "SQL Server")).toMatch(/credentials/);
    expect(canRecordLocalDataSource("Kafka")).toBe(true);
    expect(canRecordLocalDataSource("Prometheus")).toBe(true);
    expect(canRecordLocalDataSource("PostgreSQL")).toBe(true);
    expect(canRecordLocalDataSource("Jaeger / Tempo")).toBe(true);
    expect(canRecordLocalDataSource("OpenTelemetry")).toBe(false);
  });

  it("loads the live catalogue only after an authorised session probe", async () => {
    const fetcher = vi.fn(async (path: string) => {
      if (path === "/api/sentinel/session") {
        return new Response(
          JSON.stringify({ authenticated: true, authorised: true, role: "Administrator" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (path === "/api/v1/datasources") {
        return new Response(
          JSON.stringify({
            items: [{ id: "sqlserver", configured: false, health: "unconfigured" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ detail: "not_found" }), { status: 404 });
    });
    const payload = (await liveBackendService.datasources(
      undefined,
      fetcher as unknown as typeof fetch,
      true,
    )) as { items: Array<{ id: string; health: string }> };
    expect(payload.items[0]?.health).toBe("unconfigured");
    expect(fetcher.mock.calls.map((call) => call[0])).toEqual([
      "/api/sentinel/session",
      "/api/v1/datasources",
    ]);
  });
});
