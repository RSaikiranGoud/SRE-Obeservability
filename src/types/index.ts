export type Severity = "Critical" | "Warning" | "Info";
export interface DashboardVariable {
  name: string;
  values: string[];
  selected: string[];
  includeAll: boolean;
  multi?: boolean;
  allValue?: string;
  kind?: string;
  definition?: string;
  source?: string;
  dependencies?: string[];
  optionLabels?: Record<string, string>;
  sourceMappings?: Record<string, string>;
}
export type Reduction = "latest" | "average" | "maximum";
export type ColorPalette =
  | "Sentinel"
  | "Ocean"
  | "Ember"
  | "Spectrum"
  | "Mono";
export interface PanelOverride {
  matcher: string;
  color?: string;
  displayName?: string;
  unit?: string;
}
export interface PanelTarget {
  id: string;
  expression: string;
  alias: string;
  source: string;
  hidden: boolean;
  mode: "range" | "instant" | "both";
  minStep?: string;
}
export interface PanelTransform {
  id:
    | "reduce"
    | "rate"
    | "labelsToFields"
    | "fieldsToLabels"
    | "hide"
    | "groupBy"
    | "merge"
    | "sortBy"
    | "limit"
    | "rename";
  field?: string;
  matcher?: string;
  displayName?: string;
  reduction?: Reduction;
  descending?: boolean;
  count?: number;
}
export interface PanelDisplay {
  min?: number;
  max?: number;
  warning?: number;
  reduction?: Reduction;
  horizontal?: boolean;
  descending?: boolean;
  connectGaps?: boolean;
  baseline?: number;
  displayName?: string;
  eventTime?: string;
  peakOnly?: boolean;
  mappings?: Record<string, string>;
  xAxisLabel?: string;
  yAxisLabel?: string;
  yMin?: number;
  yMax?: number;
  showGrid?: boolean;
  xAxisRotate?: number;
  palette?: ColorPalette;
  lineWidth?: number;
  fillOpacity?: number;
  showPoints?: boolean;
  legendPlacement?: "bottom" | "right" | "hidden";
  showThresholds?: boolean;
  lowerIsWorse?: boolean;
  unitOnAxis?: boolean;
  overrides?: PanelOverride[];
  transforms?: PanelTransform[];
}
export type Visualization =
  | "Time series"
  | "Area chart"
  | "Bar chart"
  | "Stacked bar"
  | "Pie"
  | "Donut"
  | "Stat"
  | "Gauge"
  | "Bar gauge"
  | "Table"
  | "Heatmap"
  | "Histogram"
  | "Scatter plot"
  | "State timeline"
  | "Status history"
  | "Treemap"
  | "Topology"
  | "Text";
export interface DashboardPanel {
  id: string;
  title: string;
  description: string;
  query: string;
  visualization: Visualization;
  x: number;
  y: number;
  w: number;
  h: number;
  unit: string;
  decimals: number;
  threshold: number;
  legend: boolean;
  source: string;
  transform: string;
  link: string;
  display?: PanelDisplay;
  targets?: PanelTarget[];
  fixture?: string;
  migration?: {
    unsupported?: string;
    row?: boolean;
    parent?: string;
    collapsed?: boolean;
    transforms?: string[];
    maxDataPoints?: number;
    minInterval?: string;
  };
}
export interface Dashboard {
  id: string;
  title: string;
  description: string;
  folder: string;
  source: string;
  owner: string;
  tags: string[];
  status: string;
  modified: string;
  panels: DashboardPanel[];
  variables: DashboardVariable[];
  grafanaUid?: string;
  groupId?: string | null;
  technologyTeam?:
    | "IT Heads"
    | "SAP"
    | "Infra & Security"
    | "Non SAP"
    | "IT Operations"
    | "IT Users"
    | null;
}
export interface DataSource {
  id: string;
  name: string;
  type: string;
  endpoint: string;
  auth: string;
  status: string;
  isDefault: boolean;
  scrapeIntervalSeconds?: number;
  credentialRef?: string;
  dashboardTemplate?: string;
  lastCollection?: string;
}
export interface MetricQuery {
  expression: string;
  mode: "range" | "instant";
  step: number;
  source: string;
  origin?: "grafana";
}
export interface MetricSeries {
  name: string;
  values: (number | null)[];
  times: string[];
}
export interface Alert {
  id: string;
  name: string;
  resource: string;
  severity: Severity;
  environment: string;
  firstSeen: string;
  duration: string;
  state: string;
  owner: string;
  incidentId: string;
  value: string;
}
export interface AlertRule {
  id: string;
  name: string;
  source: string;
  expression: string;
  interval: string;
  pending: string;
  threshold: number;
  severity: Severity;
  policy: string;
  labels: string;
  annotations: string;
}
export interface IncidentEvent {
  time: string;
  title: string;
  detail: string;
  index: number;
}
export interface Incident {
  id: string;
  title: string;
  severity: string;
  status: string;
  owner: string;
  started: string;
  services: string[];
  notes: string[];
  resolution: string;
}
export interface Anomaly {
  id: string;
  metric: string;
  resource: string;
  deviation: string;
  time: string;
}
export interface Evidence {
  id: string;
  title: string;
  detail: string;
  metric: string;
}
export interface AIInvestigation {
  id: string;
  question: string;
  synopsis: string;
  observations: string[];
  impact: string;
  hypotheses: string[];
  evidence: Evidence[];
  uncertainty: string;
  nextSteps: string[];
}
export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  team: string;
  status: string;
}
export interface Team {
  id: string;
  name: string;
  members: string[];
}
export interface Role {
  id: string;
  name: string;
  permissions: string[];
}
