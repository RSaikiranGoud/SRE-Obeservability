import { test, expect } from '@playwright/test';
test('primary screens, shell preferences and responsive layouts',async({page})=>{
 await page.goto('/');await expect(page.getByRole('heading',{name:'Operations command centre'})).toBeVisible();
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 await page.getByRole('button',{name:'Collapse navigation'}).click();await page.getByRole('button',{name:'Expand navigation'}).click();await page.getByRole('button',{name:'Toggle theme'}).click();await expect(page.locator('html')).toHaveAttribute('data-theme','light');
 for(const [path,title] of [['/dashboards','Dashboard catalogue'],['/explore','Metrics explorer'],['/alerts','Alert centre'],['/incidents','Active incidents'],['/copilot','AI Copilot'],['/administration','Administration'],['/setup','First-time setup']]){await page.goto(path);await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();}
 await page.goto('/dashboards');await expect(page.getByRole('button',{name:'Global time range'})).toHaveCount(0);await expect(page.getByRole('button',{name:'AI Mode'})).toHaveCount(0);await expect(page.getByLabel('Auto refresh')).toHaveCount(0);
 await page.goto('/overview');await expect(page.getByRole('button',{name:'Global time range'})).toHaveCount(0);await expect(page.getByRole('button',{name:'AI Mode'})).toBeVisible();await expect(page.getByLabel('Auto refresh')).toBeVisible();
 await page.goto('/explore');await expect(page.getByRole('button',{name:'Global time range'})).toBeVisible();await expect(page.getByRole('button',{name:'AI Mode'})).toBeVisible();
 await page.goto('/dashboards/dash-1');await expect(page.getByRole('button',{name:'Global time range'})).toBeVisible();await expect(page.getByRole('button',{name:'AI Mode'})).toBeVisible();await expect(page.getByLabel('Auto refresh')).toBeVisible();
 await page.getByLabel('Datacenter: All').click();await expect(page.getByText('Multiple values supported').first()).toBeVisible();await page.getByRole('heading',{name:'Kubernetes Operations'}).click();await expect(page.locator('details.variable-select[open]')).toHaveCount(0);
 for(const width of [1920,1440,1280,1024]){await page.setViewportSize({width,height:1000});await page.goto('/overview');await expect(page.getByRole('heading',{name:'Operations command centre'})).toBeVisible();await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:`test-results/overview-${width}.png`,fullPage:true});}
});
test('catalogue, favourites and persistent dashboard editing',async({page})=>{
 await page.goto('/dashboards');await page.getByRole('textbox',{name:'Search dashboards, tags…'}).fill('Kubernetes Operations');await expect(page.locator('tbody tr')).toHaveCount(1);await page.getByRole('button',{name:'Favourite Kubernetes Operations',exact:true}).click();await page.getByRole('link',{name:'Kubernetes Operations',exact:true}).last().click();await page.getByRole('link',{name:'Edit dashboard'}).click();await page.getByLabel('Dashboard title',{exact:true}).fill('Production investigation');await page.getByRole('button',{name:'Add panel',exact:true}).click();await page.getByLabel('Panel menu New panel').click();await page.getByRole('button',{name:'Edit',exact:true}).click();await page.getByLabel('Panel title',{exact:true}).fill('Memory evidence');await page.getByRole('button',{name:'Back to editor'}).click();await page.getByRole('button',{name:'Save dashboard'}).click();await page.reload();await expect(page.getByRole('heading',{name:'Production investigation',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Memory evidence',exact:true})).toBeVisible();
});
test('query, alert acknowledgement, incident lifecycle and notes',async({page})=>{
 await page.goto('/explore');await page.getByRole('button',{name:'Run query',exact:true}).click();await expect(page.getByRole('button',{name:'Run query',exact:true})).toBeEnabled();
 await page.goto('/alerts');await page.getByLabel('Filter alert severity').selectOption('Critical');await page.getByRole('button',{name:'Acknowledge Node memory pressure',exact:true}).click();await expect(page.getByRole('status')).toContainText('acknowledged');
 await page.goto('/incidents/INC-2041');await page.getByLabel('Incident status').selectOption('Identified');await page.getByLabel('Investigation note').fill('Checked the memory limit.');await page.getByRole('button',{name:'Add note'}).click();await page.reload();await expect(page.getByLabel('Incident status')).toHaveValue('Identified');await expect(page.getByText(/Checked the memory limit/)).toBeVisible();
});
test('keyboard skip link, theme focus and filter controls',async({page})=>{
 await page.goto('/alerts');
 await expect(page.getByRole('heading',{name:'Alert centre'})).toBeVisible();
 await page.keyboard.press('Tab');
 await expect(page.getByRole('link',{name:'Skip to workspace'})).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page.locator('#main')).toBeFocused();
 await page.getByRole('textbox',{name:'Search alerts…'}).focus();
 await expect(page.getByRole('textbox',{name:'Search alerts…'})).toBeFocused();
 await page.getByLabel('Filter alert severity').focus();
 await expect(page.getByLabel('Filter alert severity')).toBeFocused();
 await page.getByRole('button',{name:'Toggle theme'}).focus();
 await expect(page.getByRole('button',{name:'Toggle theme'})).toBeFocused();
 await page.keyboard.press('Enter');
 await expect(page.locator('html')).toHaveAttribute('data-theme','light');
});
test('contextual AI, Copilot and administrative preferences',async({page})=>{
 await page.goto('/overview');await page.getByRole('button',{name:'AI Mode'}).click();await expect(page.getByRole('complementary',{name:'Contextual AI intelligence'})).toBeVisible();await page.getByRole('button',{name:'Close AI panel'}).click();await page.goto('/copilot');await page.getByRole('button',{name:'Why did Elasticsearch memory usage increase?'}).click();await expect(page.getByText('Root cause hypotheses',{exact:true})).toBeVisible();await page.goto('/administration/platform-settings');await page.getByLabel('Default timezone',{exact:true}).fill('Europe/London');await page.getByRole('button',{name:'Save preferences'}).click();await page.reload();await expect(page.getByLabel('Default timezone',{exact:true})).toHaveValue('Europe/London');
});
