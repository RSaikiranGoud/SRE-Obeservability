import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Badge, Button } from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { refreshIntervalMs } from "../refresh/intervals";
import { loadLiveAnomalies, loadLiveIncidents } from "../../services/incidents/live";
import {
  formatEstateHealth,
  loadLiveEstateHealth,
} from "../../services/overview/estateHealth";
import {
  currentLiveFaults,
  historicalReviewIncidents,
} from "../overview/liveCommandState";

export function LiveSynopsis({ dashboardId }: { dashboardId: string }) {
  const store = useStore();
  const refresh = {
    retry: false as const,
    keepPreviousData: true,
    refetchInterval: refreshIntervalMs(store.refresh),
    refetchIntervalInBackground: false,
  };
  const incidentsQuery = useQuery({
    queryKey: ["live-incidents", "open", store.environment],
    queryFn: () => loadLiveIncidents("open"),
    ...refresh,
  });
  const anomaliesQuery = useQuery({
    queryKey: ["live-anomalies", store.environment],
    queryFn: () => loadLiveAnomalies(),
    ...refresh,
  });
  const estateQuery = useQuery({
    queryKey: ["live-estate-health", store.environment],
    queryFn: loadLiveEstateHealth,
    enabled: dashboardId === "dash-1" || dashboardId === "dash-24",
    ...refresh,
  });

  const incidents = incidentsQuery.data ?? [];
  const anomalies = anomaliesQuery.data?.items ?? [];
  const faults = currentLiveFaults(incidents, anomalies);
  const review = historicalReviewIncidents(incidents, anomalies);
  const unavailable =
    (incidentsQuery.isError && !incidentsQuery.data) ||
    (anomaliesQuery.isError && !anomaliesQuery.data);

  let text = "Loading live evidence…";
  if (unavailable) {
    text =
      "Live synopsis evidence is unavailable. Demonstration findings were not loaded.";
  } else if (!incidentsQuery.isLoading && !anomaliesQuery.isLoading) {
    const parts: string[] = [];
    if (anomalies.length) {
      const top = anomalies[0];
      parts.push(
        `Detector reports ${anomalies.length} current anomal${anomalies.length === 1 ? "y" : "ies"}. Highest: ${top.severity} · ${top.summary}`,
      );
    } else {
      parts.push("Detector reports no current anomalies.");
    }
    if (faults.length) {
      parts.push(
        `${faults.length} open incident${faults.length === 1 ? "" : "s"} match current detector findings.`,
      );
    }
    if (review.length) {
      parts.push(
        `${review.length} open incident${review.length === 1 ? "" : "s"} remain for historical review and are not current detector findings.`,
      );
    }
    if (dashboardId === "dash-1" || dashboardId === "dash-24") {
      parts.push(
        estateQuery.isError
          ? "Estate telemetry is unavailable."
          : formatEstateHealth(
              estateQuery.data,
              estateQuery.isLoading ? "loading" : "ready",
            ),
      );
    }
    text = parts.join(" ");
  }

  return (
    <div className="insight-strip">
      <Sparkles size={16} />
      <strong>Sentinel synopsis</strong>
      <span>{text}</span>
      <Badge tone={unavailable ? "amber" : "green"}>
        {unavailable ? "UNAVAILABLE" : "VERIFIED"}
      </Badge>
      <Link className="btn btn-ghost" to="/incidents">
        Open incidents
      </Link>
      <Button variant="ghost" onClick={() => store.set({ aiOpen: true })}>
        Inspect context
      </Button>
    </div>
  );
}
