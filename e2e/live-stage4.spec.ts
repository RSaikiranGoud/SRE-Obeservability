import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const credsPath = path.join(process.env.TEMP || "", "sentinel-stage4-ad", "credentials.json");
const live = process.env.SENTINEL_STAGE4_E2E === "1";

test.describe("stage 4 live incident surfaces", () => {
  test.skip(!live, "Stage 4 live screenshots run only with SENTINEL_STAGE4_E2E=1");
  test.use({ ignoreHTTPSErrors: true });
  test.setTimeout(180000);

  test("shows real incidents and anomalies without demonstration IDs", async ({ page }) => {
    const creds = JSON.parse(fs.readFileSync(credsPath, "utf8").replace(/^\uFEFF/, "")) as Record<string, string>;
    await page.goto("/login?next=/overview");
    await page.getByRole("link", { name: "Sign in with SSO" }).click();
    await page.getByLabel("Username or email").fill("stg4-admin");
    await page.getByRole("textbox", { name: "Password" }).fill(creds["stg4-admin"]);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible();
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect(page.getByLabel("Command summary").locator(".eyebrow").filter({ hasText: "What is broken" })).toBeVisible();
    await expect(page.getByLabel("Command summary").locator(".eyebrow").filter({ hasText: "What is the impact" })).toBeVisible();
    await expect(page.getByLabel("Command summary").locator(".eyebrow").filter({ hasText: "What to do next" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Current verified faults" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Estate summary" })).toBeVisible();
    await expect(page.getByText("LIVE INCIDENTS", { exact: true })).toBeVisible();
    await expect(page.getByText("DEMO DATA")).toHaveCount(0);

    const openIds: string[] = [];
    let offset = 0;
    const limit = 500;
    while (true) {
      const response = await page.request.get(`/api/v1/incidents?status=open&limit=${limit}&offset=${offset}`);
      expect(response.status()).toBe(200);
      const payload = (await response.json()) as { items?: Array<{ id: string }> };
      const items = payload.items ?? [];
      openIds.push(...items.map((item) => item.id));
      if (items.length < limit) break;
      offset += limit;
    }
    expect(openIds.length).toBeGreaterThan(0);
    expect(openIds.every((id) => /^[0-9a-fA-F-]{36}$/.test(id))).toBeTruthy();
    await expect(page.getByText("Open incidents")).toBeVisible();
    await expect(page.getByRole("heading", { name: `${openIds.length} open incidents` })).toHaveCount(0);
    await page.screenshot({ path: "test-results/stage4-overview.png" });

    await page.goto("/incidents");
    await expect(page.getByRole("heading", { name: "Active incidents" })).toBeVisible();
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect(page.getByText(`${openIds.length} open incidents`)).toBeVisible();
    const firstIncident = page.locator("a.table-title").first();
    await expect(firstIncident).toBeVisible();
    await expect(page.locator(".live-id").filter({ hasText: openIds[0] })).toBeVisible();
    await page.screenshot({ path: "test-results/stage4-incidents.png" });
    await firstIncident.click();
    await expect(page.getByText("Verified evidence")).toBeVisible();
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect(page.getByText(openIds[0])).toBeVisible();
    await page.screenshot({ path: "test-results/stage4-incident-detail.png" });

    const anomalies = await page.request.get("/api/v1/anomalies?limit=500");
    expect(anomalies.status()).toBe(200);
    const anomalyPayload = (await anomalies.json()) as { total?: number; items?: unknown[] };
    await page.goto("/copilot?view=anomalies");
    await expect(page.getByRole("heading", { name: "Anomaly intelligence" })).toBeVisible();
    await expect(page.getByText("Live backend anomalies")).toBeVisible();
    if ((anomalyPayload.total ?? 0) > 0) {
      await expect(page.getByRole("heading", { name: "Recent anomalies" })).toBeVisible();
    } else {
      await expect(page.getByText("No live anomalies")).toBeVisible();
    }
    await expect(page.getByText("LIVE BACKEND", { exact: true })).toBeVisible();
    await expect(page.getByText("LIVE INCIDENTS", { exact: true })).toBeVisible();
    await page.screenshot({ path: "test-results/stage4-anomalies.png" });

    const storage = await page.evaluate(() => ({
      local: { ...localStorage },
      session: { ...sessionStorage },
    }));
    const blob = JSON.stringify(storage).toLowerCase();
    expect(blob).not.toContain("bearer");
    expect(blob).not.toContain("access_token");
    expect(blob).not.toContain("sentinel_session");
  });
});
