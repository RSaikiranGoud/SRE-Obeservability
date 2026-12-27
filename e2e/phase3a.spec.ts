import { test, expect } from "@playwright/test";

async function setTheme(page: import("@playwright/test").Page, theme: "dark" | "light") {
  const current = await page.locator("html").getAttribute("data-theme");
  if (current !== theme) {
    await page.getByRole("button", { name: "Toggle theme" }).click();
  }
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

for (const theme of ["dark", "light"] as const) {
  test(`Phase 3A demo incident and Copilot screenshots in ${theme} theme`, async ({ page }) => {
    await page.goto("/incidents/INC-2041");
    await expect(page.locator("h1")).toHaveText("Memory pressure on worker-03");
    await setTheme(page, theme);
    await page.screenshot({
      path: `test-results/phase3a-incident-${theme}.png`,
      fullPage: true,
    });

    await page.goto("/copilot");
    await expect(page.getByRole("heading", { name: "AI Copilot", exact: true })).toBeVisible();
    await expect(page.getByText("SIMULATED · READ ONLY")).toBeVisible();
    await setTheme(page, theme);
    await page.screenshot({
      path: `test-results/phase3a-copilot-${theme}.png`,
      fullPage: true,
    });
  });
}
