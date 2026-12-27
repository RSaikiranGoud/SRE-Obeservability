import { expect, test } from "@playwright/test";

test("review, map, inspect and round-trip a Grafana dashboard", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/dashboards");
  await page.getByText("Import dashboard", { exact: true }).click();
  await page.getByRole("button", { name: "Grafana JSON", exact: true }).click();
  const types = [
    "timeseries",
    "stat",
    "gauge",
    "bargauge",
    "table",
    "piechart",
    "plugin-panel",
  ];
  await page.getByLabel("Paste Grafana JSON").fill(
    JSON.stringify({
      title: "Cluster migration",
      uid: "mixed-migration",
      schemaVersion: 39,
      datasource: "lab-prom",
      templating: {
        list: [
          {
            name: "node",
            type: "custom",
            query: "worker-03,worker-02",
            current: { value: "worker-03" },
          },
        ],
      },
      panels: types.map((type, index) => ({
        id: index + 1,
        title: `Imported ${type}`,
        type,
        gridPos: {
          x: (index % 2) * 12,
          y: Math.floor(index / 2) * 16,
          w: 12,
          h: 16,
        },
        options: { pieType: "donut" },
        targets: [
          {
            expr: 'node_memory_MemAvailable_bytes{instance="$node"}',
            refId: "A",
          },
          { expr: "retained_hidden_metric", hide: true, refId: "B" },
        ],
      })),
    }),
  );
  await page.getByRole("button", { name: "Review migration" }).click();
  await expect(page.getByText("Unsupported", { exact: true })).toBeVisible();
  await page.getByLabel("Map lab-prom").selectOption("Prometheus / prod");
  await page.getByRole("button", { name: "Confirm Grafana import" }).click();
  await expect(
    page.getByRole("heading", { name: "Cluster migration", exact: true, level: 1 }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("meter")).toBeVisible();
  await page.getByText("node", { exact: true }).click();
  await page.getByLabel("worker-02", { exact: true }).check();
  const trend = page
    .locator(".dashboard-panel")
    .filter({
      has: page.getByRole("heading", { name: "Imported timeseries" }),
    });
  await trend.getByLabel("Panel menu Imported timeseries").click();
  await trend.getByRole("button", { name: "Inspect query" }).click();
  await expect(page.getByText(/instance="worker-02"/)).toBeVisible();
  await expect(page.getByText(/retained_hidden_metric/)).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("link", { name: "Edit dashboard" }).click();
  await page.getByLabel("Panel menu Imported timeseries").click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByText("Grafana query targets")).toBeVisible();
  await page.getByRole("button", { name: "Back to editor" }).click();
  await page.getByRole("button", { name: "Save dashboard" }).click();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Imported gauge" }),
  ).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export", exact: true }).click(),
  ]);
  const file = await download.path();
  if (!file) throw new Error("Missing dashboard export");
  await page.goto("/dashboards");
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByRole("status")).toContainText(
    "Imported Cluster migration.",
  );
});

test("dashboard readability at both requested widths and themes", async ({
  page,
}) => {
  test.setTimeout(90_000);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const theme of ["light", "dark"]) {
      await page.goto("/dashboards/dash-1");
      await expect(
        page.getByRole("heading", {
          name: "Kubernetes Operations",
          exact: true,
        }),
      ).toBeVisible({ timeout: 30_000 });
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        /light|dark/,
      );
      if ((await page.locator("html").getAttribute("data-theme")) !== theme)
        await page.getByRole("button", { name: "Toggle theme" }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(
        page.getByRole("heading", { name: "Container restarts by pod" }),
      ).toBeVisible();
      await expect(
        page.locator(".headline-values strong").first(),
      ).toContainText("36");
      await expect(page.locator(".dashboard-chrome-bar h1")).toHaveCSS(
        "font-size",
        "20px",
      );
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
      await page.screenshot({
        path: `test-results/dashboard-${width}-${theme}.png`,
        fullPage: true,
        animations: "disabled",
      });
    }
  }
  await page.goto("/dashboards/dash-5/edit");
  await expect(
    page.getByRole("heading", { name: "Blocking over time" }),
  ).toBeVisible({ timeout: 30_000 });
  await page.screenshot({
    path: "test-results/sql-studio.png",
    fullPage: true,
    animations: "disabled",
  });
});
