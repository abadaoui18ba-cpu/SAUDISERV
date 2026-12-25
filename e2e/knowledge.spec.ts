import { expectNoSidewaysScroll } from './support/flows';
import { expect, test } from './support/test';

test('the knowledge center is read in Arabic and in English, each at its own address', async ({ page }) => {
  await page.goto('/knowledge');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.getByRole('heading', { level: 1, name: 'مركز المعرفة' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  await page.getByRole('link', { name: /طريقة أخذ مقاسات الثوب/ }).click();
  await expect(page).toHaveURL(/\/knowledge\/how-to-take-thobe-measurements$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/knowledge\/how-to-take-thobe-measurements$/);
  await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute('href', /\/en\/knowledge\/how-to-take-thobe-measurements$/);
  await expect(page.getByRole('heading', { name: 'الجواب المختصر' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'أسئلة شائعة' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The other language is at the other address.
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/knowledge\/how-to-take-thobe-measurements$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByRole('heading', { level: 1, name: /How to measure/ })).toBeVisible();
  await page.getByRole('button', { name: 'العربية' }).click();
  await expect(page).toHaveURL(/\/knowledge\/how-to-take-thobe-measurements$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('an address says its language to a first visitor, and search engines find every page', async ({ page, request }) => {
  await page.goto('/en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('one thread');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en$/);
  // Switching leaves /en for the Arabic home page.
  await page.getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page).not.toHaveURL(/\/en$/);
  await page.goto('/en');
  await page.getByRole('link', { name: 'Knowledge center' }).click();
  await expect(page).toHaveURL(/\/en\/knowledge$/);

  const sitemap = await (await request.get('/sitemap.xml')).text();
  for (const path of ['/en<', '/knowledge<', '/en/knowledge/thobe-styles-across-the-gulf<']) expect(sitemap).toContain(path);
  expect((await request.get('/knowledge/no-such-article')).status()).toBe(404);
  expect(await (await request.get('/llms.txt')).text()).toContain('/en/knowledge/tailoring-shop-software-guide');
  // A wide table scrolls in its own box, never the page.
  await page.goto('/knowledge/tailor-shop-whatsapp-message-templates');
  await expect(page.getByRole('table')).toBeVisible();
  await expectNoSidewaysScroll(page);
});
