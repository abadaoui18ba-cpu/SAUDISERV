import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { asOwner, lastText, testMobile, type TestMobile } from './support/db';
import { createCustomer, expectNoSidewaysScroll, signUpNewShop, uniqueName } from './support/flows';

/**
 * Money that stays right when the day doesn't go to plan (decisions 347 to 351): the connection
 * drops after an order or a payment was saved, a payment was typed wrongly, or the shop isn't
 * registered for VAT. Each test makes a shop of its own.
 */

/** The next form reaches the server, and the connection drops before its answer comes back. */
async function dropNextAnswer(page: Page): Promise<void> {
  let dropped = false;
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (dropped || request.method() !== 'POST' || !request.headers()['next-action']) return route.fallback();
    dropped = true;
    await route.fetch({ maxRedirects: 0 });
    await route.abort('connectionreset');
  });
}

/** An alteration in the shop's catalog, at a price in riyals. */
async function addAlteration(page: Page, price: string): Promise<void> {
  await page.goto('/settings/catalog');
  const garments = page.getByRole('region', { name: 'قطع أخرى وتعديلات' });
  await garments.locator('summary', { hasText: 'إضافة قطعة أو تعديل' }).click();
  await garments.getByLabel('النوع').selectOption({ label: 'تعديل' });
  await garments.getByLabel('الاسم بالعربية').fill('تقصير');
  await garments.getByLabel('الاسم بالإنجليزية').fill('Shortening');
  await garments.getByLabel('السعر، ر.س').fill(price);
  await garments.getByLabel('أيام العمل').fill('1');
  await garments.getByRole('button', { name: 'إضافة قطعة أو تعديل' }).click();
  await expect(garments.getByText('أُضيف.')).toBeVisible();
}

/** What the database holds for a customer: their orders, and the payments on them, the oldest first. */
async function savedFor(customer: TestMobile): Promise<{ orders: number; payments: string[] }> {
  return asOwner(async (c) => {
    const orders = await c.query<{ id: string }>('SELECT o.id FROM orders o JOIN customers cu ON cu.tenant_id = o.tenant_id AND cu.id = o.customer_id WHERE cu.mobile = $1', [customer.e164]);
    const payments = await c.query<{ line: string }>(`SELECT kind || ' ' || method || ' ' || amount / 100 AS line FROM payments WHERE order_id = ANY($1::uuid[]) ORDER BY at, id`, [orders.rows.map((o) => o.id)]);
    return { orders: orders.rows.length, payments: payments.rows.map((p) => p.line) };
  });
}

test('an order and a payment sent again after the connection dropped are saved once, and a wrong payment is put right', async ({ page }, info) => {
  test.slow();
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الحساب', nameEn: 'Right Money', owner: 'المالك' });
  await addAlteration(page, '500');
  const mobile = testMobile(info.workerIndex);
  await createCustomer(page, mobile, uniqueName('سعد', mobile));
  await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
  await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^تقصير/ }).click();

  // The order is saved, but its answer never comes: what was typed stays, and the page says what to do.
  const take = page.getByRole('region', { name: 'السعر والموعد' });
  await take.getByLabel('المطلوب تعديله').fill('تقصير الثوب 2 سم.');
  await take.getByLabel('العربون، ر.س').fill('100');
  await dropNextAnswer(page);
  await take.getByRole('button', { name: 'إنشاء الطلب' }).click();
  const unanswered = page.getByText('انقطع الاتصال قبل وصول الرد. ما كتبته ما زال هنا: تأكد من الإنترنت ثم اضغط الزر مرة أخرى.');
  await expect(unanswered).toBeVisible();
  await expect(take.getByLabel('المطلوب تعديله')).toHaveValue('تقصير الثوب 2 سم.');
  await expect(take.getByLabel('العربون، ر.س')).toHaveValue('100');
  await expectNoSidewaysScroll(page);
  // Pressed again, it opens the order saved the first time.
  await take.getByRole('button', { name: 'إنشاء الطلب' }).click();
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
  expect(await savedFor(mobile)).toEqual({ orders: 1, payments: ['deposit cash 100'] });

  // The same with a payment.
  await page.getByRole('link', { name: 'الدفعات', exact: true }).click();
  const record = page.getByRole('region', { name: 'تسجيل دفعة' });
  await record.getByLabel('المبلغ').fill('50');
  await dropNextAnswer(page);
  await record.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(unanswered).toBeVisible();
  await expect(record.getByLabel('المبلغ')).toHaveValue('50');
  await record.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(page.getByText('تم تسجيل الدفعة.')).toBeVisible();
  expect(await savedFor(mobile)).toEqual({ orders: 1, payments: ['deposit cash 100', 'payment cash 50'] });

  // A second payment of the same amount, from the same page, is a payment of its own.
  await expect(record.getByLabel('المبلغ')).toHaveValue('350');
  await record.getByLabel('المبلغ').fill('50');
  await record.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(record.getByLabel('المبلغ')).toHaveValue('300');
  expect((await savedFor(mobile)).payments).toEqual(['deposit cash 100', 'payment cash 50', 'payment cash 50']);

  // Changed after the connection dropped: the first one was saved, and the page says that the change wasn't.
  await record.getByLabel('المبلغ').fill('25');
  await dropNextAnswer(page);
  await record.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(unanswered).toBeVisible();
  await record.getByLabel('المبلغ').fill('30');
  await record.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(page.getByText('ما أرسلته أول مرة حُفظ، أما ما غيّرته بعده فلم يُحفظ.')).toBeVisible();
  await expect(record.getByLabel('المبلغ')).toHaveValue('275');
  expect((await savedFor(mobile)).payments).toEqual(['deposit cash 100', 'payment cash 50', 'payment cash 50', 'payment cash 25']);

  // The last one of 50 was 5 riyals by card, not 50 in cash: the owner corrects it, saying why.
  await page.getByRole('link', { name: 'تصحيح هذه الدفعة بمبلغ 50 ر.س' }).filter({ visible: true }).last().click();
  const fix = page.getByRole('region', { name: 'تصحيح دفعة' });
  await expect(fix).toBeVisible();
  await fix.getByLabel('سبب التصحيح').fill('صفر زائد');
  await fix.getByRole('button', { name: 'احفظ التصحيح' }).click();
  await expect(fix.getByText('هذا هو المسجّل أصلاً. غيّر المبلغ أو الطريقة.')).toBeVisible();
  await fix.getByLabel('المبلغ المستلم فعلاً').fill('5');
  await fix.getByLabel('الطريقة').selectOption({ label: 'بطاقة (مدى)' });
  await expect(fix.getByLabel('سبب التصحيح')).toHaveValue('صفر زائد');
  await expectNoSidewaysScroll(page);
  await fix.getByRole('button', { name: 'احفظ التصحيح' }).click();
  await expect(page.getByText('صُحّحت الدفعة.')).toBeVisible();
  await expect(record.getByLabel('المبلغ')).toHaveValue('320');
  expect((await savedFor(mobile)).payments).toEqual(['deposit cash 100', 'payment cash 50', 'payment cash 50', 'payment cash 25', 'correction cash -50', 'payment mada 5']);
  await expectNoSidewaysScroll(page);

  // The order is called off, but a payment is recorded on another screen before the button is pressed:
  // the cancellation stops, and comes back with the new amount and with what was typed.
  const cancel = page.getByRole('complementary', { name: 'تعديلات' }).getByRole('region', { name: 'إلغاء الطلب' });
  await expect(cancel.getByText(/^المبلغ المُعاد: \D*180\D*$/)).toBeVisible();
  const screen = await page.context().newPage();
  await screen.goto(page.url());
  await screen.getByRole('region', { name: 'تسجيل دفعة' }).getByLabel('المبلغ').fill('20');
  await screen.getByRole('region', { name: 'تسجيل دفعة' }).getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(screen.getByRole('region', { name: 'تسجيل دفعة' }).getByLabel('المبلغ')).toHaveValue('300');
  await screen.close();
  await cancel.getByLabel('السبب').fill('غيّر العميل رأيه.');
  await cancel.getByLabel('طريقة الإعادة').selectOption({ label: 'بطاقة (مدى)' });
  await cancel.getByRole('button', { name: 'إلغاء الطلب' }).click();
  await expect(cancel.getByText('سُجّلت دفعة منذ فتح هذه الصفحة. راجع المبلغ ثم ألغِ مرة أخرى.')).toBeVisible();
  await expect(cancel.getByText(/^المبلغ المُعاد: \D*200\D*$/)).toBeVisible();
  await expect(cancel.getByLabel('السبب')).toHaveValue('غيّر العميل رأيه.');
  await expect(cancel.getByLabel('طريقة الإعادة')).toHaveValue('mada');
  await cancel.getByRole('button', { name: 'إلغاء الطلب' }).click();
  await expect(cancel).toBeHidden();
  expect((await savedFor(mobile)).payments.slice(-2)).toEqual(['payment cash 20', 'refund mada -200']);

  // The log of what the team did says so (its amounts are set apart by direction marks).
  await page.goto('/settings/activity');
  const logged = page.getByRole('listitem').filter({ hasText: /تصحيح دفعة على الطلب .*المسجّل .*50 ر\.س نقداً.*، والمستلم .*5 ر\.س ببطاقة مدى/ });
  await expect(logged).toContainText('صفر زائد');
});

test('a shop that isn’t registered for VAT says nothing of it, then registers and issues what it owes, in English', async ({ page, browser, baseURL, csp }, info) => {
  test.slow();
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل بلا ضريبة', nameEn: 'No Tax Tailoring', owner: 'المالك' });
  await addAlteration(page, '80');
  const mobile = testMobile(info.workerIndex);
  const customerId = await createCustomer(page, mobile, uniqueName('سعد', mobile));
  await page.context().addCookies([{ name: 'khayt_locale', value: 'en', url: baseURL! }]);

  // The first steps ask; it says so in Setup, with no number beside it.
  await page.goto('/settings/shop');
  await page.getByLabel(/^Commercial registration/).fill('1010123456');
  await page.getByLabel('VAT number').fill('300000000000003');
  await page.getByLabel('The shop isn’t registered for VAT').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Correct the marked fields.')).toBeVisible();
  await page.getByLabel('VAT number').fill('');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await expect(page.getByLabel('The shop isn’t registered for VAT')).toBeChecked();
  await expectNoSidewaysScroll(page);

  // An order of 80 riyals: no page the counter or the customer reads mentions VAT or a tax invoice.
  const silent = async (on: Page = page) => {
    await expect(on.locator('main')).not.toContainText(/\bVAT\b|\btax\b/i);
    await expectNoSidewaysScroll(on);
  };
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Hide this list' }).click();
  await expect(page.getByText('Start here')).toHaveCount(0);
  await silent();
  await page.goto('/settings/catalog');
  await silent();
  await page.goto(`/studio?customer=${customerId}`);
  await silent();
  await page.goto(`/customers/${customerId}`);
  await page.getByRole('link', { name: /^New order for/ }).click();
  await page.getByRole('region', { name: 'Other garments and alterations' }).getByRole('link', { name: /^Shortening/ }).click();
  const take = page.getByRole('region', { name: 'Price and date' });
  await take.getByLabel('What to change').fill('2 cm shorter.');
  await silent();
  await take.getByRole('button', { name: 'Create order' }).click();
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
  const number = /\/orders\/(\d+)/.exec(page.url())?.[1] ?? '';
  for (const tab of ['', '?tab=payments', '?tab=link']) {
    await page.goto(`/orders/${number}${tab}`);
    await silent();
  }
  const link = /\/r\/[A-Za-z0-9_-]{43}/.exec(await lastText(mobile.e164, '/r/'))?.[0];
  const customer = await browser.newPage();
  csp.watch(customer.context());
  await customer.context().addCookies([{ name: 'khayt_locale', value: 'en', url: baseURL! }]);
  await customer.goto(link!);
  await silent(customer);
  await customer.close();

  // Finance opens on the balances: there are no invoices to show.
  await page.goto('/finance');
  await silent();
  await expect(page.getByRole('link', { name: 'Balances', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Invoices', exact: true })).toHaveCount(0);

  // Registered since: the order before stays without one, until the owner asks for it.
  await page.goto('/settings/shop');
  await page.getByLabel('The shop isn’t registered for VAT').uncheck();
  await page.getByLabel('VAT number').fill('300000000000003');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await page.goto('/finance');
  await expect(page.getByText(/^1 order from before .+ was left without a tax invoice\.$/)).toBeVisible();
  await page.getByRole('button', { name: 'List them again' }).click();
  const without = page.getByRole('region', { name: 'Orders without a tax invoice' });
  await expect(without.getByText('1 order, SAR 80.')).toBeVisible();
  await expect(without.getByRole('button', { name: 'Issue the tax invoices' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  // The dashboard says so too.
  await page.goto('/dashboard');
  await expect(page.getByText('1 order has no tax invoice')).toBeVisible();
  await page.goto('/finance');

  // Its showroom's address is missing; then one press issues it, dated today.
  await without.getByRole('link', { name: /^Add it: / }).click();
  await expect(page).toHaveURL(/\/settings\/branches\/[0-9a-f-]{36}$/);
  await page.getByRole('textbox', { name: /^Address/ }).fill('Al Olaya, Riyadh');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Changes saved.')).toBeVisible();
  await page.goto('/finance');
  await expect(without.getByText('1 invoice can be issued now, dated today.')).toBeVisible();
  await without.getByRole('button', { name: 'Issue the tax invoices' }).click();
  await expect(page.getByText('The tax invoices are issued, dated today: they are in the list below.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'INV-1' }).filter({ visible: true })).toHaveCount(1);
  await expect(without).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});
