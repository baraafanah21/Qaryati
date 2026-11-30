import { expect, test } from '@playwright/test';
import { AUTHOR, EDITOR, fillPopulation, signIn, submitLogin } from './support';

// Needs the Compose stack and the dev seed (web/README.md, "End-to-end").

test('search, open a village, sign in, submit a claim', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('ابحث باسم القرية').fill('بتير');
  // Debounced: the URL follows the box, then the result appears.
  await expect(page).toHaveURL(/q=/);
  const result = page.getByRole('link', { name: /^بتير/ }).first();
  await expect(result).toBeVisible();
  await result.click();

  await expect(page.getByRole('heading', { level: 1, name: 'بتير' })).toBeVisible();
  await expect(page.getByText('© OpenStreetMap contributors')).toBeVisible();
  await page.getByRole('link', { name: 'ساهم بمعلومة', exact: true }).click();

  // Anonymous: sent to the login page, then back to the contribute form.
  await expect(page).toHaveURL(/\/login\?next=/);
  await submitLogin(page, AUTHOR);
  await expect(page).toHaveURL(/\/villages\/battir\/contribute/);
  await expect(page.getByRole('heading', { name: 'أضف سجل سكان' })).toBeVisible();

  await fillPopulation(page);
  await page.getByRole('button', { name: 'أرسل للمراجعة' }).click();

  await expect(page.getByRole('heading', { name: 'أُرسلت للمراجعة' })).toBeVisible();
  await page.getByRole('link', { name: 'شوف معلومتك المعلّقة' }).click();
  await expect(page).toHaveURL(/\/claims\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'معلومتك بانتظار المراجعة' })).toBeVisible();
  await expect(page.getByText('غير موثّقة')).toBeVisible();
});

test('an editor cannot verify their own claim, and sees why', async ({ page }) => {
  await signIn(page, EDITOR);
  await page.goto('/villages/battir/contribute?kind=population');
  await fillPopulation(page);
  await page.getByRole('button', { name: 'أرسل للمراجعة' }).click();
  const link = page.getByRole('link', { name: 'شوف معلومتك المعلّقة' });
  const claimId = (await link.getAttribute('href'))?.split('/').pop() ?? '';

  await page.goto(`/editor?claim=${claimId}`);
  await expect(page.getByText('أنت أضفت هاي المعلومة')).toBeVisible();
  await page.getByRole('button', { name: 'توثيق ونشر' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'ما بتقدر توثّق معلومة أنت أضفتها. لازم محرر ثاني.',
  );
});
