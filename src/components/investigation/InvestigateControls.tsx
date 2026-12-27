import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Panel, Select } from "../ui";
import { useAuth } from "../../features/auth/AuthContext";
import { LiveApiError } from "../../services/backend/errors";
import { liveBackendService } from "../../services/live/client";
import { requireLiveSession } from "../../services/live/session";

type ModelOption = {
  id: string;
  provider: string;
  model: string | null;
  available: boolean;
  label: string;
  display_name?: string;
};

function modelLabel(item: ModelOption) {
  return item.display_name || item.label;
}

function canInvestigate(role: string | null | undefined) {
  return role === "Operator" || role === "Administrator";
}

export function InvestigateControls({
  incidentId,
  incidentStatus,
  hasRevision,
}: {
  incidentId: string;
  incidentStatus: string;
  hasRevision: boolean;
}) {
  const auth = useAuth();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState("");
  const [selectionReady, setSelectionReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const modelsQuery = useQuery({
    queryKey: ["investigation-models"],
    queryFn: async () => {
      const session = await requireLiveSession();
      return liveBackendService.investigationModels(session) as Promise<{
        default_provider: string;
        models: ModelOption[];
      }>;
    },
    retry: false,
  });
  const models = modelsQuery.data?.models ?? [];
  const labels = models.map(modelLabel);
  const chosen = models.find((item) => modelLabel(item) === selected) ?? models.find((item) => item.provider === modelsQuery.data?.default_provider) ?? models.find((item) => item.available) ?? models[0];

  useEffect(() => {
    if (!modelsQuery.data || selectionReady) return;
    const preferred =
      modelsQuery.data.models.find(
        (item) => item.provider === modelsQuery.data?.default_provider && item.available,
      ) ?? modelsQuery.data.models.find((item) => item.available);
    if (preferred) setSelected(modelLabel(preferred));
    setSelectionReady(true);
  }, [modelsQuery.data, selectionReady]);

  if (!canInvestigate(auth.session?.role)) {
    return (
      <Panel title="Investigation" subtitle="Viewers can read stored RCA">
        <p className="fine-print">Investigate and reinvestigate are limited to Operators and Administrators.</p>
      </Panel>
    );
  }

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const session = await requireLiveSession();
      if (!chosen?.available) {
        setError("The selected investigation model is not available. Simulated RCA was not loaded.");
        return;
      }
      await liveBackendService.investigate(
        incidentId,
        { provider: chosen.provider, model: chosen.model ?? undefined },
        session,
      );
      await queryClient.invalidateQueries({ queryKey: ["live-investigation", incidentId] });
      await queryClient.invalidateQueries({ queryKey: ["live-incident", incidentId] });
    } catch (caught) {
      if (caught instanceof LiveApiError) {
        setError(
          caught.code === "live_api_disabled"
            ? "Live investigation writes are disabled until deployment approval."
            : caught.message,
        );
      } else {
        setError("The investigation request failed. Simulated RCA was not loaded.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title={hasRevision ? "Reinvestigate" : "Investigate"}
      subtitle="Advisory only. Sentinel does not execute remediation."
    >
      {modelsQuery.isError ? (
        <p role="alert">The investigation model catalogue is unavailable. Simulated RCA was not loaded.</p>
      ) : (
        <Select
          label="Investigation model"
          value={labels.includes(selected) ? selected : labels[0] ?? ""}
          onChange={setSelected}
          options={labels.length ? labels : ["Loading models"]}
        />
      )}
      {chosen && !chosen.available && (
        <p className="fine-print">{chosen.label} is configured but not currently available.</p>
      )}
      <Button
        variant="default"
        disabled={busy || incidentStatus !== "open" || !chosen?.available}
        onClick={() => void run()}
      >
        {busy ? "Investigation in progress" : hasRevision ? "Reinvestigate" : "Investigate"}
      </Button>
      {busy && (
        <p role="status">Collecting evidence and requesting the selected model. Duplicate requests are blocked.</p>
      )}
      {incidentStatus !== "open" && (
        <p className="fine-print">Only open incidents can be investigated.</p>
      )}
      {error && <p role="alert">{error}</p>}
    </Panel>
  );
}
