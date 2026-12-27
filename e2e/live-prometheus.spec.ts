import { expect, test } from "@playwright/test";

test("renders cluster Prometheus data and keeps the demo separate", async ({ page, request }) => {
  test.skip(process.env.SENTINEL_LIVE_E2E !== "1", "Requires the Kubernetes Prometheus proxy");
  test.setTimeout(90_000);
  await page.goto("/explore?view=live&metric=ready-nodes");
  await expect(page.getByRole("heading", { name: "Live Prometheus", exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel("Live metric summary").locator("strong").first()).toHaveText(/^\d+ nodes$/, { timeout: 20_000 });
  await page.getByRole("button", { name: "Show samples" }).click();
  await expect(page.getByRole("columnheader", { name: "Timestamp (UTC)" })).toBeVisible();
  await expect(page.locator("tbody tr").first()).toContainText(/^\d{4}-\d{2}-\d{2}T/);
  await page.getByRole("button", { name: "Node CPU usage" }).click();
  await expect(page.getByRole("img", { name: /Node CPU usage/ })).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: "test-results/live-prometheus.png", fullPage: true, animations: "disabled" });
  await page.getByRole("link", { name: "Demo explorer" }).click();
  await expect(page.getByRole("heading", { name: "Metrics explorer", exact: true })).toBeVisible();
  expect((await request.get("/api/v1/query?query=up")).status()).toBe(404);
  expect((await request.get("/api/telemetry/live?metric=arbitrary&start=1796205000&end=1796205060&step=30")).status()).toBe(400);
});
