import { expect, test } from "@playwright/test";

test("browse workspaces, filter dashboards by technology team and move a dashboard", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/dashboards");
  const workspaces = page.getByRole("navigation", {
    name: "Dashboard workspaces",
  });
  await expect(workspaces).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(".dashboard-group-card")).toHaveCount(9);
  await page.screenshot({
    path: "test-results/dashboard-groups.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("link", { name: /^System Metrics\b/ }).click();
  await expect(
    page
      .locator("tbody")
      .getByRole("link", { name: "Kubernetes Operations", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Technology team", { exact: true }).selectOption("SAP");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(
    page.locator("tbody").getByRole("link", { name: "SAP HANA", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Technology team", { exact: true })
    .selectOption("All technology teams");
  await page
    .getByRole("button", { name: "Rename SQL Server Performance", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Dashboard details" })
    .getByRole("combobox", { name: /Workspace group/ })
    .selectOption("operational-reporting");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(
    page
      .locator("tbody")
      .getByRole("link", { name: "SQL Server Performance", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "Dashboard group path" })
    .getByRole("link", { name: "Technology Workspace" })
    .click();
  await workspaces.getByRole("link", { name: "Operations Workspace" }).click();
  await page.getByRole("link", { name: /Operational Reporting/ }).click();
  await page.reload();
  await expect(
    page
      .locator("tbody")
      .getByRole("link", { name: "SQL Server Performance", exact: true }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("link", { name: "New dashboard", exact: true }),
  ).toHaveAttribute("href", "/dashboards/new/edit?group=operational-reporting");
});
