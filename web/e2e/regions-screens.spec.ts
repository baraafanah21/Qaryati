import { expect, test, type Page } from '@playwright/test';

// Screenshots of the sourced villages (`npm run db:seed:regions`) in
// web/docs/screens, at 1440 px and device scale factor 2:
//   npx playwright test --project=regions-screens
// Needs the Compose stack, `npm run db:seed` and `npm run db:seed:regions`.

const SCREENS: { file: string; path: string; ready: (page: Page) => Promise<void> }[] = [
  {
    file: 'search-governorate-qalqilya',
    path: '/?governorate=qalqilya',
    ready: (page) => expect(page.locator('.village-card').first()).toBeVisible(),
  },
  {
    file: 'search-governorate-nablus',
    path: '/?governorate=nablus',
    ready: (page) => expect(page.locator('.village-card').first()).toBeVisible(),
  },
  {
    file: 'village-tammun',
    path: '/villages/tammun',
    ready: (page) => expect(page.getByRole('heading', { level: 1, name: 'طمون' })).toBeVisible(),
  },
  {
    file: 'village-jaba',
    path: '/villages/jaba',
    ready: (page) => expect(page.getByRole('heading', { level: 1, name: 'جبع' })).toBeVisible(),
  },
];

for (const screen of SCREENS) {
  test(screen.file, async ({ browser }) => {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      colorScheme: 'light',
      locale: 'ar',
    });
    await page.goto(screen.path);
    await screen.ready(page);
    await page.waitForLoadState('networkidle');
    // Map tiles fade in.
    await page.waitForTimeout(1200);
    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(scrollWidth, 'no horizontal scroll').toBeLessThanOrEqual(1440);
    await page.screenshot({ path: `docs/screens/${screen.file}.png`, fullPage: true });
    await page.close();
  });
}
