import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const credsPath = path.join(process.env.TEMP || "", "sentinel-mvp-ad", "credentials.json");
const outDir = path.join(process.cwd(), "docs", "screenshots", "mvp-acceptance");

test.describe("mvp live product screenshots", () => {
  test.skip(process.env.SENTINEL_MVP_E2E !== "1", "MVP live screenshots run only with SENTINEL_MVP_E2E=1");
  test.use({ ignoreHTTPSErrors: true });
  test.setTimeout(240000);

  test("captures authenticated live surfaces", async ({ page }) => {
    fs.mkdirSync(outDir, { recursive: true });
    const creds = JSON.parse(fs.readFileSync(credsPath, "utf8").replace(/^\uFEFF/, "")) as Record<string, string>;
    await page.goto("/login?next=/overview");
    await page.getByRole("link", { name: "Sign in with SSO" }).click();
    await page.getByLabel("Username or email").fill("mvp-admin");
    await page.getByRole("textbox", { name: "Password" }).fill(creds["mvp-admin"]);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible({ timeout: 30000 });
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect(page.getByText("LIVE INCIDENTS", { exact: true })).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading live incidents" })).toHaveCount(0, { timeout: 60000 });
    await page.screenshot({ path: path.join(outDir, "live-command-centre-dark-1440.png"), fullPage: true });

    await page.goto("/dashboards/dash-1");
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect(page.getByText("Loading live telemetry…")).toHaveCount(0, { timeout: 30000 });
    await page.screenshot({ path: path.join(outDir, "live-dashboard-kubernetes-dark-1440.png"), fullPage: true });

    await page.goto("/explore");
    await expect(page.getByRole("heading", { name: "Metrics explorer" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Run query" })).toBeVisible({ timeout: 30000 });
    await page.screenshot({ path: path.join(outDir, "live-explorer-dark-1440.png"), fullPage: true });

    await page.goto("/alerts");
    await expect(page.getByRole("heading", { name: "Alert centre" })).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading live alerts" })).toHaveCount(0, { timeout: 30000 });
    await page.screenshot({ path: path.join(outDir, "live-alerts-dark-1440.png"), fullPage: true });

    await page.goto("/incidents");
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Active incidents" })).toBeVisible({ timeout: 60000 });
    await expect(page.getByText("975 open incidents")).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "live-incidents-dark-1440.png") });
    const firstIncident = page.locator("a.table-title").first();
    await expect(firstIncident).toBeVisible();
    await firstIncident.click();
    await expect(page.getByText("Verified evidence")).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("status", { name: "Loading log evidence" })).toHaveCount(0, { timeout: 30000 });
    await expect(page.getByRole("status", { name: "Loading related resources" })).toHaveCount(0, { timeout: 30000 });
    await page.screenshot({ path: path.join(outDir, "live-investigation-detail-dark-1440.png") });

    await page.goto("/copilot");
    await expect(page.getByRole("heading", { name: "AI Copilot" })).toBeVisible();
    await expect(page.getByRole("status", { name: "Loading live incidents" })).toHaveCount(0, { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "Live incidents" })).toBeVisible();
    await page.screenshot({ path: path.join(outDir, "live-copilot-dark-1440.png") });

    await page.goto("/administration/data-sources");
    await expect(page.getByRole("heading", { name: "Data sources", exact: true })).toBeVisible();
    await expect(page.getByText(/unconfigured|configured|unavailable/i).first()).toBeVisible({ timeout: 15000 });
    await page.screenshot({ path: path.join(outDir, "live-datasources-dark-1440.png"), fullPage: true });

    for (const [id, name] of [
      ["dash-5", "sqlserver"],
      ["dash-9", "kafka"],
      ["dash-8", "elasticsearch"],
      ["dash-6", "postgresql"],
    ] as const) {
      await page.goto(`/dashboards/${id}`);
      await expect(page.getByRole("heading").first()).toBeVisible();
      await page.screenshot({ path: path.join(outDir, `live-dashboard-${name}-dark-1440.png`), fullPage: true });
    }

    const datasources = await page.request.get("/api/v1/datasources");
    expect(datasources.status()).toBe(200);
    const payload = (await datasources.json()) as { items?: Array<{ id?: string; status?: string; configured?: boolean }> };
    fs.writeFileSync(path.join(process.env.TEMP || ".", "sentinel-mvp-datasources.json"), JSON.stringify(payload, null, 2));
  });
});
