import { useState } from "react";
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
};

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
  const [selected, setSelected] = useState("Grok 4.7");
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
  const labels = models.length ? models.map((item) => item.label) : ["Grok 4.7", "LiteLLM", "Deterministic playbooks"];
  const chosen = models.find((item) => item.label === selected) ?? models.find((item) => item.provider === "grok") ?? models[0];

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
      await liveBackendService.investigate(
        incidentId,
        chosen ? { provider: chosen.provider, model: chosen.model ?? undefined } : { provider: "grok", model: "grok-4.7" },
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
      <Select
        label="Investigation model"
        value={labels.includes(selected) ? selected : labels[0]}
        onChange={setSelected}
        options={labels}
      />
      {chosen && !chosen.available && (
        <p className="fine-print">{chosen.label} is configured but not currently available.</p>
      )}
      <Button
        variant="default"
        disabled={busy || incidentStatus !== "open"}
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
