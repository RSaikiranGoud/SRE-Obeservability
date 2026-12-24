export type DataSourceState = "implemented_disabled" | "unconfigured" | "planned";

export type DataSourceCatalogueItem = {
  id: string;
  name: string;
  state: DataSourceState;
  detail: string;
};

export const DATA_SOURCE_CATALOGUE: DataSourceCatalogueItem[] = [
  {
    id: "prometheus",
    name: "Prometheus",
    state: "implemented_disabled",
    detail: "Server-owned catalogue and six-query proxy exist. Query flags stay disabled.",
  },
  {
    id: "thanos",
    name: "Thanos",
    state: "implemented_disabled",
    detail: "Uses the same catalogue through the backend. Activation stays disabled.",
  },
  {
    id: "alertmanager",
    name: "Alertmanager",
    state: "implemented_disabled",
    detail: "Read-only adapter is implemented. Query flag stays disabled.",
  },
  {
    id: "loki",
    name: "Loki",
    state: "implemented_disabled",
    detail: "Incident-scoped adapter is implemented. Query flag stays disabled.",
  },
  {
    id: "kubernetes",
    name: "Kubernetes",
    state: "implemented_disabled",
    detail: "Read-only inventory reuses the existing client. Query flag stays disabled.",
  },
  {
    id: "sqlserver",
    name: "SQL Server",
    state: "planned",
    detail: "No adapter is implemented. The source remains unconfigured.",
  },
  {
    id: "elasticsearch",
    name: "Elasticsearch",
    state: "planned",
    detail: "No adapter is implemented. The source remains unconfigured.",
  },
  {
    id: "kafka",
    name: "Kafka",
    state: "planned",
    detail: "No adapter is implemented. The source remains unconfigured.",
  },
];

export function dataSourceStateLabel(state: DataSourceState) {
  if (state === "implemented_disabled") return "Implemented, activation disabled";
  if (state === "planned") return "Planned";
  return "Unconfigured";
}

export function validateDataSourceEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    if (!["https:", "http:"].includes(url.protocol)) return "Enter a valid HTTP or HTTPS endpoint.";
    if (url.username || url.password) return "Endpoints must not include credentials.";
    return "";
  } catch {
    return "Enter a valid HTTP or HTTPS endpoint.";
  }
}

export function canRecordLocalDataSource(type: string) {
  return ["Prometheus", "Thanos", "Alertmanager", "Loki", "Kubernetes"].includes(type);
}
