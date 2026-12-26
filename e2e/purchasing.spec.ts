import type { Page } from '@playwright/test';
import { asOwner, testMobile } from './support/db';
import { expectNoSidewaysScroll, expectPdf, signInAsColleague, signUpNewShop } from './support/flows';
import { expect, test } from './support/test';

/**
 * Purchasing (decisions 431 to 446) in a new shop: the owner switches the section on, adds a supplier and
 * orders cloth; the cutter receives it roll by roll, without seeing one amount; the owner records the
 * supplier's invoice, sends a flawed roll back, records its credit note and pays what is left. Then goods
 * that came before they were ordered here, received with their invoice at once.
 */

/** A number or a name as the app puts it in a sentence: isolated from the words around it. */
const iso = (text: string) => `\u2068${text}\u2069`;

/** A line of one of purchasing's lists: a row of a table on a computer, a card on a phone. */
const line = (page: Page, text: string | RegExp) => page.getByRole('main').getByRole('row').or(page.getByRole('main').getByRole('listitem')).filter({ hasText: text });

/** What a page says of one of its facts, by its name. */
const fact = (page: Page, term: string) => page.getByRole('main').getByRole('term').filter({ hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd[1]').first();

async function shopOf(e164: string): Promise<string> {
  const { rows } = await asOwner((c) => c.query<{ id: string }>('SELECT s.tenant_id AS id FROM staff s JOIN users u ON u.id = s.user_id WHERE u.mobile = $1', [e164]));
  if (!rows[0]) throw new Error(`No shop of ${e164}`);
  return rows[0].id;
}

/** The stock on and a cloth on its list, as the stock's own test types them. */
async function withCloth(shopId: string): Promise<void> {
  await asOwner(async (c) => {
    await c.query(`INSERT INTO tenant_modules (id, tenant_id, module, on_at) VALUES (gen_random_uuid(), $1, 'stock', now())`, [shopId]);
    await c.query(`INSERT INTO stock_cloths (id, tenant_id, name_ar, roll_cm, min_cm, updated_at) VALUES (gen_random_uuid(), $1, 'توراي أبيض', 2500, 3000, now())`, [shopId]);
  });
}

test('cloth is ordered from a supplier, received roll by roll by the cutter, invoiced, sent back in part, and paid', async ({ page, browser, baseURL, csp }, info) => {
  test.setTimeout(180_000);
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل المشتريات', nameEn: 'Purchasing Shop', owner: 'المالك' });
  const shopId = await shopOf(owner.e164);
  await withCloth(shopId);
  // Registered for VAT: what the suppliers charge is claimed back.
  await asOwner((c) => c.query(`UPDATE tenants SET vat_number = '300000000000003', no_vat = false WHERE id = $1`, [shopId]));

  // Off, its pages aren't there. Switched on, it says what to do first.
  expect((await page.goto('/purchasing'))?.status()).toBe(404);
  await page.goto('/settings/sections');
  const section = page.getByRole('listitem').filter({ hasText: 'المشتريات' });
  await section.getByRole('button', { name: 'شغّله: المشتريات' }).click();
  await section.getByRole('link', { name: 'افتحه' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المشتريات');
  await expectNoSidewaysScroll(page);

  // The supplier. What is missing is said beside its field, and nothing typed is lost.
  await page.getByRole('main').getByRole('listitem').getByRole('link', { name: 'مورد جديد' }).click();
  await page.getByLabel('أيام الأجل').fill('٣٠');
  await page.getByRole('button', { name: 'أضف المورد' }).click();
  await expect(page.getByLabel('اسم المورد')).toHaveAccessibleDescription(/اكتب اسم المورد\./);
  await expect(page.getByLabel('أيام الأجل')).toHaveValue('٣٠');
  await page.getByLabel('اسم المورد').fill('مؤسسة نسيج الشرق');
  await page.getByLabel('التعامل مع').fill('أبو سالم');
  await page.getByLabel('الجوال').fill('0500009977');
  await page.getByLabel('الرقم الضريبي').fill('311111111100003');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أضف المورد' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'أُضيف المورد.' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The order, for that supplier: three rolls of the cloth on the list. Its roll's usual length is there already.
  await page.getByRole('link', { name: 'أمر شراء جديد' }).click();
  await expect(page.getByLabel('المورد', { exact: true }).locator('option:checked')).toHaveText('مؤسسة نسيج الشرق');
  await page.getByLabel('الصنف').selectOption({ label: 'توراي أبيض' });
  await expect(page.getByLabel('طول الطاقة')).toHaveValue('25');
  await page.getByLabel('الطاقات', { exact: true }).fill('3');
  await page.getByLabel('السعر قبل الضريبة').fill('400');
  await expect(fact(page, 'الإجمالي')).toHaveText('1,380 ر.س');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'احفظ واعرض الرسالة للمورد' }).click();

  // PO-1: a draft, with the message to send from the shop's own WhatsApp.
  await expect(page).toHaveURL(/\/purchasing\/orders\/1\?done=made$/);
  await expect(page.getByText(/• .?توراي أبيض.?.*25 م.*3 طاقات/)).toBeVisible();
  const whatsapp = page.getByRole('link', { name: 'افتح في واتساب' });
  await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/966500009977\?text=/);
  expect(decodeURIComponent((await whatsapp.getAttribute('href')) ?? '')).toContain('1,380');
  await page.getByRole('checkbox', { name: 'اذكر الإجمالي في الرسالة' }).uncheck();
  expect(decodeURIComponent((await whatsapp.getAttribute('href')) ?? '')).not.toContain('1,380');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أرسلتُها للمورد' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أمر الشراء في الطريق الآن' })).toBeVisible();
  await page.goto('/stock');
  await expect(line(page, 'توراي أبيض')).toContainText('75 م');

  // The cutter, in English: what comes, without one amount; and the owner's own pages aren't there.
  const workshop = await browser.newContext({ viewport: page.viewportSize() });
  csp.watch(workshop);
  await signInAsColleague(workshop, baseURL, info, shopId, { name: 'عمران', role: 'cutter' });
  await workshop.addCookies([{ name: 'khayt_locale', value: 'en', url: baseURL! }]);
  const cutter = await workshop.newPage();
  await cutter.goto('/purchasing');
  await expect(cutter.getByRole('navigation', { name: 'Parts of purchasing' }).getByRole('link')).toHaveText(['Purchase orders', 'What to order']);
  await expect(cutter.getByRole('main')).not.toContainText('SAR');
  for (const address of ['/purchasing?tab=bills', '/purchasing?tab=suppliers', '/purchasing/orders/new', '/purchasing/invoices/new', '/purchasing/suppliers/new', '/purchasing/export']) expect((await cutter.goto(address))?.status(), address).toBe(404);
  await cutter.goto('/purchasing/orders/1');
  await expect(cutter.getByRole('main')).not.toContainText('SAR');
  await cutter.getByRole('link', { name: 'The goods arrived: receive' }).click();
  await expect(cutter.getByRole('main')).not.toContainText('SAR');

  // Two of the three came, one of them short, all of one dye lot.
  await cutter.getByLabel('Rolls received').fill('2');
  await cutter.getByLabel('One lot for all rolls').fill('JP-9');
  await cutter.getByLabel('Length of roll 2').fill('');
  await cutter.getByRole('button', { name: 'Put them in stock' }).click();
  await expect(cutter.getByLabel('Length of roll 2')).toHaveAccessibleDescription(/Type the length/);
  await expect(cutter.getByLabel('Dye lot of roll 2')).toHaveValue('JP-9');
  await cutter.getByLabel('Length of roll 2').fill('24.5');
  await expect(cutter.getByText(`${iso('49.5 m')} in all`)).toBeVisible();
  await cutter.getByLabel('The supplier’s invoice number').fill('SH-501');
  await expectNoSidewaysScroll(cutter);
  await cutter.getByRole('button', { name: 'Put them in stock' }).click();
  await expect(cutter.getByRole('status').filter({ hasText: '49.5 m' })).toBeVisible();
  await expectPdf(cutter, cutter.getByRole('link', { name: 'Print 2 labels' }));
  await workshop.close();

  // The owner is told a delivery has no invoice, and records it with the number the cutter wrote.
  await page.goto('/purchasing?tab=bills');
  await page.getByRole('link', { name: 'سجّل فاتورتها: PO-1' }).click();
  await expect(page.getByLabel('رقم فاتورة المورد')).toHaveValue('SH-501');
  // What the order says is shown beside the field, and the paper's own total is typed.
  await expect(page.getByLabel('إجمالي فاتورته (شامل الضريبة)')).toHaveAccessibleDescription(/920/);
  await page.getByLabel('إجمالي فاتورته (شامل الضريبة)').fill('920');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'سجّل الفاتورة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّلت الفاتورة.' })).toBeVisible();
  await expect(fact(page, 'المتبقي')).toHaveText('920 ر.س');
  const bill = new URL(page.url()).pathname;

  // A roll has a flaw: it goes back for its value, and leaves the stock.
  await page.goto('/purchasing/orders/1');
  await page.getByRole('link', { name: /^إرجاع/ }).click();
  await page.getByRole('checkbox', { name: /الطاقة 2/ }).check();
  await page.getByRole('radio', { name: 'عيب في النسيج' }).check();
  await page.getByRole('radio', { name: /تُردّ بقيمتها/ }).check();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'سجّل ما رُدّ' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'خرجت من المخزون.' })).toBeVisible();
  await page.goto('/stock/rolls/2');
  await expect(page.getByText('انتهت هذه الطاقة.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'PO-1' }).first()).toBeVisible();

  // The invoice says what to ask for before paying it all; the credit note takes it off.
  await page.goto(bill);
  await expect(page.getByText(`ما قيمته ${iso('460 ر.س')}`)).toBeVisible();
  await page.getByRole('link', { name: 'وصل إشعار دائن عليها' }).click();
  await page.getByLabel('رقم الإشعار الدائن').fill('SH-C7');
  await page.getByLabel('إجمالي الإشعار (شامل الضريبة)').fill('460');
  await page.getByRole('button', { name: 'سجّل الإشعار', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّل الإشعار الدائن' })).toBeVisible();

  // Paid: never more than is owed by mistake.
  await page.goto(bill);
  await page.getByLabel('المبلغ', { exact: true }).fill('500');
  await page.getByRole('button', { name: 'سجّل الدفعة' }).click();
  await expect(page.getByLabel('المبلغ', { exact: true })).toHaveAccessibleDescription(new RegExp(`هذا أكثر مما عليك له \\(${iso('460 ر.س')}\\)`));
  await page.getByLabel('المبلغ', { exact: true }).fill('460');
  await page.getByRole('button', { name: 'سجّل الدفعة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّلت دفعة' })).toContainText('460 ر.س');
  await expect(fact(page, 'المتبقي')).toHaveText('0 ر.س');
  await expectNoSidewaysScroll(page);

  // The VAT to claim is what is left of it, and the accountant's list says the same.
  await page.goto('/purchasing?tab=bills');
  await expect(fact(page, 'ضريبة قابلة للخصم')).toHaveText('60 ر.س');
  const list = await page.request.get((await page.getByRole('link', { name: 'نزّل القائمة للمحاسب' }).first().getAttribute('href')) ?? '');
  expect(list.headers()['content-type']).toContain('text/csv');
  const csv = await list.text();
  expect(csv).toContain('SH-501');
  expect(csv).toContain('311111111100003');
  expect(csv).toContain('SH-C7');

  // The last roll never comes: the order ends, and nothing of it is on its way.
  await page.goto('/purchasing/orders/1');
  await page.locator('summary', { hasText: 'لن تصل البقية: أنهِ الأمر' }).click();
  await page.getByRole('button', { name: 'لن تصل البقية: أنهِ الأمر' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُنهي أمر الشراء.' })).toBeVisible();
  await page.goto('/purchasing?tab=suppliers');
  await expect(page.getByRole('main').locator('section').filter({ hasText: 'مؤسسة نسيج الشرق' })).toContainText('0 ر.س');
});

test('goods bought in person are written and received at once, with their invoice, and a payment typed by mistake is taken back', async ({ page }, info) => {
  test.setTimeout(120_000);
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل الشراء المباشر', nameEn: 'Walk-in Shop', owner: 'المالك' });
  const shopId = await shopOf(owner.e164);
  // Purchasing without the stock: an order is of whatever its owner writes.
  await asOwner((c) => c.query(`INSERT INTO tenant_modules (id, tenant_id, module, on_at) VALUES (gen_random_uuid(), $1, 'buy', now())`, [shopId]));
  await page.goto('/purchasing/orders/new');
  await page.getByRole('link', { name: 'مورد جديد' }).click();
  await page.getByLabel('اسم المورد').fill('خيوط البطحاء');
  await page.getByRole('button', { name: 'أضف المورد' }).click();
  await page.getByLabel('المورد', { exact: true }).selectOption({ label: 'خيوط البطحاء' });
  await page.getByLabel('ما هو').fill('إبر مكينة');
  await page.getByLabel('الكمية').fill('10');
  await page.getByLabel('السعر', { exact: true }).fill('6');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'البضاعة عندي: احفظ واستلم' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/استلام/);
  await expect(page.getByLabel('الكمية المستلمة')).toHaveValue('10');
  await page.getByLabel('رقم فاتورة المورد').fill('B-12');
  await page.getByLabel('إجمالي فاتورته').fill('60');
  await page.getByRole('button', { name: 'سجّل الاستلام' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'اكتمل' })).toBeVisible();

  // Paid in cash the shop didn't take from its drawer.
  await page.getByRole('main').getByRole('link', { name: 'B-12' }).first().click();
  await page.getByLabel('من أين').selectOption({ label: 'نقداً من خارج الصندوق' });
  await page.getByRole('button', { name: 'سجّل الدفعة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّلت دفعة' })).toContainText('60 ر.س');
  // Typed by mistake, it is taken back, and the invoice is owed again.
  await page.getByRole('button', { name: 'تراجع' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُلغيت الدفعة' })).toBeVisible();
  await expect(fact(page, 'المتبقي')).toHaveText('60 ر.س');

  // The dashboard says what waits.
  await page.goto('/dashboard');
  await expect(page.getByRole('main').getByRole('heading', { name: 'فاتورة مورد حان دفعها' })).toBeVisible();
});
