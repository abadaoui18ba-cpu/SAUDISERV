import { expect, test } from '@playwright/test';
import { expectNoSidewaysScroll, signInAsDemoOwner } from './support/flows';

// These tests only read the demo shop: its figures change with the other tests, so they check
// what the dashboard shows and where it leads, not the numbers (the full day checks those).
test.describe('the owner’s dashboard', () => {
  test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

  test('shows the day’s figures, suggestions, workshop and sales, in Arabic and English', async ({ page }) => {
    await page.goto('/dashboard');
    const figures = page.getByLabel('أرقام اليوم');
    for (const name of ['طلبات مفتوحة', 'مستحقة اليوم', 'متأخرة', 'جاهزة للاستلام', 'بروفات اليوم', 'مبيعات هذا الأسبوع']) {
      await expect(figures.getByRole('link', { name })).toBeVisible();
    }
    for (const name of ['اقتراحات', 'خط الإنتاج، عدد القطع في كل مرحلة', 'تحتاج متابعة', 'حمل العمل الآن مقابل الطاقة اليومية', 'بروفات اليوم', 'تصاميم معلّقة', 'جاهزة للاستلام']) {
      await expect(page.getByRole('region', { name })).toBeVisible();
    }
    // The pipeline names every stage from order taken to ready, with its pieces.
    await expect(page.getByRole('region', { name: 'خط الإنتاج، عدد القطع في كل مرحلة' }).getByRole('listitem')).toHaveCount(7);

    // Twelve weeks of sales: a column per week to hover or focus, and the same figures in a table.
    const sales = page.getByRole('region', { name: 'المبيعات، آخر 12 أسبوعاً (ر.س)' });
    await expect(sales.getByRole('img', { name: /^هذا الأسبوع: / })).toBeAttached();
    await sales.getByText('اعرض الأرقام').click();
    await expect(sales.getByRole('table').getByRole('row')).toHaveCount(13);
    await expectNoSidewaysScroll(page);

    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Suggestions' })).toBeVisible();
    await expect(page.getByLabel('Today’s figures').getByRole('link', { name: 'Sales this week' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Workshop pipeline, pieces per stage' })).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test('opens what each figure counts', async ({ page }) => {
    await page.goto('/dashboard');
    await page.getByLabel('أرقام اليوم').getByRole('link', { name: 'متأخرة' }).click();
    await expect(page).toHaveURL(/\/orders\?f=late$/);
    await page.goBack();
    await page.getByLabel('أرقام اليوم').getByRole('link', { name: 'جاهزة للاستلام' }).click();
    await expect(page).toHaveURL(/\/orders\?f=ready$/);
    await page.goBack();
    await page.getByRole('region', { name: 'خط الإنتاج، عدد القطع في كل مرحلة' }).getByRole('link', { name: 'افتح لوحة الإنتاج' }).click();
    await expect(page).toHaveURL(/\/board$/);
  });

  test('starts a new order at the counter, or in four steps on a phone', async ({ page, isMobile }) => {
    await page.goto('/dashboard');
    await page.getByRole('main').getByRole('link', { name: /^طلب جديد/ }).click();
    await expect(page).toHaveURL(isMobile ? /\/take$/ : /\/orders\/new$/);
  });
});
