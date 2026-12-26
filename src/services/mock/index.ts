import type {
  DashboardService,
  IntelligenceService,
  TelemetryService,
} from "../contracts";
import { dashboards, evidence } from "./data";
import type { MetricSeries } from "../../types";
import { parseRange } from "../../features/time/timeRange";
export function seriesFor(
  expression: string,
  environment = "Production",
  range = "Last 6 hours",
  step = 30,
): MetricSeries[] {
  const window = parseRange(range);
  const minutes = window.minutes;
  const count = Math.min(1001, Math.ceil((minutes * 60) / step) + 1);
  const isRestart = /restart|status_phase|condition/.test(expression);
  const isLatency = /duration|latency/.test(expression);
  const isMemory = /memory|MemAvailable/.test(expression);
  const isDisk = /filesystem|disk/.test(expression);
  const isNetwork = /network_.*bytes/.test(expression);
  const isLag = /lag/.test(expression);
  const isSqlBlocking = /sqlserver_blocked_processes/.test(expression);
  const isPostgres = /pg_stat_activity_count/.test(expression);
  const isElasticsearch = /elasticsearch_jvm_memory_used_bytes/.test(expression);
  const scale = environment === "Production" ? 1 : 0.72;
  const instance = /\binstance="([^"]+)"/.exec(expression)?.[1];
  const excluded = /\binstance!="([^"]+)"/.exec(expression)?.[1];
  return (
    isSqlBlocking
      ? ["sql-prod-02", "sql-prod-01", "sql-prod-03"]
      : isPostgres
        ? ["pg-prod-02", "pg-prod-01", "pg-prod-03"]
        : isElasticsearch
          ? ["elasticsearch-0", "elasticsearch-1", "elasticsearch-2"]
          : isLag
            ? ["orders-consumer", "payments-consumer", "catalogue-consumer"]
            : ["worker-03", "worker-02", "worker-01"]
  )
    .map((name, s) => ({
    name,
    times: Array.from({ length: count }, (_, i) =>
      new Date(
        window.start +
          ((count === 1 ? 0 : i) * (window.end - window.start)) /
            (count - 1 || 1),
      ).toISOString(),
    ),
    values: Array.from({ length: count }, (_, i) => {
      const minutesAgo = ((count - 1 - i) * minutes) / (count - 1);
      if (isSqlBlocking)
        return s === 0
          ? minutesAgo <= 30
            ? 8
            : Math.round((1 + Math.sin(minutesAgo / 12)) * scale)
          : 0;
      if (isPostgres)
        return s === 0
          ? minutesAgo <= 30
            ? 86
            : Math.round((40 + Math.sin(minutesAgo / 10) * 8) * scale)
          : Math.round((22 - s * 4) * scale);
      if (isElasticsearch)
        return s === 0
          ? minutesAgo <= 26
            ? 84
            : Math.round((58 + Math.sin(minutesAgo / 9) * 6) * scale)
          : Math.round((61 - s * 3) * scale);
      if (s === 2 && minutesAgo >= 35 && minutesAgo <= 40) return null;
      if (isRestart) return minutesAgo > 16 ? 0 : s === 0 ? 3 : 0;
      const normal =
        43 -
        s * 10 +
        7 * Math.sin(minutesAgo * 0.16 + s) +
        4 * Math.cos(minutesAgo * 0.27);
      const pressure =
        s === 0 && isMemory ? Math.max(0, 1 - minutesAgo / 26) * 30 : 0;
      if (isNetwork)
        return Math.round(
          ([18400000, 9200000, 6100000][s] *
            (0.72 + 0.28 * Math.sin(minutesAgo * 0.11 + s))) *
            scale,
        );
      const last = isMemory
        ? [92.8, 65.1, 48.4][s]
        : isDisk
          ? [81.2, 54.7, 49.1][s]
          : [64.2, 49.1, 34.6][s];
      const value = Math.min(
        98,
        (i === count - 1 ? last : normal + (isMemory || isDisk ? 15 : 0) + pressure) *
          scale,
      );
      return Number(
        (isLatency ? value * 5.2 : isLag ? value * 135 : value).toFixed(1),
      );
    }),
    }))
    .filter(
      (series) =>
        (!instance || instance === series.name) &&
        (!excluded || excluded !== series.name),
    );
}
export const telemetryService: TelemetryService = {
  async query(query, environment, range) {
    if (!query.expression.trim())
      throw new Error("Enter a metric or PromQL expression.");
    const opens = (query.expression.match(/\(/g) || []).length,
      closes = (query.expression.match(/\)/g) || []).length;
    if (opens !== closes || /invalid|syntax_error/.test(query.expression))
      throw new Error(
        "The demo query parser found an invalid expression. Check matching parentheses.",
      );
    await new Promise((resolve) => setTimeout(resolve, 260));
    if (
      query.origin === "grafana" &&
      !/\b(?:node_cpu_seconds_total|node_memory_MemAvailable_bytes|node_memory_MemTotal_bytes|container_memory_working_set_bytes|kube_pod_container_status_restarts_total|http_request_duration_seconds_bucket|sqlserver_blocked_processes|kafka_consumergroup_lag|elasticsearch_jvm_memory_used_bytes|pg_stat_activity_count)\b/.test(
        query.expression,
      )
    )
      return [];
    const instance = /\binstance="([^"]+)"/.exec(query.expression)?.[1];
    const excluded = /\binstance!="([^"]+)"/.exec(query.expression)?.[1];
    const result = seriesFor(
      query.expression,
      environment,
      range,
      query.step,
    ).filter(
      (series) =>
        (!instance || instance === series.name) &&
        (!excluded || excluded !== series.name),
    );
    return query.mode === "instant"
      ? result.map((s) => ({
          ...s,
          times: s.times.slice(-1),
          values: s.values.slice(-1),
        }))
      : result;
  },
};
export const dashboardService: DashboardService = {
  async list() {
    return dashboards;
  },
};
export const intelligenceService: IntelligenceService = {
  async investigate(question, context) {
    await new Promise((resolve) => setTimeout(resolve, 550));
    const kafka = /kafka|lag/i.test(question),
      sql = /sql|blocking/i.test(question),
      latency = /latency|payment/i.test(question);
    return {
      id: `investigation-${Date.now()}`,
      question,
      synopsis: kafka
        ? "Kafka consumer lag is elevated on the orders consumer group. Consumption is trailing incoming traffic."
        : sql
          ? "SQL Server blocking is elevated on sql-prod-02. A long-running transaction is a candidate contributor."
          : latency
            ? "Payments API p95 latency rose to 482 ms at 09:36 UTC. Database wait times should be investigated alongside deployment changes."
            : "Memory pressure on worker-03 is temporally associated with increasing Elasticsearch container RSS and three subsequent pod restarts.",
      observations: [
        `Context: ${context}`,
        kafka
          ? "Orders consumer lag reached 12,480 messages."
          : sql
            ? "Eight blocked sessions were observed."
            : "Elasticsearch RSS increased 34% before the 09:42 UTC pressure alert.",
        "Other nodes remain within their historical range.",
      ],
      impact: kafka
        ? "Delayed order event processing."
        : latency
          ? "Slower checkout responses may affect conversion."
          : "Search API and product catalogue may experience intermittent latency.",
      hypotheses: [
        kafka
          ? "Consumer throughput may be insufficient for current input volume."
          : sql
            ? "A long-running transaction may be holding locks."
            : "An Elasticsearch workload or heap allocation change may be contributing to node saturation.",
        "A concurrent workload change remains an alternative explanation.",
      ],
      evidence,
      uncertainty:
        "Moderate confidence. This demonstration uses a fixed telemetry scenario. Temporal correlation does not establish causation; logs and deployment history are needed to validate the hypothesis.",
      nextSteps: [
        "Inspect resource limits and compare with the preceding baseline.",
        "Review deployment changes and underlying logs around 09:34 UTC.",
        "Confirm recovery across affected services before resolving the incident.",
      ],
    };
  },
};
