import { describe, expect, it } from "vitest";
import { mapInventoryRelationships } from "../services/inventory/live";
import { isAllowlistedLiveRequest } from "../services/live/allowlist";

describe("live inventory", () => {
  it("allowlists bounded inventory reads", () => {
    expect(isAllowlistedLiveRequest("/api/v1/inventory?kind=pods&namespace=demo")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/inventory?scope=incident&namespace=demo&name=api")).toBe(true);
    expect(isAllowlistedLiveRequest("/api/v1/inventory?url=https://evil.test")).toBe(false);
    expect(isAllowlistedLiveRequest("/api/v1/inventory", "POST")).toBe(false);
  });

  it("selects the matching pod relationship", () => {
    const related = mapInventoryRelationships(
      {
        status: "ok",
        relationships: [
          { pod: "demo/api", namespace: "demo", node: "worker-03", workload: { kind: "ReplicaSet", name: "api-abc" }, services: ["demo/api"] },
        ],
      },
      "demo/api",
    );
    expect(related?.node).toBe("worker-03");
    expect(related?.services).toEqual(["demo/api"]);
  });
});
