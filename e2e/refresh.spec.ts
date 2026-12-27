import { expect, test } from "@playwright/test";

test("command centre and dashboards share standardised refresh controls", async ({
  page,
}) => {
  await page.goto("/overview");
  await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh now" })).toBeVisible();
  await expect(page.getByLabel("Auto refresh")).toHaveValue("30s");
  await expect(page.getByLabel("Auto refresh").locator("option")).toHaveText([
    "Off",
    "15s",
    "30s",
    "1m",
    "5m",
    "15m",
  ]);
  await expect(page.locator(".refresh-timestamp")).toBeVisible();
  await expect(page.locator(".refresh-status")).toBeVisible();

  await page.getByRole("button", { name: "Refresh now" }).click();
  await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible();
  await expect(page.locator(".refresh-status")).toHaveText(/Live|Refreshing|Paused|Stale|Unavailable/);

  await page.getByLabel("Auto refresh").selectOption("Off");
  await expect(page.locator(".refresh-status")).toHaveText("Paused");
  await page.getByLabel("Auto refresh").selectOption("30s");

  await page.goto("/dashboards/dash-1");
  await expect(page.getByRole("heading", { name: "Kubernetes Operations" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh now" })).toHaveCount(1);
  await expect(page.getByLabel("Auto refresh")).toHaveCount(1);
  await expect(page.getByLabel("Auto refresh")).toHaveValue("30s");
});
