import type {
  Alert,
  Anomaly,
  Dashboard,
  DashboardPanel,
  DataSource,
  Evidence,
  Incident,
  IncidentEvent,
  User,
  Visualization,
} from "../../types";
export const demoTime = "2026-12-01T10:00:00Z";
export const visualizations: Visualization[] = [
  "Time series",
  "Area chart",
  "Bar chart",
  "Stacked bar",
  "Pie",
  "Donut",
  "Stat",
  "Gauge",
  "Bar gauge",
  "Table",
  "Heatmap",
  "Histogram",
  "Scatter plot",
  "State timeline",
  "Status history",
  "Treemap",
  "Topology",
  "Text",
];
export const metrics = [
  "node_cpu_seconds_total",
  "node_memory_MemAvailable_bytes",
  "node_memory_MemTotal_bytes",
  "container_memory_working_set_bytes",
  "kube_pod_container_status_restarts_total",
  "kube_pod_status_phase",
  "kube_node_status_condition",
  "http_requests_total",
  "http_request_duration_seconds_bucket",
  "kafka_consumergroup_lag",
  "elasticsearch_jvm_memory_used_bytes",
  "sqlserver_blocked_processes",
];
export const defaultQuery =
  "100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)";
export const makePanel = (
  id: string,
  title = "Node memory utilization",
  n = 0,
): DashboardPanel => ({
  id,
  title,
  description: "Production fleet · deterministic demonstration telemetry",
  query: defaultQuery,
  visualization: "Time series",
  x: (n % 2) * 6,
  y: Math.floor(n / 2) * 4,
  w: 6,
  h: 4,
  unit: "%",
  decimals: 1,
  threshold: 90,
  legend: true,
  source: "Prometheus / prod",
  transform: "None",
  link: "/explore",
});
const titles = [
  "Kubernetes Operations",
  "Kubernetes Capacity Planning",
  "Windows Server Fleet",
  "Linux Server Fleet",
  "SQL Server Performance",
  "PostgreSQL / CNPG",
  "SAP HANA",
  "Elasticsearch",
  "Kafka and KEDA",
  "Network Monitoring",
  "Storage Monitoring",
  "Application Performance",
  "API Availability",
  "Business KPIs",
];
const originalDashboards: Dashboard[] = titles.map((title, i) => ({
  id: `dash-${i + 1}`,
  title,
  description: [
    "Cluster health, workload performance and resource saturation.",
    "Capacity trends and headroom across the production estate.",
    "Availability, performance and actionable operational signals.",
  ][i % 3],
  folder:
    i < 2 || i === 7 || i === 8
      ? "Platform engineering"
      : i >= 4 && i <= 6
        ? "Database operations"
        : i > 10
          ? "Application services"
          : "Infrastructure",
  source: i === 4 || i === 7 ? "Thanos" : "Prometheus / prod",
  owner: i < 4 ? "Platform SRE" : i < 8 ? "Database team" : "Application team",
  tags: [
    i < 2 ? "kubernetes" : i < 8 ? "database" : "production",
    "production",
  ],
  status: i === 0 || i === 7 ? "Degraded" : "Healthy",
  modified: "01 Dec 2026, 09:42 UTC",
  panels: [
    "Node CPU utilization",
    "Node memory utilization",
    "Pod restart rate",
    "Request latency",
  ].map((t, n) => ({
    ...makePanel(`p-${n}`, t, n),
    query:
      n === 0
        ? '100 * (1 - avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m])))'
        : n === 2
          ? metrics[4]
          : defaultQuery,
  })),
  variables: [
    "Datacenter",
    "Cluster",
    "Namespace",
    "Instance",
    "Application",
    "Database",
  ].map((name) => ({
    name,
    values: [
      "All",
      name === "Cluster"
        ? "prod-eu-01"
        : name === "Instance"
          ? "worker-03"
          : "production",
    ],
    selected: ["All"],
    includeAll: true,
  })),
}));
function referencePanels(sql: boolean): DashboardPanel[] {
  const source = sql ? "Thanos" : "Prometheus / prod";
  const panel = (
    id: string,
    title: string,
    visualization: Visualization,
    x: number,
    y: number,
    w: number,
    h: number,
    props: Partial<DashboardPanel> = {},
  ): DashboardPanel => ({
    ...makePanel(id, title),
    visualization,
    x,
    y,
    w,
    h,
    source,
    ...props,
  });
  const stat = (
    id: string,
    title: string,
    x: number,
    unit: string,
    threshold = 1000,
    warning = 500,
  ) =>
    panel(id, title, "Stat", x, 0, 4, 3, {
      fixture: id,
      query: "",
      unit,
      decimals: 0,
      threshold,
      display: { warning },
    });
  return sql
    ? [
        stat("reporting-sql", "Reporting instances", 0, "instances"),
        stat("blocked-sql", "Blocked sessions", 4, "sessions", 8, 4),
        stat("total-sql", "Total SQL load", 8, "load units"),
        panel("sql-load", "Highest-load instances", "Bar chart", 0, 3, 5, 4, {
          fixture: "sql-load",
          query: "",
          unit: "load units",
          display: { horizontal: true, descending: true },
        }),
        panel("sql-trend", "Blocking over time", "Time series", 5, 3, 7, 4, {
          query: "sqlserver_blocked_processes",
          unit: "sessions",
          threshold: 8,
          display: { eventTime: "09:30" },
        }),
        panel("sql-table", "Instances to investigate", "Table", 0, 7, 12, 4, {
          fixture: "sql-table",
          query: "",
          link: "/explore?metric=sqlserver_blocked_processes",
        }),
      ]
    : [
        stat("ready-nodes", "Ready nodes", 0, "nodes"),
        stat(
          "unavailable-workloads",
          "Unavailable workloads",
          4,
          "workloads",
          4,
          1,
        ),
        stat(
          "window-restarts",
          "Restarts in selected window",
          8,
          "restarts",
          3,
          1,
        ),
        panel(
          "memory-capacity",
          "Peak node memory utilization",
          "Gauge",
          0,
          3,
          4,
          4,
          {
            fixture: "node-capacity",
            display: { min: 0, max: 100, warning: 75, peakOnly: true },
          },
        ),
        panel(
          "memory-ranking",
          "Memory utilization by node",
          "Bar gauge",
          4,
          3,
          8,
          4,
          {
            fixture: "node-capacity",
            display: { min: 0, max: 100, warning: 75, descending: true },
          },
        ),
        panel(
          "memory-trend",
          "Memory pressure over time",
          "Time series",
          0,
          7,
          12,
          4,
          { display: { eventTime: "09:42" }, link: "/incidents/INC-2041" },
        ),
        panel("workloads-table", "Affected workloads", "Table", 0, 11, 12, 4, {
          fixture: "workloads-table",
          query: "",
          link: "/incidents/INC-2041",
        }),
      ];
}
export const dashboards = originalDashboards.map((dashboard, index) => {
  if (index === 0 || index === 4)
    return { ...dashboard, panels: referencePanels(index === 4) };
  if (index === 12)
    return {
      ...dashboard,
      panels: [
        {
          ...makePanel("target-health", "Target reporting health"),
          visualization: "Donut" as const,
          fixture: "target-health",
          unit: "targets",
          decimals: 0,
          query: "",
        },
        {
          ...dashboard.panels[3],
          x: 6,
          y: 0,
          unit: "ms",
          query: "http_request_duration_seconds_bucket",
        },
      ],
    };
  return dashboard;
});

export function upgradeBundledDashboards(saved: Dashboard[]) {
  return saved.map((dashboard) => {
    const original = originalDashboards.find(
      (item) => item.id === dashboard.id,
    );
    const replacement = dashboards.find((item) => item.id === dashboard.id);
    return original &&
      replacement &&
      dashboard.modified === original.modified &&
      JSON.stringify(dashboard.panels) === JSON.stringify(original.panels)
      ? { ...dashboard, panels: replacement.panels }
      : dashboard;
  });
}
export const incidents: Incident[] = [
  {
    id: "INC-2041",
    title: "Memory pressure on worker-03",
    severity: "P1",
    status: "Investigating",
    owner: "Alex Morgan",
    started: "09:42 UTC",
    services: ["Elasticsearch", "Search API", "Product catalogue"],
    notes: [
      "09:48 UTC · Alex Morgan: Reviewing Elasticsearch heap and container limits.",
    ],
    resolution: "",
  },
  {
    id: "INC-2040",
    title: "Payments API latency regression",
    severity: "P2",
    status: "Acknowledged",
    owner: "Priya Shah",
    started: "09:36 UTC",
    services: ["Payments API"],
    notes: [],
    resolution: "",
  },
  {
    id: "INC-2039",
    title: "Metrics scrape gaps detected",
    severity: "P3",
    status: "Mitigated",
    owner: "Sam Wilson",
    started: "09:18 UTC",
    services: ["Edge collector"],
    notes: [],
    resolution: "",
  },
  {
    id: "INC-2038",
    title: "Kafka consumer lag above baseline",
    severity: "P2",
    status: "Identified",
    owner: "Platform SRE",
    started: "09:12 UTC",
    services: ["Event pipeline"],
    notes: [],
    resolution: "",
  },
];
export const alerts: Alert[] = [
  {
    id: "ALT-1024",
    name: "Node memory pressure",
    resource: "worker-03",
    severity: "Critical",
    environment: "Production",
    firstSeen: "09:42 UTC",
    duration: "18m",
    state: "Firing",
    owner: "Alex Morgan",
    incidentId: "INC-2041",
    value: "92.8%",
  },
  {
    id: "ALT-1023",
    name: "Elasticsearch container RSS high",
    resource: "elasticsearch-0",
    severity: "Critical",
    environment: "Production",
    firstSeen: "09:40 UTC",
    duration: "20m",
    state: "Firing",
    owner: "Platform SRE",
    incidentId: "INC-2041",
    value: "7.4 GiB",
  },
  {
    id: "ALT-1022",
    name: "Payments API p95 latency",
    resource: "payments-api",
    severity: "Warning",
    environment: "Production",
    firstSeen: "09:36 UTC",
    duration: "24m",
    state: "Firing",
    owner: "Priya Shah",
    incidentId: "INC-2040",
    value: "482 ms",
  },
  {
    id: "ALT-1021",
    name: "Pod restart rate increased",
    resource: "elasticsearch-0",
    severity: "Warning",
    environment: "Production",
    firstSeen: "09:44 UTC",
    duration: "16m",
    state: "Acknowledged",
    owner: "Alex Morgan",
    incidentId: "INC-2041",
    value: "3 restarts",
  },
  {
    id: "ALT-1020",
    name: "Scrape target unavailable",
    resource: "edge-collector-02",
    severity: "Info",
    environment: "Production",
    firstSeen: "09:18 UTC",
    duration: "42m",
    state: "Acknowledged",
    owner: "Sam Wilson",
    incidentId: "INC-2039",
    value: "2 gaps",
  },
  {
    id: "ALT-1019",
    name: "Kafka consumer lag",
    resource: "orders-consumer",
    severity: "Warning",
    environment: "Production",
    firstSeen: "09:12 UTC",
    duration: "48m",
    state: "Firing",
    owner: "Platform SRE",
    incidentId: "INC-2038",
    value: "12,480",
  },
  {
    id: "ALT-1018",
    name: "SQL Server blocking elevated",
    resource: "sql-prod-02",
    severity: "Warning",
    environment: "Staging",
    firstSeen: "09:30 UTC",
    duration: "30m",
    state: "Firing",
    owner: "Database team",
    incidentId: "",
    value: "8 sessions",
  },
];
export const events: IncidentEvent[] = [
  {
    time: "09:34",
    title: "Container RSS begins rising",
    detail:
      "Elasticsearch RSS increased 34% relative to the preceding baseline.",
    index: 56,
  },
  {
    time: "09:42",
    title: "Memory pressure detected",
    detail: "worker-03 memory utilization crossed the 90% critical threshold.",
    index: 60,
  },
  {
    time: "09:44",
    title: "Pod restarts observed",
    detail:
      "Three restarts correlated with node memory pressure. OOM cause is not confirmed.",
    index: 63,
  },
  {
    time: "09:48",
    title: "Investigation acknowledged",
    detail:
      "Alex Morgan started examining heap allocation and container limits.",
    index: 66,
  },
];
export const evidence: Evidence[] = [
  {
    id: "E-01",
    title: "Node available memory ↓ 22%",
    detail:
      "Available memory declined before the node pressure alert at 09:42 UTC.",
    metric: metrics[1],
  },
  {
    id: "E-02",
    title: "Container RSS ↑ 34%",
    detail:
      "Elasticsearch RSS rose from 5.5 GiB to 7.4 GiB beginning at 09:34 UTC.",
    metric: metrics[3],
  },
  {
    id: "E-03",
    title: "Restart count +3",
    detail: "Three restarts occurred after the memory threshold breach.",
    metric: metrics[4],
  },
];
export const anomalies: Anomaly[] = evidence.map((e, i) => ({
  id: e.id,
  metric: e.metric,
  resource: i === 0 ? "worker-03" : "elasticsearch-0",
  deviation: i === 0 ? "+22%" : i === 1 ? "+34%" : "+3",
  time: events[i].time,
}));
export const sources: DataSource[] = [
  {
    id: "ds-1",
    name: "Prometheus / prod",
    type: "Prometheus",
    endpoint: "https://prometheus.example.internal",
    auth: "Gateway managed",
    status: "Demo available",
    isDefault: true,
  },
  {
    id: "ds-2",
    name: "Thanos",
    type: "Thanos",
    endpoint: "https://thanos.example.internal",
    auth: "Gateway managed",
    status: "Demo available",
    isDefault: false,
  },
];
export const users: User[] = [
  {
    id: "u1",
    name: "Alex Morgan",
    email: "alex@example.test",
    role: "SRE",
    team: "Platform SRE",
    status: "Active",
  },
  {
    id: "u2",
    name: "Priya Shah",
    email: "priya@example.test",
    role: "Editor",
    team: "Application team",
    status: "Active",
  },
  {
    id: "u3",
    name: "Sam Wilson",
    email: "sam@example.test",
    role: "Administrator",
    team: "Platform SRE",
    status: "Active",
  },
];
