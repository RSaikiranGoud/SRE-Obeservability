import { test, expect, type Page } from "@playwright/test";
import {
  anomalyFixture,
  incidentFixture,
  investigationFixture,
  INCIDENT_ID,
} from "../src/services/backend/fixtures";

const widths = [1920, 1440, 1280, 390] as const;
const themes = ["dark", "light"] as const;
const liveOrigin = "http://127.0.0.1:5174";

const metricsStatusFixture = {
  last_scan: 1800000300,
  error: null,
  failures: {},
  gaps: [],
  retired_resources: [],
  interface_inventories: {},
  unavailable: [],
  baseline_days_requested: 7,
  resolution_seconds: 60,
};

async function setTheme(page: Page, theme: "dark" | "light") {
  const current = await page.locator("html").getAttribute("data-theme");
  if (current !== theme) {
    await page.getByRole("button", { name: "Toggle theme" }).click();
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

async function mockLiveCommandCentre(page: Page) {
  await page.route("**/api/sentinel/auth-config", async (route) => {
    await route.fulfill({ status: 404, body: "" });
  });
  await page.route("**/api/sentinel/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        authenticated: true,
        authorised: true,
        role: "Administrator",
      }),
    });
  });
  await page.route("**/api/v1/incidents*", async (route) => {
    if (route.request().url().includes("/investigation") || /\/api\/v1\/incidents\/[0-9a-f-]{36}/i.test(route.request().url())) {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [incidentFixture] }),
    });
  });
  await page.route("**/api/v1/anomalies?**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [anomalyFixture], total: 1 }),
    });
  });
  await page.route("**/api/v1/metrics/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(metricsStatusFixture),
    });
  });
  await page.route(`**/api/v1/incidents/${INCIDENT_ID}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ...incidentFixture,
        history: [{ at: 1800000000, event: "detected", data: { anomaly: anomalyFixture } }],
        correlation: {
          group_id: INCIDENT_ID,
          primary_id: INCIDENT_ID,
          role: "primary",
          related_ids: [INCIDENT_ID],
          reason: "shared_workload_identity",
          timeline: [
            {
              id: INCIDENT_ID,
              category: "memory_growth",
              first_detected: 1800000000,
              last_detected: 1800000300,
              summary: "Memory growing",
            },
          ],
          operator_notification: "primary",
          correlated_at: 1800000300,
        },
      }),
    });
  });
  await page.route(`**/api/v1/incidents/${INCIDENT_ID}/investigation`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(investigationFixture),
    });
  });
  await page.route("**/api/v1/alerts", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        status: "ok",
        environment: "aurowise",
        total: 1,
        items: [
          {
            id: "alert-crashloop",
            name: "KubePodCrashLooping",
            resource: "demo/api",
            severity: "Critical",
            environment: "aurowise",
            firstSeen: "2026-12-01T10:00:00Z",
            duration: "1h 0m",
            state: "Firing",
            owner: "Unavailable",
            incidentId: INCIDENT_ID,
            value: "Pod is crash looping",
          },
        ],
      }),
    });
  });
  await page.route("**/api/v1/telemetry/catalogue", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "live_api_disabled" }),
    });
  });
  await page.route("**/api/v1/telemetry/query**", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "live_api_disabled" }),
    });
  });
  await page.route("**/api/v1/inventory**", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "live_api_disabled" }),
    });
  });
  await page.route(`**/api/v1/incidents/${INCIDENT_ID}/logs`, async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "live_api_disabled" }),
    });
  });
  const modelCatalogue = {
    default_provider: "litellm",
    lab_grok_enabled: false,
    models: [
      { id: "deterministic", provider: "deterministic", model: null, available: true, label: "Deterministic playbooks", display_name: "Deterministic playbooks", default: false },
      { id: "litellm", provider: "litellm", model: "gemini/gemini-3.5-flash-lite", available: true, label: "gemini/gemini-3.5-flash-lite", display_name: "Gemini 3.5 Flash-Lite", default: true },
      { id: "grok-4.7", provider: "grok", model: "grok-4.7", available: false, selectable: false, label: "Grok 4.7", display_name: "Grok 4.7", availability: "unavailable", configuration: "Grok 4.7 is approved for operator-selected lab use, but the official SDK runtime is not ready. Gemini 3.5 Flash-Lite remains the live default." },
    ],
  };
  await page.route("**/api/v1/investigation/models", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(modelCatalogue),
    });
  });
  await page.route("**/api/v1/copilot/models", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(modelCatalogue),
    });
  });
  await page.route("**/api/v1/copilot/conversations", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [] }),
    });
  });
}

async function expectCommandCentreLayout(page: Page) {
  await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByLabel("Command summary").locator(".eyebrow").filter({ hasText: "What is broken" })).toBeVisible();
  await expect(page.getByLabel("Command summary").locator(".eyebrow").filter({ hasText: "What is the impact" })).toBeVisible();
  await expect(page.getByLabel("Command summary").locator(".eyebrow").filter({ hasText: "What to do next" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Estate summary" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test.describe("command centre visual baseline", () => {
  test.setTimeout(180000);

  test("keeps the approved demo overview at operational widths and themes", async ({ page }) => {
    await page.goto("/overview");
    await expectCommandCentreLayout(page);
    await expect(page.getByRole("heading", { name: "Active incidents" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Firing alerts" })).toBeVisible();
    await expect(page.getByText("INC-2041").first()).toBeVisible();

    for (const theme of themes) {
      await setTheme(page, theme);
      for (const width of widths) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        await page.goto("/overview");
        await expectCommandCentreLayout(page);
        await page.screenshot({
          path: `test-results/command-centre-demo-${theme}-${width}.png`,
          fullPage: true,
        });
      }
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    await setTheme(page, "dark");
    await page.goto("/overview");
    await expect(page.locator(".command-centre")).toHaveScreenshot("command-centre-demo-dark-1440.png", {
      mask: [page.locator(".refresh-timestamp")],
    });
    await setTheme(page, "light");
    await expect(page.locator(".command-centre")).toHaveScreenshot("command-centre-demo-light-1440.png", {
      mask: [page.locator(".refresh-timestamp")],
    });
  });

  test("keeps the restored live overview without mixing demonstration incidents", async ({
    page,
  }) => {
    await mockLiveCommandCentre(page);
    await page.goto(`${liveOrigin}/overview`);
    await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible({ timeout: 30000 });
    await expectCommandCentreLayout(page);
    await expect(page.getByRole("heading", { name: "Current verified faults" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Historical review queue" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Current anomalies" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Latest investigation findings" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "RCA evidence", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recommended next actions" })).toBeVisible();
    await expect(page.getByText("KubePodCrashLooping")).toBeVisible();
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect(page.getByText("Memory growing").first()).toBeVisible();
    await expect(page.getByText("Search incidents…")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Active incidents" })).toHaveCount(0);

    for (const theme of themes) {
      await setTheme(page, theme);
      for (const width of widths) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
        await page.goto(`${liveOrigin}/overview`);
        await expectCommandCentreLayout(page);
        await expect(page.getByText("INC-2041")).toHaveCount(0);
        await page.screenshot({
          path: `test-results/command-centre-live-${theme}-${width}.png`,
          fullPage: true,
        });
      }
    }

    await page.setViewportSize({ width: 1440, height: 1000 });
    await setTheme(page, "dark");
    await page.goto(`${liveOrigin}/overview`);
    await expect(page.getByRole("heading", { name: "Operations command centre" })).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("heading", { name: "Recommended next actions" })).toBeVisible();
    await expect(page.locator(".command-centre")).toHaveScreenshot("command-centre-live-dark-1440.png", {
      mask: [page.locator(".refresh-timestamp")],
    });
    await setTheme(page, "light");
    await expect(page.getByRole("heading", { name: "Recommended next actions" })).toBeVisible();
    await expect(page.locator(".command-centre")).toHaveScreenshot("command-centre-live-light-1440.png", {
      mask: [page.locator(".refresh-timestamp")],
    });

    await page.setViewportSize({ width: 1440, height: 1000 });
    await setTheme(page, "dark");
    await page.goto(`${liveOrigin}/incidents`);
    await expect(page.getByRole("heading", { name: "Active incidents" })).toBeVisible();
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/live-incidents-1440.png", fullPage: true });

    await page.goto(`${liveOrigin}/incidents/${INCIDENT_ID}`);
    await expect(page.getByRole("heading", { name: "Stored investigation" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recovery and correlation" })).toBeVisible();
    await expect(page.getByText("Recovery status: Active")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Incident timeline" })).toBeVisible();
    await expect(page.getByText("Primary root cause")).toBeVisible();
    await expect(page.getByText("Investigate and reinvestigate are limited to Operators and Administrators.")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/live-incident-detail-1440.png", fullPage: true });

    await page.goto(`${liveOrigin}/copilot?view=anomalies`);
    await expect(page.getByRole("heading", { name: "Anomaly intelligence" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Recent anomalies" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/live-anomalies-1440.png", fullPage: true });

    await page.goto(`${liveOrigin}/copilot?incident=${INCIDENT_ID}`);
    await expect(page.getByRole("heading", { name: "AI Copilot", exact: true, level: 1 })).toBeVisible();
    await expect(page.getByText("LIVE AI · READ ONLY")).toBeVisible();
    await expect(page.getByLabel("AI model")).toBeVisible();
    await expect(page.getByLabel("AI model")).toHaveValue("Gemini 3.5 Flash-Lite");
    await expect(page.getByLabel("AI model").locator("option", { hasText: "Grok 4.7" })).toHaveCount(0);
    await expect(page.getByText("Grok 4.7 is approved for operator-selected lab use, but the official SDK runtime is not ready.")).toBeVisible();
    await expect(page.getByText("Root cause hypotheses")).toHaveCount(0);
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/live-copilot-1440.png", fullPage: true });

    await page.goto(`${liveOrigin}/alerts`);
    await expect(page.getByRole("heading", { name: "Alert centre" })).toBeVisible();
    await expect(page.getByText("KubePodCrashLooping")).toBeVisible();
    await expect(page.getByRole("button", { name: /Acknowledge/ })).toHaveCount(0);
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/live-alerts-1440.png", fullPage: true });

    await page.goto(`${liveOrigin}/dashboards/dash-1`);
    await expect(page.getByRole("heading", { name: "Kubernetes Operations" })).toBeVisible();
    await expect(page.getByText("36 nodes")).toHaveCount(0);
    await expect(page.getByText("elasticsearch-0")).toHaveCount(0);
    await expect(page.getByText("Memory pressure on worker-03")).toHaveCount(0);
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await expect(page.getByText("Demonstration values were not loaded").first()).toBeVisible();
    await page.screenshot({ path: "test-results/live-dashboard-1440.png", fullPage: true });

    await page.goto(`${liveOrigin}/explore`);
    await expect(page.getByRole("heading", { name: "Metrics explorer" })).toBeVisible();
    await expect(page.getByText("INC-2041")).toHaveCount(0);
    await page.screenshot({ path: "test-results/live-explorer-1440.png", fullPage: true });
  });
});
