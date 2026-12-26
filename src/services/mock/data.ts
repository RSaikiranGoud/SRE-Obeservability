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
  "pg_stat_activity_count",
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
  y: Math.floor(n / 2) * 6,
  w: 6,
  h: 6,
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
    panel(id, title, "Stat", x, 0, 4, 2, {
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
        panel("sql-load", "Highest-load instances", "Bar chart", 0, 2, 5, 2, {
          fixture: "sql-load",
          query: "",
          unit: "load units",
          display: { horizontal: true, descending: true },
        }),
        panel("sql-trend", "Blocking over time", "Time series", 5, 2, 7, 4, {
          query: "sqlserver_blocked_processes",
          unit: "sessions",
          threshold: 8,
          display: { eventTime: "09:30" },
        }),
        panel("sql-table", "Instances to investigate", "Table", 0, 6, 12, 4, {
          fixture: "sql-table",
          query: "",
          link: "/explore?metric=sqlserver_blocked_processes",
        }),
      ]
    : [
        { ...stat("ready-nodes", "Ready nodes", 0, "nodes"), w: 3 },
        {
          ...stat("running-pods", "Running pods", 3, "pods"),
          w: 3,
        },
        {
          ...stat(
            "unavailable-workloads",
            "Unavailable workloads",
            6,
            "workloads",
            4,
            1,
          ),
          w: 3,
        },
        {
          ...stat(
            "window-restarts",
            "Restarts in selected window",
            9,
            "restarts",
            3,
            1,
          ),
          w: 3,
        },
        panel(
          "memory-capacity",
          "Peak node memory utilization",
          "Gauge",
          0,
          2,
          4,
          3,
          {
            fixture: "node-capacity",
            display: { min: 0, max: 100, warning: 75, peakOnly: true },
          },
        ),
        panel("cpu-ranking", "CPU utilization by node", "Bar gauge", 4, 2, 4, 3, {
          fixture: "node-cpu",
          unit: "%",
          display: { min: 0, max: 100, warning: 75, descending: true },
        }),
        panel(
          "disk-ranking",
          "Filesystem utilization by node",
          "Bar gauge",
          8,
          2,
          4,
          3,
          {
            fixture: "node-disk",
            unit: "%",
            display: { min: 0, max: 100, warning: 80, descending: true },
          },
        ),
        panel(
          "memory-trend",
          "Memory pressure over time",
          "Time series",
          0,
          5,
          6,
          6,
          { display: { eventTime: "09:42" }, link: "/incidents/INC-2041" },
        ),
        panel("cpu-trend", "CPU utilization over time", "Time series", 6, 5, 6, 6, {
          unit: "%",
          query: '100 * (1 - avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m])))',
        }),
        panel(
          "network-trend",
          "Network throughput over time",
          "Time series",
          0,
          11,
          6,
          5,
          {
            unit: "B/s",
            query:
              "sum by (instance) (rate(node_network_receive_bytes_total[5m]) + rate(node_network_transmit_bytes_total[5m]))",
          },
        ),
        panel(
          "disk-trend",
          "Filesystem utilization over time",
          "Time series",
          6,
          11,
          6,
          5,
          {
            unit: "%",
            query:
              "100 * (1 - node_filesystem_avail_bytes / node_filesystem_size_bytes)",
          },
        ),
        panel("restarts-table", "Container restarts by pod", "Table", 0, 16, 12, 4, {
          fixture: "workloads-table",
          query: "",
          unit: "restarts",
          decimals: 0,
          link: "/incidents/INC-2041",
        }),
      ];
}
function platformPanels(
  kind: "postgres" | "elasticsearch" | "kafka",
): DashboardPanel[] {
  const source = kind === "elasticsearch" ? "Thanos" : "Prometheus / prod";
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
    panel(id, title, "Stat", x, 0, 4, 2, {
      fixture: id,
      query: "",
      unit,
      decimals: 0,
      threshold,
      display: { warning },
    });
  if (kind === "postgres")
    return [
      stat("pg-available", "Available databases", 0, "databases"),
      stat("pg-connections", "Active sessions", 4, "sessions", 100, 80),
      stat("pg-blocked", "Blocked sessions", 8, "sessions", 4, 1),
      panel("pg-blocking", "Blocking by database", "Bar chart", 0, 2, 5, 4, {
        fixture: "pg-blocking",
        query: "",
        unit: "sessions",
        display: { horizontal: true, descending: true },
      }),
      panel("pg-trend", "Active sessions over time", "Time series", 5, 2, 7, 4, {
        query: "pg_stat_activity_count",
        unit: "sessions",
        threshold: 80,
      }),
      panel("postgres-table", "Databases to investigate", "Table", 0, 6, 12, 4, {
        fixture: "postgres-table",
        query: "",
        link: "/explore?metric=pg_stat_activity_count",
      }),
    ];
  if (kind === "elasticsearch")
    return [
      stat("es-health", "Cluster health", 0, "status"),
      stat("es-unassigned", "Unassigned shards", 4, "shards", 1, 1),
      stat("es-jvm", "JVM heap used", 8, "%", 85, 75),
      panel("es-nodes", "JVM heap by node", "Bar gauge", 0, 2, 5, 4, {
        fixture: "es-nodes",
        query: "",
        unit: "%",
        display: { min: 0, max: 100, warning: 75, descending: true },
      }),
      panel("es-trend", "JVM memory over time", "Time series", 5, 2, 7, 4, {
        query: "elasticsearch_jvm_memory_used_bytes",
        unit: "%",
        threshold: 85,
      }),
      panel("elasticsearch-table", "Nodes to investigate", "Table", 0, 6, 12, 4, {
        fixture: "elasticsearch-table",
        query: "",
        link: "/explore?metric=elasticsearch_jvm_memory_used_bytes",
      }),
    ];
  return [
    stat("kafka-brokers", "Available brokers", 0, "brokers"),
    stat("kafka-lag", "Consumer lag", 4, "messages", 10000, 1000),
    stat("kafka-offline", "Offline partitions", 8, "partitions", 1, 1),
    panel("kafka-groups", "Lag by consumer group", "Bar chart", 0, 2, 5, 4, {
      fixture: "kafka-groups",
      query: "",
      unit: "messages",
      display: { horizontal: true, descending: true },
    }),
    panel("kafka-trend", "Consumer lag over time", "Time series", 5, 2, 7, 4, {
      query: "kafka_consumergroup_lag",
      unit: "messages",
      threshold: 10000,
    }),
    panel("kafka-table", "Groups to investigate", "Table", 0, 6, 12, 4, {
      fixture: "kafka-table",
      query: "",
      link: "/explore?metric=kafka_consumergroup_lag",
    }),
  ];
}
const bundledDashboards = originalDashboards.map((dashboard, index) => {
  if (index === 0 || index === 4)
    return { ...dashboard, panels: referencePanels(index === 4) };
  if (index === 5) return { ...dashboard, panels: platformPanels("postgres") };
  if (index === 7)
    return {
      ...dashboard,
      title: "Elasticsearch / OpenSearch",
      description:
        "Demonstration panels use Elasticsearch naming. The lab search platform is OpenSearch.",
      panels: platformPanels("elasticsearch"),
    };
  if (index === 8) return { ...dashboard, panels: platformPanels("kafka") };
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
const groupStat = (
  id: string,
  title: string,
  x: number,
  unit: string,
  decimals = 0,
): DashboardPanel => ({
  ...makePanel(id, title),
  visualization: "Stat",
  x,
  y: 0,
  w: 4,
  h: 2,
  fixture: id,
  query: "",
  unit,
  decimals,
  threshold: 1000,
});
const groupChart = (
  id: string,
  title: string,
  visualization: Visualization,
  unit: string,
  max: number,
): DashboardPanel => ({
  ...makePanel(id, title),
  visualization,
  x: 0,
  y: 2,
  w: 12,
  h: 2,
  fixture: id,
  query: "",
  unit,
  decimals: 1,
  display: { horizontal: true, descending: true, max },
});
const groupDashboard = (
  id: string,
  title: string,
  description: string,
  groupId: string,
  folder: string,
  owner: string,
  tags: string[],
  panels: DashboardPanel[],
  technologyTeam?: Dashboard["technologyTeam"],
): Dashboard => ({
  id,
  title,
  description,
  folder,
  source: "Prometheus / prod",
  owner,
  tags,
  status: "Healthy",
  modified: "01 Dec 2026, 09:42 UTC",
  panels,
  variables: [],
  groupId,
  technologyTeam,
});
const groupDashboards: Dashboard[] = [
  groupDashboard(
    "dash-15",
    "Technology Budget Overview",
    "Demonstration view of technology budget, spend and remaining funds.",
    "budget-monitoring",
    "Platform engineering",
    "IT Heads",
    ["budget", "technology"],
    [
      groupStat("budget-total", "Annual budget", 0, "£m", 1),
      groupStat("budget-spend", "Spend to date", 4, "£m", 1),
      groupStat("budget-remaining", "Remaining", 8, "£m", 1),
      groupChart("budget-domains", "Spend by domain", "Bar chart", "£m", 4),
    ],
    "IT Heads",
  ),
  groupDashboard(
    "dash-16",
    "Project Delivery",
    "Demonstration view of active projects, delivery risk and milestone progress.",
    "project-governance",
    "Platform engineering",
    "IT Heads",
    ["projects", "governance"],
    [
      groupStat("projects-active", "Active projects", 0, "projects"),
      groupStat("projects-risk", "At risk", 4, "projects"),
      groupStat("projects-ontrack", "On track", 8, "projects"),
      groupChart("projects-delivery", "Milestone progress", "Bar gauge", "%", 100),
    ],
    "IT Heads",
  ),
  groupDashboard(
    "dash-17",
    "Vendor Performance",
    "Demonstration view of supplier coverage, SLA breaches and upcoming renewals.",
    "vendor-management",
    "Infrastructure",
    "IT Heads",
    ["vendors", "suppliers"],
    [
      groupStat("vendors-active", "Active suppliers", 0, "suppliers"),
      groupStat("vendors-sla", "SLA breaches", 4, "breaches"),
      groupStat("vendors-renewals", "Renewals in 90 days", 8, "contracts"),
      groupChart("vendors-score", "Supplier score", "Bar chart", "score", 100),
    ],
    "IT Heads",
  ),
  groupDashboard(
    "dash-18",
    "CMDB Inventory",
    "Demonstration view of configuration items, stale records and ownership gaps.",
    "it-inventory",
    "Infrastructure",
    "Platform SRE",
    ["cmdb", "inventory"],
    [
      groupStat("cmdb-items", "Configuration items", 0, "items"),
      groupStat("cmdb-stale", "Stale records", 4, "items"),
      groupStat("cmdb-unowned", "Unowned items", 8, "items"),
      groupChart("cmdb-classes", "Items by class", "Bar chart", "items", 500),
    ],
    "Infra & Security",
  ),
  groupDashboard(
    "dash-19",
    "Asset Lifecycle",
    "Demonstration view of tracked assets, refresh demand and lifecycle state.",
    "it-asset-management",
    "Infrastructure",
    "Platform SRE",
    ["assets", "lifecycle"],
    [
      groupStat("assets-total", "Tracked assets", 0, "assets"),
      groupStat("assets-due", "Refresh due", 4, "assets"),
      groupStat("assets-spare", "Spare stock", 8, "assets"),
      groupChart("assets-lifecycle", "Assets by state", "Bar chart", "assets", 900),
    ],
    "Infra & Security",
  ),
  groupDashboard(
    "dash-20",
    "CAB Queue",
    "Demonstration view of pending, approved and rejected change reviews.",
    "cab-approvals",
    "Platform engineering",
    "Platform SRE",
    ["cab", "change"],
    [
      groupStat("cab-pending", "Pending changes", 0, "changes"),
      groupStat("cab-approved", "Approved this week", 4, "changes"),
      groupStat("cab-rejected", "Rejected", 8, "changes"),
      groupChart("cab-queue", "Queue by change type", "Bar chart", "changes", 5),
    ],
    "IT Operations",
  ),
  groupDashboard(
    "dash-21",
    "Audit Controls",
    "Demonstration view of control coverage, open findings and evidence readiness.",
    "it-audit",
    "Infrastructure",
    "IT Heads",
    ["audit", "compliance"],
    [
      groupStat("audit-controls", "Controls in scope", 0, "controls"),
      groupStat("audit-open", "Open findings", 4, "findings"),
      groupStat("audit-evidence", "Evidence packs ready", 8, "packs"),
      groupChart("audit-status", "Control status", "Bar chart", "controls", 60),
    ],
    "IT Heads",
  ),
  groupDashboard(
    "dash-22",
    "Operations Scorecard",
    "Demonstration view of service delivery, availability and completed change.",
    "operational-reporting",
    "Application services",
    "Application team",
    ["operations", "reporting"],
    [
      groupStat("ops-incidents", "Open incidents", 0, "incidents"),
      groupStat("ops-availability", "Service availability", 4, "%", 2),
      groupStat("ops-changes", "Completed changes", 8, "changes"),
      groupChart("ops-delivery", "Availability by service", "Bar gauge", "%", 100),
    ],
  ),
  groupDashboard(
    "dash-23",
    "Business Plan Tracker",
    "Demonstration view of funded initiatives, deferred work and plan progress.",
    "business-planning",
    "Application services",
    "Application team",
    ["planning", "business"],
    [
      groupStat("plan-initiatives", "Plan initiatives", 0, "initiatives"),
      groupStat("plan-funded", "Funded", 4, "initiatives"),
      groupStat("plan-deferred", "Deferred", 8, "initiatives"),
      groupChart("plan-progress", "Initiative progress", "Bar gauge", "%", 100),
    ],
  ),
];
const platformHealthDashboard: Dashboard = {
  id: "dash-24",
  title: "Sentinel platform health",
  description:
    "Monitoring coverage, scrape health and Kubernetes capacity for the Sentinel estate.",
  folder: "Platform engineering",
  source: "Prometheus / prod",
  owner: "Platform SRE",
  tags: ["sentinel", "monitoring", "production"],
  status: "Healthy",
  modified: "01 Dec 2026, 09:42 UTC",
  groupId: "system-metrics",
  technologyTeam: "IT Operations",
  panels: [
    {
      ...makePanel("scrape-health", "Healthy scrape targets"),
      visualization: "Stat",
      x: 0,
      y: 0,
      w: 3,
      h: 2,
      fixture: "scrape-health",
      query: "",
      unit: "%",
      decimals: 1,
      threshold: 95,
      display: { warning: 99, lowerIsWorse: true, min: 0, max: 100 },
    },
    {
      ...makePanel("ready-nodes", "Ready nodes"),
      visualization: "Stat",
      x: 3,
      y: 0,
      w: 3,
      h: 2,
      fixture: "ready-nodes",
      query: "",
      unit: "nodes",
      decimals: 0,
    },
    {
      ...makePanel("pending-pods", "Pending pods"),
      visualization: "Stat",
      x: 6,
      y: 0,
      w: 3,
      h: 2,
      fixture: "pending-pods",
      query: "",
      unit: "pods",
      decimals: 0,
      threshold: 5,
      display: { warning: 1 },
    },
    {
      ...makePanel("nodes-not-ready", "Nodes not ready"),
      visualization: "Stat",
      x: 9,
      y: 0,
      w: 3,
      h: 2,
      fixture: "nodes-not-ready",
      query: "",
      unit: "nodes",
      decimals: 0,
      threshold: 1,
      display: { warning: 1 },
    },
    {
      ...makePanel("cpu-trend", "CPU utilization over time"),
      visualization: "Time series",
      x: 0,
      y: 2,
      w: 6,
      h: 6,
      unit: "%",
      query:
        '100 * (1 - avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m])))',
    },
    {
      ...makePanel("memory-trend", "Memory pressure over time"),
      visualization: "Time series",
      x: 6,
      y: 2,
      w: 6,
      h: 6,
      unit: "%",
    },
    {
      ...makePanel("disk-ranking", "Filesystem utilization by node"),
      visualization: "Bar gauge",
      x: 0,
      y: 8,
      w: 6,
      h: 4,
      fixture: "node-disk",
      query: "",
      unit: "%",
      display: { min: 0, max: 100, warning: 80, descending: true },
    },
    {
      ...makePanel("network-trend", "Network throughput over time"),
      visualization: "Time series",
      x: 6,
      y: 8,
      w: 6,
      h: 4,
      unit: "B/s",
      query:
        "sum by (instance) (rate(node_network_receive_bytes_total[5m]) + rate(node_network_transmit_bytes_total[5m]))",
    },
    {
      ...makePanel("restarts-table", "Container restarts by pod"),
      visualization: "Table",
      x: 0,
      y: 12,
      w: 12,
      h: 4,
      fixture: "workloads-table",
      query: "",
    },
  ],
  variables: [],
};
export const dashboards = [
  ...bundledDashboards,
  platformHealthDashboard,
  ...groupDashboards,
];
export const bundledDashboardIds = new Set(
  dashboards.map((dashboard) => dashboard.id),
);
export function isUserDashboard(dashboard: Dashboard) {
  return !bundledDashboardIds.has(dashboard.id);
}

export function upgradeBundledDashboards(saved: Dashboard[]) {
  const upgraded = saved.map((dashboard) => {
    const original = originalDashboards.find(
      (item) => item.id === dashboard.id,
    );
    const replacement = dashboards.find((item) => item.id === dashboard.id);
    if (
      original &&
      replacement &&
      dashboard.modified === original.modified &&
      JSON.stringify(dashboard.panels) === JSON.stringify(original.panels)
    )
      return { ...dashboard, panels: replacement.panels };
    const genericTitles = [
      "Node CPU utilization",
      "Node memory utilization",
      "Pod restart rate",
      "Request latency",
    ];
    if (
      replacement &&
      dashboard.panels.length === genericTitles.length &&
      dashboard.panels.every((panel, index) => panel.title === genericTitles[index]) &&
      replacement.panels.some((panel) => !genericTitles.includes(panel.title))
    )
      return { ...dashboard, panels: replacement.panels };
    const previousKubernetesIds = [
      "ready-nodes",
      "unavailable-workloads",
      "window-restarts",
      "memory-capacity",
      "memory-ranking",
      "memory-trend",
      "workloads-table",
    ];
    if (
      dashboard.id === "dash-1" &&
      replacement &&
      dashboard.panels.length === previousKubernetesIds.length &&
      dashboard.panels.every(
        (panel, index) => panel.id === previousKubernetesIds[index],
      )
    )
      return { ...dashboard, panels: replacement.panels };
    if (
      dashboard.id === "dash-1" &&
      replacement &&
      dashboard.panels.some(
        (panel) => panel.id === "restarts-table" && panel.unit === "%",
      )
    )
      return { ...dashboard, panels: replacement.panels };
    if (
      dashboard.id === "dash-8" &&
      replacement &&
      dashboard.title === "Elasticsearch"
    )
      return {
        ...dashboard,
        title: replacement.title,
        description: replacement.description,
        panels:
          dashboard.modified === original?.modified
            ? replacement.panels
            : dashboard.panels,
      };
    const previousPlatformHealthIds = [
      "scrape-health",
      "ready-nodes",
      "pending-pods",
      "nodes-not-ready",
      "cpu-trend",
      "memory-trend",
    ];
    if (
      dashboard.id === "dash-24" &&
      replacement &&
      dashboard.panels.length === previousPlatformHealthIds.length &&
      dashboard.panels.every(
        (panel, index) => panel.id === previousPlatformHealthIds[index],
      )
    )
      return { ...dashboard, panels: replacement.panels };
    if (
      replacement &&
      !original &&
      dashboard.modified === replacement.modified
    )
      return { ...dashboard, panels: replacement.panels };
    if (replacement) {
      const panels = dashboard.panels.map((panel) => {
        const fresh = replacement.panels.find((item) => item.id === panel.id);
        if (
          fresh &&
          panel.visualization === fresh.visualization &&
          panel.h < fresh.h &&
          panel.y === fresh.y
        )
          return { ...panel, h: fresh.h };
        if (fresh && panel.y < fresh.y && panel.h === fresh.h)
          return { ...panel, y: fresh.y };
        if (
          fresh &&
          panel.visualization === "Stat" &&
          panel.h === 3 &&
          fresh.h === 2 &&
          panel.y === fresh.y
        )
          return { ...panel, h: 2 };
        if (fresh && panel.y === fresh.y + 1 && panel.h === fresh.h)
          return { ...panel, y: fresh.y };
        if (fresh && panel.h === fresh.h + 1 && panel.y === fresh.y)
          return { ...panel, h: fresh.h };
        if (
          fresh &&
          panel.h === fresh.h + 1 &&
          panel.y === fresh.y + 1
        )
          return { ...panel, h: fresh.h, y: fresh.y };
        return panel;
      });
      return { ...dashboard, panels };
    }
    return dashboard;
  });
  const ids = new Set(upgraded.map((dashboard) => dashboard.id));
  return [
    ...upgraded,
    ...dashboards.filter((dashboard) => !ids.has(dashboard.id)),
  ];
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
  deviation: i === 0 ? "−22%" : i === 1 ? "+34%" : "+3",
  time: i === 0 ? "09:42" : i === 1 ? "09:34" : "09:44",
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
