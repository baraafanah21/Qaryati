import { expect, type Page } from '@playwright/test';

/** The dev seed's accounts (src/seed/README.md); development only. */
export const SEED_PASSWORD = 'qaryati-seed-password';
export const AUTHOR = 'seed-author@qaryati.test';
export const EDITOR = 'seed-editor@qaryati.test';

/** Fills the login form the page is on and waits to leave it. */
export async function submitLogin(page: Page, email: string): Promise<void> {
  await expect(page.getByRole('heading', { name: 'أهلاً من جديد' })).toBeVisible();
  await page.getByLabel('البريد الإلكتروني').fill(email);
  await page.getByLabel('كلمة السر').fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'دخول', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

export async function signIn(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await submitLogin(page, email);
}

/** Fills the population form with a value unique to this run, so it is never a duplicate. */
export async function fillPopulation(page: Page): Promise<void> {
  const population = String(1000 + Math.floor(Math.random() * 900_000));
  const year = String(1800 + Math.floor(Math.random() * 200));
  await page.getByLabel('عدد السكان').fill(population);
  await page.getByLabel('السنة').fill(year);
  await page.getByLabel('نوع العد').selectOption('ESTIMATE');
  await page.getByLabel('ابحث عن مصدر موجود').fill('population series');
  await page.getByRole('button', { name: /^اختر/ }).first().click();
  await expect(page.getByText('مختار')).toBeVisible();
  await page.getByLabel(/أين في المصدر/).fill('e2e smoke test');
}
