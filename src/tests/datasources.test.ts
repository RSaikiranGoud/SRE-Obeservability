import { describe, expect, it } from "vitest";
import {
  DATA_SOURCE_CATALOGUE,
  canRecordLocalDataSource,
  validateDataSourceEndpoint,
} from "../services/administration/datasources";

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
});
