import type {
  AIInvestigation,
  Dashboard,
  MetricQuery,
  MetricSeries,
} from "../../types";
export interface TelemetryService {
  query(
    query: MetricQuery,
    environment: string,
    range: string,
  ): Promise<MetricSeries[]>;
}
export interface DashboardService {
  list(): Promise<Dashboard[]>;
}
export interface IntelligenceService {
  investigate(question: string, context: string): Promise<AIInvestigation>;
}
export interface IncidentQueryService {
  list(status?: "open" | "resolved" | "retired"): Promise<unknown[]>;
  get(id: string): Promise<unknown>;
}
export interface AnomalyQueryService {
  list(): Promise<{ items: unknown[]; total: number }>;
}
