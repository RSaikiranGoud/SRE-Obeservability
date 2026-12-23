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
