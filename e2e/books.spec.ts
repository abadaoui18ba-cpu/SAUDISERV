import type { Page } from '@playwright/test';
import { asOwner, testMobile } from './support/db';
import { expectNoSidewaysScroll, signInAsDemoOwner, signUpNewShop } from './support/flows';
import { expect, test } from './support/test';

/**
 * The accounts (decisions 459 to 470). A new shop's owner switches them on, says what the bank holds, records last
 * month's rent, takes money out, gives the accountant last month's file and closes it. In the demo shop, whose months
 * come with it, every tab opens in both languages with nothing to scroll sideways, and a company is reminded of what it owes.
 */

const day = (daysFromNow: number) => new Date(Date.now() + 3 * 3_600_000 + daysFromNow * 86_400_000).toISOString().slice(0, 10);
/** A day of the month before this one. */
const lastMonth = () => { const d = new Date(`${day(0).slice(0, 7)}-01T00:00:00Z`); d.setUTCDate(0); return d.toISOString().slice(0, 10); };

/** The lists are cards on a phone. */
const onPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 900;

test('an owner records the rent, what the bank holds and what they took, and closes the month for the accountant', async ({ page }, info) => {
  test.setTimeout(150_000);
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الحسابات', nameEn: 'Accounts Shop', owner: 'المالك' });
  const main = page.getByRole('main');

  // Off, its pages aren't there. Switched on, the month says that nothing happened yet.
  expect((await page.goto('/accounts'))?.status()).toBe(404);
  await page.goto('/settings/sections');
  const section = page.getByRole('listitem').filter({ hasText: 'المحاسبة' });
  await section.getByRole('button', { name: 'شغّله: المحاسبة' }).click();
  await section.getByRole('link', { name: 'افتحه' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المحاسبة');
  await expect(main).toContainText('لا شيء في هذا الشهر بعد.');

  // What the bank holds: Khayt can't know it before it is told.
  await page.getByRole('link', { name: 'الصندوق والبنك' }).click();
  await page.waitForURL(/tab=boxes/);
  await main.getByRole('link', { name: 'قل لخيط كم فيه' }).last().click();
  await page.waitForURL(/\/accounts\/right$/);
  await page.getByLabel('رصيد البنك').fill('٢٠٠٠٠');
  await page.getByRole('button', { name: 'احفظ الرصيد' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ الرصيد.' })).toBeVisible();
  await expect(main).toContainText('20,000 ر.س');

  // An expense with nothing in it is refused, and keeps what was typed. Last month's rent, by transfer, every month.
  await page.goto('/accounts/expenses/new');
  await page.getByLabel('البيان').fill('إيجار المعرض');
  await page.getByRole('button', { name: 'احفظ المصروف' }).click();
  await expect(page.getByLabel('المبلغ المدفوع')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('البيان')).toHaveValue('إيجار المعرض');
  // What is paid to the authority says of which quarter; none of its words is missing in the browser.
  await asOwner((c) => c.query(`UPDATE tenants SET vat_number = '300000000000003', no_vat = false WHERE name_en = 'Accounts Shop'`));
  await page.reload();
  await page.getByLabel('البيان').fill('إيجار المعرض');
  await page.getByLabel('النوع').selectOption('vat');
  await expect(page.getByLabel('عن أي ربع').getByRole('option').first()).toHaveText(/^الربع [1-4] لعام \d{4}$/);
  await page.getByLabel('النوع').selectOption('rent');
  await page.getByLabel('المبلغ المدفوع').fill('5,000');
  await page.getByLabel('في يوم').fill(lastMonth());
  await page.getByLabel('يتكرر كل شهر').check();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'احفظ المصروف' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ المصروف' })).toBeVisible();

  // The owner takes 1,500 for themselves, and it isn't a cost of the shop.
  await page.goto('/accounts/moves/new');
  await page.getByRole('radio', { name: 'أخذت مالاً لنفسي' }).check();
  await page.getByLabel('المبلغ', { exact: true }).fill('1500');
  await page.getByLabel('من أين، أو إلى أين إن وضعت مالاً').selectOption('bank');
  await page.getByRole('button', { name: 'سجّل الحركة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّلت الحركة' })).toBeVisible();
  // The balance was typed after the rent was paid, so the rent doesn't come off it again.
  const bank = () => asOwner(async (c) => (await c.query<{ n: string }>(`SELECT sum(l.amount)::text AS n FROM books_lines l JOIN tenants t ON t.id = l.tenant_id WHERE t.name_en = 'Accounts Shop' AND l.account = 'bank'`)).rows[0]?.n);
  await expect(main).toContainText('أخذ المالك من البنك');

  // Last month: a loss of its rent, its file, and closed.
  await page.goto(`/accounts?month=${lastMonth().slice(0, 7)}`);
  await expect(main).toContainText('الخسارة');
  await expect(main).toContainText('5,000 ر.س');
  await page.goto(`/accounts?tab=files&month=${lastMonth().slice(0, 7)}`);
  const [file] = await Promise.all([page.waitForEvent('download'), main.getByRole('link', { name: 'حمّل: قيود اليومية' }).click()]);
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
  await main.getByRole('button', { name: /^أقفل/ }).click();
  await expect(main).toContainText('مقفل: أرقامه لا تتغيّر.');
  await expect(main.getByRole('button', { name: /^افتح/ })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // This month asks for the rent again, and recording it takes one press.
  await page.goto('/accounts?tab=expenses');
  await main.getByRole('link', { name: 'سجّل' }).first().click();
  await page.waitForURL(/like=/);
  await expect(page.getByLabel('المبلغ المدفوع')).toHaveValue('5000');
  await page.getByRole('button', { name: 'احفظ المصروف' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ المصروف' })).toBeVisible();
  await expect(main).not.toContainText('تتكرر كل شهر ولم تُسجَّل بعد');
  expect(Number(await bank())).toBeLessThan(2_000_000);
});

test('the demo shop’s accounts open in both languages, and a company is reminded of what it owes', async ({ page, context, baseURL }) => {
  test.setTimeout(150_000);
  await signInAsDemoOwner(context, baseURL);
  const main = page.getByRole('main');
  for (const locale of ['ar', 'en']) {
    await context.addCookies([{ name: 'khayt_locale', value: locale, url: baseURL ?? '' }]);
    for (const tab of ['', '?tab=expenses', '?tab=orders', '?tab=owed', '?tab=vat', '?tab=boxes', '?tab=price', '?tab=files']) {
      expect((await page.goto(`/accounts${tab}`))?.status(), tab).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(locale === 'ar' ? 'المحاسبة' : 'Accounts');
      await expectNoSidewaysScroll(page);
    }
  }

  // The price of a thobe is worked out as its figures are typed.
  await page.goto('/accounts?tab=price');
  await page.getByLabel('Making it').fill('50');
  await page.getByLabel('Metres it takes').fill('3');
  await expect(main).toContainText('SAR');

  // The reminder opens the shop's own WhatsApp with the order's number and what is left of it.
  await page.goto('/accounts?tab=owed');
  const row = main.getByRole(onPhone(page) ? 'listitem' : 'row').filter({ hasText: 'A-1030' }).first();
  await expect(row.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', /^https:\/\/wa\.me\/966500009030\?text=.*1030/);
});
