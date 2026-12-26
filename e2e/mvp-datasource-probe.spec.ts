import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const credsPath = path.join(process.env.TEMP || "", "sentinel-mvp-ad", "credentials.json");

test.describe("mvp datasource probe", () => {
  test.skip(process.env.SENTINEL_MVP_E2E !== "1", "MVP live probe runs only with SENTINEL_MVP_E2E=1");
  test.use({ ignoreHTTPSErrors: true });
  test.setTimeout(120000);

  test("records live datasource catalogue status", async ({ page }) => {
    const creds = JSON.parse(fs.readFileSync(credsPath, "utf8").replace(/^\uFEFF/, "")) as Record<string, string>;
    await page.goto("/login?next=/administration/data-sources");
    await page.getByRole("link", { name: "Sign in with SSO" }).click();
    await page.getByLabel("Username or email").fill("mvp-admin");
    await page.getByRole("textbox", { name: "Password" }).fill(creds["mvp-admin"]);
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("heading", { name: "Data sources", exact: true })).toBeVisible({ timeout: 30000 });
    const response = await page.request.get("/api/v1/datasources");
    const body = await response.text();
    fs.writeFileSync(
      path.join(process.env.TEMP || ".", "sentinel-mvp-datasources-probe.json"),
      JSON.stringify({ status: response.status(), body: body.slice(0, 2000) }, null, 2),
    );
    expect(response.status()).toBeGreaterThan(0);
  });
});
