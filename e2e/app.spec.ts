import { expect, test, type Page } from '@playwright/test';

async function ready(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
}

test('loads the map and the controls without errors or outside requests', async ({ page }) => {
  const errors: string[] = [];
  const outside: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('request', (r) => {
    if (!r.url().startsWith('http://localhost:4173/')) outside.push(r.url());
  });
  await ready(page);
  await expect(page.getByRole('heading', { name: 'Message from the Nile' })).toBeVisible();
  await expect(page.locator('#clock')).toContainText('Currents on 1 Jan 2017');
  await expect(page.getByRole('button', { name: 'Throw the bottles' })).toBeEnabled();
  await expect(page.locator('#kinds input')).toHaveCount(4);
  expect(await page.locator('body').getAttribute('data-engine')).toBe('worker');
  expect(errors).toEqual([]);
  expect(outside).toEqual([]);
});

test('throws bottles, reports where they washed up and plays the trip', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Throw the bottles' }).click();
  await expect(page.locator('#results')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#headline')).toHaveText(/^After 90 days, \d+% have washed up$/);
  const bars = page.locator('#bars .bar');
  expect(await bars.count()).toBeGreaterThan(0);
  // shares add up to 100 % (each rounded)
  const vals = (await page.locator('#bars .val').allTextContents()).map((t) => Number(t.replace('%', '')));
  const sum = vals.reduce((a, b) => a + b, 0);
  expect(sum).toBeGreaterThanOrEqual(96);
  expect(sum).toBeLessThanOrEqual(104);
  await expect(page.locator('#best')).toContainText('The white bottle');
  // scrub to the end: the clock shows the last day
  const slider = page.locator('#time');
  await expect(slider).toBeEnabled();
  await slider.fill((await slider.getAttribute('max')) ?? '0');
  await expect(page.locator('#clock')).toContainText('Day 90');
  await expect(page.locator('#clock')).toContainText('1 Apr 2017');
});

test('choosing another bottle, length and place changes the result', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Rosetta mouth' }).click();
  await expect(page.locator('#where')).toContainText('31.600°N, 30.366°E');
  await page.locator('label.kind', { hasText: 'Water only' }).click();
  await page.locator('#days').selectOption('30');
  await page.locator('#count').selectOption('100');
  await page.getByRole('button', { name: 'Throw the bottles' }).click();
  await expect(page.locator('#headline')).toHaveText(/^After 30 days, /, { timeout: 60_000 });
  await expect(page.locator('#facts')).toContainText('no wind');
});

test('a tap on the sea moves the release point, a tap on land picks the nearest sea', async ({ page }) => {
  await ready(page);
  const map = page.locator('#map');
  const box = await map.boundingBox();
  if (!box) throw new Error('no map');
  // The middle of the default view is open sea in the Levantine basin.
  await map.click({ position: { x: box.width * 0.5, y: box.height * 0.45 } });
  await expect(page.locator('#where')).toContainText('Your spot');
  // Far bottom-left of the view is the Egyptian or Libyan desert.
  await map.click({ position: { x: 20, y: box.height - 90 } });
  await expect(page.locator('#status')).toContainText(/nearest sea|too far inland/);
});

test('races the model against a real buoy', async ({ page }) => {
  await ready(page);
  await page.getByRole('tab', { name: 'Check with real buoys' }).click();
  await expect(page.locator('#buoy option')).not.toHaveCount(0);
  await page.getByRole('button', { name: 'Race the model against it' }).click();
  await expect(page.locator('#buoy-results')).toBeVisible({ timeout: 60_000 });
  const rows = page.locator('#buoy-rows tr');
  await expect(rows).toHaveCount(6);
  await expect(rows.first()).toContainText(/1 day\s*\d+ km\s*\d+ km/);
  await page.getByRole('tab', { name: 'Throw bottles' }).click();
  await expect(page.locator('#pane-bottles')).toBeVisible();
});

test('shows the accuracy figures from the drifter check', async ({ page }) => {
  await ready(page);
  await expect(page.locator('#accuracy .card')).toHaveCount(4);
  await expect(page.locator('#accuracy .card').first()).toContainText(/After 1 day\s*\d+ km/);
  await expect(page.locator('#method')).toContainText('real buoys');
});

test('fits a phone screen without sideways scrolling', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'phone only');
  await ready(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const map = await page.locator('#map').boundingBox();
  const panel = await page.locator('.panel').boundingBox();
  expect(map && panel && panel.y >= map.y + map.height - 1).toBe(true);
});

test('the artifact build runs inside a sandboxed frame like the page viewer', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
  // An opaque-origin frame (sandbox without allow-same-origin) refuses module workers from
  // another origin, so the app must fall back to running on the page.
  await page.setContent(
    '<iframe src="http://localhost:4174/index.html" sandbox="allow-scripts" style="width:1400px;height:860px;border:0"></iframe>',
  );
  const f = page.frameLocator('iframe');
  await expect(f.locator('body')).toHaveAttribute('data-ready', 'true', { timeout: 90_000 });
  await f.getByRole('button', { name: 'Throw the bottles' }).click();
  await expect(f.locator('#headline')).toHaveText(/^After 90 days, \d+% have washed up$/, {
    timeout: 90_000,
  });
  await expect(f.locator('#season')).toContainText('In a typical January');
});
