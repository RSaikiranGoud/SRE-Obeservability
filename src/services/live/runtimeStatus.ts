import type { LiveCapabilities } from "../auth/session";

function sourceLabel(enabled: boolean | undefined, loading: boolean) {
  if (loading) return "checking";
  if (enabled === true) return "on";
  if (enabled === false) return "off";
  return "unavailable";
}

export function liveRuntimeBanner(
  capabilities: LiveCapabilities | undefined,
  loading: boolean,
  role: string | null | undefined,
) {
  const catalogue = sourceLabel(capabilities?.telemetry_query, loading);
  const alerts = sourceLabel(capabilities?.alertmanager_query, loading);
  const inventory = sourceLabel(capabilities?.inventory_query, loading);
  const loki = sourceLabel(capabilities?.loki_query, loading);
  const writes =
    capabilities?.live_investigate === true
      ? role === "Operator" || role === "Administrator"
        ? "available to Operators and Administrators"
        : "read-only for this role"
      : capabilities?.live_investigate === false
        ? "disabled"
        : loading
          ? "checking"
          : "unavailable";
  return `Live incident, anomaly and stored RCA data is active. Prometheus catalogue ${catalogue}. Inventory ${inventory}. Alertmanager ${alerts}. Loki ${loki}. Investigation writes ${writes}. Analysis POST stays disabled.`;
}

export function liveRuntimeFooter(capabilities: LiveCapabilities | undefined, loading: boolean) {
  if (loading) return "Live backend incidents and anomalies · checking integration status";
  if (!capabilities) return "Live backend incidents and anomalies · integration status unavailable";
  const parts = [
    capabilities.telemetry_query ? "catalogue on" : "catalogue off",
    capabilities.inventory_query ? "inventory on" : "inventory off",
    capabilities.alertmanager_query ? "Alertmanager on" : "Alertmanager off",
    capabilities.loki_query ? "Loki on" : "Loki off",
    capabilities.live_investigate ? "investigation writes on" : "investigation writes off",
  ];
  return `Live backend incidents and anomalies · ${parts.join(" · ")}`;
}
