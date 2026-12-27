import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  alerts,
  dashboards,
  incidents,
  sources,
  users,
  upgradeBundledDashboards,
} from "../services/mock/data";
import type {
  AIInvestigation,
  Alert,
  AlertRule,
  Dashboard,
  DataSource,
  Incident,
  User,
} from "../types";
interface State {
  theme: "light" | "dark";
  collapsed: boolean;
  aiOpen: boolean;
  environment: string;
  range: string;
  organization: string;
  refresh: string;
  dashboards: Dashboard[];
  favorites: string[];
  recent: string[];
  alerts: Alert[];
  incidents: Incident[];
  sources: DataSource[];
  users: User[];
  rules: AlertRule[];
  silences: { id: string; name: string; until: string }[];
  savedQueries: string[];
  history: string[];
  investigations: AIInvestigation[];
  audit: string[];
  settings: Record<string, string | boolean>;
  set: (value: Partial<State>) => void;
  saveDashboard: (d: Dashboard) => void;
  favorite: (id: string) => void;
  visit: (id: string) => void;
  updateAlert: (id: string, patch: Partial<Alert>) => void;
  updateIncident: (id: string, patch: Partial<Incident>) => void;
  log: (event: string) => void;
}
export const useStore = create<State>()(
  persist(
    (set, get) => ({
      theme: "dark",
      collapsed: false,
      aiOpen: false,
      environment: "Production",
      range: "Last 6 hours",
      organization: "Aurowise",
      refresh: "30s",
      dashboards,
      favorites: ["dash-1", "dash-5", "dash-12"],
      recent: [],
      alerts,
      incidents,
      sources,
      users,
      rules: [],
      silences: [],
      savedQueries: [],
      history: [],
      investigations: [],
      audit: ["10:00 UTC · Demo workspace initialized"],
      settings: {
        provider: "Demonstration",
        model: "Sentinel demo v1",
        "Analysis frequency": "5 minutes",
        "Baseline duration": "7 days",
        "Token limit": "4096",
        "Read-only analysis": true,
        "Session duration": "8 hours",
        "Require MFA": true,
        "Default timezone": "UTC",
        "Retention period": "30 days",
      },
      set: (value) => set(value),
      log: (event) =>
        set((s) => ({
          audit: [`${new Date().toISOString()} · ${event}`, ...s.audit].slice(
            0,
            100,
          ),
        })),
      saveDashboard: (d) => {
        set((s) => ({
          dashboards: s.dashboards.some((x) => x.id === d.id)
            ? s.dashboards.map((x) => (x.id === d.id ? d : x))
            : [...s.dashboards, d],
        }));
        get().log(`Saved dashboard: ${d.title}`);
      },
      favorite: (id) =>
        set((s) => ({
          favorites: s.favorites.includes(id)
            ? s.favorites.filter((x) => x !== id)
            : [...s.favorites, id],
        })),
      visit: (id) =>
        set((s) => ({
          recent: [id, ...s.recent.filter((x) => x !== id)].slice(0, 8),
        })),
      updateAlert: (id, patch) => {
        set((s) => ({
          alerts: s.alerts.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        }));
        get().log(`Updated alert ${id}`);
      },
      updateIncident: (id, patch) => {
        set((s) => ({
          incidents: s.incidents.map((a) =>
            a.id === id ? { ...a, ...patch } : a,
          ),
        }));
        get().log(`Updated incident ${id}`);
      },
    }),
    {
      name: "aurowise-sentinel-v1",
      version: 4,
      migrate: (persisted) => {
        const previous = persisted as Partial<State>;
        const refresh =
          previous.refresh === "Paused" || previous.refresh === "Off"
            ? "Off"
            : previous.refresh === "10s"
              ? "15s"
              : previous.refresh ?? "30s";
        return {
          ...previous,
          refresh,
          dashboards: upgradeBundledDashboards(
            previous.dashboards ?? dashboards,
          ),
        };
      },
      merge: (persisted, current) => {
        const previous = persisted as Partial<State>;
        const refresh =
          previous.refresh === "Paused" || previous.refresh === "Off"
            ? "Off"
            : previous.refresh === "10s"
              ? "15s"
              : previous.refresh ?? current.refresh;
        return {
          ...current,
          ...previous,
          refresh,
          dashboards: upgradeBundledDashboards(
            previous.dashboards ?? current.dashboards,
          ),
        };
      },
    },
  ),
);
