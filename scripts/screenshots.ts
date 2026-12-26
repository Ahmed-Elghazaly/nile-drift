/**
 * Real renders of the production build for the README (docs/images). Run after
 * `npm run build`, with the preview server on port 4173:
 *   npx vite preview --port 4173 & node scripts/screenshots.ts
 * Set CHROMIUM_PATH to use an installed Chromium.
 */
import { chromium, type Page } from '@playwright/test';

const exe = process.env.CHROMIUM_PATH;
const browser = await chromium.launch(
  exe ? { executablePath: exe, args: ['--no-sandbox', '--headless=new'] } : {},
);
const out = (n: string): string => new URL(`../docs/images/${n}`, import.meta.url).pathname;

async function open(width: number, height: number, scale = 1): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  await page.goto('http://localhost:4173/');
  await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 60_000 });
  return page;
}

async function throwAndScrub(page: Page, fraction: number): Promise<void> {
  await page.click('#run');
  await page.waitForFunction(() => !(document.getElementById('results') as HTMLElement).hidden, null, {
    timeout: 90_000,
  });
  await page.click('#play'); // pause
  const max = Number(await page.getAttribute('#time', 'max'));
  await page.locator('#time').fill(String(Math.round(max * fraction)));
  await page.waitForTimeout(2500); // let the current streaks build up
}

// Desktop, part way through a 90-day trip from the Damietta mouth.
{
  const page = await open(1440, 900);
  await page.locator('#count').selectOption('1000');
  await throwAndScrub(page, 0.33);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: out('hero.jpg'), type: 'jpeg', quality: 86 });
  await page.locator('.panel').screenshot({ path: out('results.jpg'), type: 'jpeg', quality: 88 });
  await page.close();
}

// A plastic bottle for a year: the whole sea.
{
  const page = await open(1440, 900);
  await page.locator('label.kind', { hasText: 'Plastic bottle' }).click();
  await page.locator('#days').selectOption('365');
  await page.click('#view-all');
  await throwAndScrub(page, 1);
  await page.locator('.stage').screenshot({ path: out('year.jpg'), type: 'jpeg', quality: 86 });
  await page.close();
}

// Racing the model against a real buoy.
{
  const page = await open(1440, 900);
  await page.getByRole('tab', { name: 'Check with real buoys' }).click();
  await page.click('#buoy-run');
  await page.waitForFunction(() => !(document.getElementById('buoy-results') as HTMLElement).hidden);
  await page.click('#play');
  const max = Number(await page.getAttribute('#time', 'max'));
  await page.locator('#time').fill(String(max));
  await page.waitForTimeout(2000);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: out('buoy.jpg'), type: 'jpeg', quality: 86 });
  await page.close();
}

// The accuracy section.
{
  const page = await open(1440, 900);
  await page.locator('#about').screenshot({ path: out('accuracy.jpg'), type: 'jpeg', quality: 88 });
  await page.close();
}

// Phone.
{
  const page = await open(412, 915, 2);
  await throwAndScrub(page, 0.5);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: out('phone.jpg'), type: 'jpeg', quality: 82 });
  await page.close();
}

await browser.close();
console.info('screenshots written to docs/images');
