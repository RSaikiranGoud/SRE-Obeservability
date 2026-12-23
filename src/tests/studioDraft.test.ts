import { describe, expect, it } from "vitest";
import { dashboards } from "../services/mock/data";
import {
  clearStudioDraft,
  readStudioDraft,
  writeStudioDraft,
} from "../features/dashboards/studioDraft";

describe("studio draft persistence", () => {
  it("round-trips a bundled dashboard and rejects invalid JSON", () => {
    writeStudioDraft("dash-1", dashboards[0]);
    expect(readStudioDraft("dash-1")?.title).toBe(dashboards[0].title);
    expect(readStudioDraft("dash-1")?.panels).toHaveLength(
      dashboards[0].panels.length,
    );
    sessionStorage.setItem("sentinel-studio-draft:dash-1", "{");
    expect(readStudioDraft("dash-1")).toBeUndefined();
    clearStudioDraft("dash-1");
    expect(readStudioDraft("dash-1")).toBeUndefined();
  });
});
