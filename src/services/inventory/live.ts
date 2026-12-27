import { liveBackendService } from "../live/client";
import { requireLiveSession } from "../live/session";

export type LiveInventoryRelationship = {
  pod: string;
  namespace?: string;
  node?: string | null;
  workload?: { kind?: string; name?: string } | null;
  services: string[];
};

type InventoryPayload = {
  status?: string;
  relationships?: LiveInventoryRelationship[];
  unavailable?: Array<{ kind: string; reason: string }>;
};

export function mapInventoryRelationships(payload: unknown, resource: string): LiveInventoryRelationship | null {
  const body = payload as InventoryPayload;
  if (!body || (body.status !== "ok" && body.status !== "empty") || !Array.isArray(body.relationships)) {
    throw new Error("Live inventory returned an unexpected result.");
  }
  return body.relationships.find((item) => item.pod === resource) ?? null;
}

export async function loadLiveInventory(namespace: string, resource: string) {
  const session = await requireLiveSession();
  const pod = resource.includes("/") ? resource.slice(resource.indexOf("/") + 1) : resource;
  return mapInventoryRelationships(
    await liveBackendService.inventory(
      { scope: "incident", namespace, name: pod },
      session,
    ),
    resource,
  );
}
