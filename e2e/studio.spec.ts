import { test, expect } from '@playwright/test';

async function openPanelEditor(page: import('@playwright/test').Page, title: string) {
  await page.getByLabel(`Panel menu ${title}`).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Panel title', { exact: true })).toBeVisible();
}

test('drag, resize, undo and reload a created dashboard', async ({ page }) => {
  await page.goto('/dashboards/new/edit');
  await page.getByLabel('Dashboard title', { exact: true }).fill('Capacity planning');
  await page.getByRole('button', { name: 'Add panel', exact: true }).click();
  await openPanelEditor(page, 'New panel');
  await page.getByLabel('Panel title', { exact: true }).fill('Capacity evidence');
  await page.getByRole('button', { name: 'Back to editor' }).click();
  const panel = page.locator('.dashboard-panel').last();
  const before = await panel.boundingBox();
  const handle = panel.locator('.react-resizable-handle');
  await handle.hover();
  await page.mouse.down();
  await page.mouse.move(before!.x + before!.width + 85, before!.y + before!.height + 70, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await panel.boundingBox())!.height)).toBeGreaterThan(Math.round(before!.height));
  const drag = panel.locator('.panel-drag');
  const box = await drag.boundingBox();
  await page.mouse.move(box!.x + 30, box!.y + 12);
  await page.mouse.down();
  await page.mouse.move(box!.x - 200, box!.y + 220, { steps: 15 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Undo dashboard change' }).click();
  await page.getByRole('button', { name: 'Redo dashboard change' }).click();
  await page.getByRole('button', { name: 'Save dashboard' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Capacity planning', exact: true })).toBeVisible();
});

test('render core workspaces and chart types without runtime errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const path of ['/overview', '/dashboards', '/dashboards/dash-1', '/dashboards/dash-1/edit', '/dashboards/dash-1/settings', '/explore', '/alerts', '/incidents/INC-2041', '/copilot', '/administration']) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    await page.screenshot({ path: `test-results/screen-${path.replace(/\//g, '-')}.png`, fullPage: true });
  }
  await page.goto('/dashboards/dash-1/edit');
  await expect(page.getByText('Edit variables')).toHaveCount(0);
  await openPanelEditor(page, 'Ready nodes');
  for (const type of ['Bar chart', 'Pie', 'Donut', 'Gauge', 'Heatmap', 'Scatter plot', 'Treemap', 'Topology', 'Stat', 'Table', 'Text']) {
    await page.getByLabel('Visualization type').selectOption(type);
    await expect(page.locator('.panel-config')).toBeVisible();
  }
  expect(errors).toEqual([]);
});
