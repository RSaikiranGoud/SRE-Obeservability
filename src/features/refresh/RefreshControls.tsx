import { RefreshCw } from "lucide-react";
import { Button, Select } from "../../components/ui";
import { useStore } from "../../stores/useStore";
import { REFRESH_INTERVALS, normalizeRefreshInterval, refreshStatusLabel } from "./intervals";
import { useRefresh } from "./RefreshContext";

export function RefreshControls({ compact = false }: { compact?: boolean }) {
  const refresh = useStore((state) => state.refresh);
  const set = useStore((state) => state.set);
  const { status, lastSuccessfulLabel, refreshing, refreshNow } = useRefresh();
  const interval = normalizeRefreshInterval(refresh);

  return (
    <div
      className={compact ? "refresh-controls compact" : "refresh-controls"}
      aria-label="Console refresh"
    >
      <Button
        variant="secondary"
        aria-label="Refresh now"
        disabled={refreshing}
        onClick={() => {
          void refreshNow();
        }}
      >
        <RefreshCw size={15} className={refreshing ? "refresh-spin" : undefined} />
        Refresh now
      </Button>
      <Select
        label="Auto refresh"
        value={interval}
        onChange={(next) => set({ refresh: next })}
        options={[...REFRESH_INTERVALS]}
      />
      <span className={`refresh-status refresh-${status}`} aria-live="polite">
        {refreshStatusLabel(status)}
      </span>
      <span className="refresh-timestamp">Last refresh {lastSuccessfulLabel}</span>
      {!compact && (
        <span className="refresh-note">
          UI refresh only · detector scans stay independent
        </span>
      )}
    </div>
  );
}
