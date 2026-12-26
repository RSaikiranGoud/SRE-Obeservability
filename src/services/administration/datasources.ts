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
    detail: "Server-owned catalogue queries run through the live backend. Credentials stay server-side.",
  },
  {
    id: "thanos",
    name: "Thanos",
    state: "implemented_disabled",
    detail: "Uses the same catalogue through the backend. Remains unconfigured until an endpoint is authorised.",
  },
  {
    id: "alertmanager",
    name: "Alertmanager",
    state: "implemented_disabled",
    detail: "Read-only adapter is implemented. Credentials stay server-side.",
  },
  {
    id: "loki",
    name: "Loki",
    state: "implemented_disabled",
    detail: "Incident-scoped adapter is implemented. Credentials stay server-side.",
  },
  {
    id: "kubernetes",
    name: "Kubernetes",
    state: "implemented_disabled",
    detail: "Read-only inventory reuses the existing client. Credentials stay server-side.",
  },
  {
    id: "tracing",
    name: "Jaeger / Tempo",
    state: "implemented_disabled",
    detail: "Read-only trace queries stay disabled until SENTINEL_TRACING_URL is authorised. Sentinel does not store traces.",
  },
  {
    id: "postgresql",
    name: "PostgreSQL",
    state: "implemented_disabled",
    detail: "Read-only availability, sessions, blocking, replication, WAL and autovacuum collection is implemented. Activation stays server-side.",
  },
  {
    id: "sqlserver",
    name: "SQL Server",
    state: "implemented_disabled",
    detail: "Read-only blocking, deadlock, wait, capacity and availability collection is implemented. Activation stays server-side.",
  },
  {
    id: "elasticsearch",
    name: "Elasticsearch",
    state: "implemented_disabled",
    detail: "Read-only cluster, shard, JVM, disk and thread-pool collection is implemented. Activation stays server-side.",
  },
  {
    id: "kafka",
    name: "Kafka",
    state: "implemented_disabled",
    detail: "Read-only broker, consumer-lag and partition collection is implemented. Activation stays server-side.",
  },
];

export const DASHBOARD_TEMPLATES: Record<string, string> = {
  Prometheus: "dash-1",
  "SQL Server": "dash-5",
  Elasticsearch: "dash-8",
  Kafka: "dash-9",
  PostgreSQL: "dash-6",
};

export function dataSourceStateLabel(state: DataSourceState) {
  if (state === "implemented_disabled") return "Supported adapter";
  if (state === "planned") return "Planned";
  return "Unconfigured";
}

export function validateDataSourceEndpoint(endpoint: string, type = "Prometheus") {
  if (type === "SQL Server" || type === "Kafka") {
    if (!endpoint.trim()) return "Enter a host without credentials.";
    if (endpoint.includes("@") || /password|pwd|secret/i.test(endpoint)) {
      return "Endpoints must not include credentials.";
    }
    return "";
  }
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
  return ["Prometheus", "Thanos", "Alertmanager", "Loki", "Kubernetes", "SQL Server", "PostgreSQL", "Elasticsearch", "Kafka", "Jaeger / Tempo"].includes(type);
}
