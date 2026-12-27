import {
  intelligenceService,
  telemetryService,
} from "./mock";
import { liveBackendService } from "./live/client";
import { LIVE_API_ENABLED } from "./live/access";

export type ServiceMode = "demo" | "live";

function readServiceMode(): ServiceMode {
  return import.meta.env.VITE_SERVICE_MODE === "live" ? "live" : "demo";
}

export const SERVICE_MODE: ServiceMode = readServiceMode();

export function demoServices() {
  return { telemetryService, intelligenceService };
}

export function liveIncidentMode(): boolean {
  return SERVICE_MODE === "live";
}

export function liveServices() {
  if (!LIVE_API_ENABLED || SERVICE_MODE !== "live") {
    throw new Error("Live backend services are disabled in this phase.");
  }
  return liveBackendService;
}

export function activeServiceMode(): ServiceMode {
  return SERVICE_MODE;
}
