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
      "opentelemetry",
      "postgresql",
      "sqlserver",
      "elasticsearch",
      "kafka",
    ]);
    expect(DATA_SOURCE_CATALOGUE.filter((item) => item.state === "planned")).toHaveLength(1);
    expect(JSON.stringify(DATA_SOURCE_CATALOGUE)).not.toMatch(/password|token|secret/i);
  });

  it("rejects credentialed endpoints and planned local records", () => {
    expect(validateDataSourceEndpoint("https://user:pass@prometheus.example")).toMatch(/credentials/);
    expect(validateDataSourceEndpoint("https://prometheus.example")).toBe("");
    expect(canRecordLocalDataSource("Kafka")).toBe(false);
    expect(canRecordLocalDataSource("Prometheus")).toBe(true);
  });
});
