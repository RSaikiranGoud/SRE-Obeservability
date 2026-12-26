import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { useStore } from "../../stores/useStore";
import {
  formatRefreshTimestamp,
  normalizeRefreshInterval,
  type RefreshStatus,
} from "./intervals";

type RefreshContextValue = {
  status: RefreshStatus;
  lastSuccessfulRefresh: number | null;
  lastSuccessfulLabel: string;
  refreshing: boolean;
  refreshNow: () => Promise<void>;
  markSuccess: (at?: number) => void;
  markUnavailable: () => void;
  markPartialFailure: () => void;
};

const RefreshContext = createContext<RefreshContextValue | null>(null);

function queryPrefixes(pathname: string): string[][] {
  if (pathname === "/overview") {
    return [
      ["live-incidents"],
      ["live-anomalies"],
      ["live-metrics-status"],
      ["live-alerts"],
      ["live-estate-health"],
      ["live-investigation"],
    ];
  }
  if (pathname.startsWith("/incidents")) {
    return [["live-incidents"], ["live-incident"], ["live-investigation"]];
  }
  if (pathname.startsWith("/alerts")) return [["live-alerts"]];
  if (pathname.startsWith("/explore")) return [["metrics"], ["live-prometheus"]];
  if (pathname.startsWith("/dashboards/")) {
    return [["dashboard-targets"], ["metrics"], ["live-prometheus"]];
  }
  if (pathname.startsWith("/copilot")) {
    return [["live-anomalies"], ["live-investigation"]];
  }
  return [];
}

export function RefreshProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const refresh = useStore((state) => state.refresh);
  const environment = useStore((state) => state.environment);
  const range = useStore((state) => state.range);
  const interval = normalizeRefreshInterval(refresh);
  const [status, setStatus] = useState<RefreshStatus>(
    interval === "Off" ? "paused" : "live",
  );
  const [lastSuccessfulRefresh, setLastSuccessfulRefresh] = useState<number | null>(
    Date.now(),
  );
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef<Promise<void> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const markSuccess = useCallback((at = Date.now()) => {
    setLastSuccessfulRefresh(at);
    setStatus(
      normalizeRefreshInterval(useStore.getState().refresh) === "Off"
        ? "paused"
        : "live",
    );
  }, []);
  const markUnavailable = useCallback(() => setStatus("unavailable"), []);
  const markPartialFailure = useCallback(() => {
    setStatus((current) => (current === "unavailable" ? current : "stale"));
  }, []);

  const refreshNow = useCallback(async () => {
    if (inFlight.current) return inFlight.current;
    const prefixes = queryPrefixes(location.pathname);
    const run = (async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setRefreshing(true);
      setStatus("refreshing");
      try {
        if (prefixes.length) {
          await Promise.all(
            prefixes.map((queryKey) =>
              queryClient.invalidateQueries({ queryKey, refetchType: "active" }),
            ),
          );
        }
        if (controller.signal.aborted) return;
        const queries = prefixes.flatMap((queryKey) =>
          queryClient.getQueryCache().findAll({ queryKey }),
        );
        const failed = queries.some((query) => query.state.status === "error");
        const hasData = queries.some((query) => query.state.data !== undefined);
        if (failed && hasData) {
          setStatus("stale");
        } else if (failed) {
          setStatus("unavailable");
        } else {
          setLastSuccessfulRefresh(Date.now());
          setStatus(
            normalizeRefreshInterval(useStore.getState().refresh) === "Off"
              ? "paused"
              : "live",
          );
        }
      } finally {
        if (!controller.signal.aborted) setRefreshing(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }, [location.pathname, queryClient]);

  useEffect(() => {
    abortRef.current?.abort();
    inFlight.current = null;
    setRefreshing(false);
  }, [location.pathname, environment, range]);

  useEffect(() => {
    setStatus((current) => {
      if (interval === "Off") return current === "unavailable" ? current : "paused";
      if (current === "paused") return "live";
      return current;
    });
  }, [interval]);

  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) void refreshNow();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [refreshNow]);

  const value = useMemo<RefreshContextValue>(
    () => ({
      status,
      lastSuccessfulRefresh,
      lastSuccessfulLabel: formatRefreshTimestamp(lastSuccessfulRefresh),
      refreshing,
      refreshNow,
      markSuccess,
      markUnavailable,
      markPartialFailure,
    }),
    [
      status,
      lastSuccessfulRefresh,
      refreshing,
      refreshNow,
      markSuccess,
      markUnavailable,
      markPartialFailure,
    ],
  );

  return (
    <RefreshContext.Provider value={value}>{children}</RefreshContext.Provider>
  );
}

export function useRefresh() {
  const value = useContext(RefreshContext);
  if (!value) {
    throw new Error("useRefresh requires RefreshProvider");
  }
  return value;
}

export function useOptionalRefresh() {
  return useContext(RefreshContext);
}
