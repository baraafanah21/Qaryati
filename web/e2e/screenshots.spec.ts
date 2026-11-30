import { expect, test, type Page } from '@playwright/test';
import { AUTHOR, EDITOR, signIn } from './support';

// Regenerates the screenshots in web/docs/screenshots (`npm run screenshots`),
// against the Compose stack and the dev seed, like the smoke test.

const SIZES = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

const SCREENS: { name: string; path: string; as?: string; ready: (page: Page) => Promise<void> }[] =
  [
    {
      name: 'search',
      path: '/?q=%D8%A8%D9%8A%D8%AA',
      ready: (page) => expect(page.locator('.village-card').first()).toBeVisible(),
    },
    {
      name: 'village',
      path: '/villages/battir',
      ready: (page) => expect(page.getByRole('heading', { level: 1 })).toBeVisible(),
    },
    {
      name: 'login',
      path: '/login',
      ready: (page) => expect(page.getByRole('heading', { name: 'أهلاً من جديد' })).toBeVisible(),
    },
    {
      name: 'contribute',
      path: '/villages/battir/contribute?kind=population',
      as: AUTHOR,
      ready: (page) => expect(page.getByRole('heading', { name: 'أضف سجل سكان' })).toBeVisible(),
    },
    {
      name: 'editor',
      path: '/editor',
      as: EDITOR,
      ready: (page) => expect(page.locator('.queue-table')).toBeVisible(),
    },
  ];

async function shoot(page: Page, screen: (typeof SCREENS)[number], file: string) {
  if (screen.as) await signIn(page, screen.as);
  await page.goto(screen.path);
  await screen.ready(page);
  await page.waitForLoadState('networkidle');
  // Map tiles fade in.
  await page.waitForTimeout(800);
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth, 'no horizontal scroll').toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  await page.screenshot({ path: `docs/screenshots/${file}.png` });
}

for (const size of SIZES) {
  for (const screen of SCREENS) {
    test(`${screen.name} ${size.name} light`, async ({ browser }) => {
      const page = await browser.newPage({ viewport: size, colorScheme: 'light', locale: 'ar' });
      await shoot(page, screen, `${screen.name}-${size.name}-light`);
      await page.close();
    });
  }
}

for (const name of ['village', 'editor']) {
  test(`${name} desktop dark`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: SIZES[0], colorScheme: 'dark', locale: 'ar' });
    const screen = SCREENS.find((s) => s.name === name);
    if (!screen) throw new Error(name);
    await shoot(page, screen, `${name}-desktop-dark`);
    await page.close();
  });
}
