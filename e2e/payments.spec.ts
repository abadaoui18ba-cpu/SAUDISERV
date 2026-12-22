import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { asOwner, lastText, testMobile } from './support/db';
import { createCustomer, expectNoSidewaysScroll, expectPdf, signUpNewShop, uniqueName } from './support/flows';

/**
 * M6 at the counter and in Finance, in a new shop so its drawer is its own: a payment after the
 * deposit, the handover with the pickup code and the rest owed, the receipt link the customer
 * gets, the balance collected from Finance, the shop's first cash close with its float and a
 * difference, then the order's tax invoice once the shop has what it needs.
 */

/** The workshop finished every piece (M5's own tests go through its screens). */
async function finishPieces(customerMobile: string): Promise<void> {
  await asOwner(async (c) => {
    const orders = `SELECT o.id FROM orders o JOIN customers cu ON cu.tenant_id = o.tenant_id AND cu.id = o.customer_id WHERE cu.mobile = $1`;
    await c.query(`UPDATE order_items SET stage = 'ready' WHERE order_id IN (${orders})`, [customerMobile]);
    await c.query(`UPDATE orders SET stage = 'ready' WHERE id IN (${orders})`, [customerMobile]);
  });
}

/** The pickup code, as the order's overview shows it. */
async function pickupCode(page: Page): Promise<string> {
  const text = await page.getByText(/^استلام من المعرض · الرمز \d{4}$/).textContent();
  const code = /\d{4}/.exec(text ?? '')?.[0];
  if (!code) throw new Error('No pickup code on the page');
  return code;
}

test('a payment, the handover with its code and the rest owed, collected from Finance, the first cash close, then the invoice', async ({ page, browser, csp }, info) => {
  test.slow();
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الصندوق', nameEn: 'Cash Shop', owner: 'المالك' });

  // An alteration for 80 riyals.
  await page.goto('/settings/catalog');
  const garments = page.getByRole('region', { name: 'قطع أخرى وتعديلات' });
  await garments.locator('summary', { hasText: 'إضافة قطعة أو تعديل' }).click();
  await garments.getByLabel('النوع').selectOption({ label: 'تعديل' });
  await garments.getByLabel('الاسم بالعربية').fill('تقصير');
  await garments.getByLabel('السعر، ر.س').fill('80');
  await garments.getByLabel('أيام العمل').fill('1');
  await garments.getByRole('button', { name: 'إضافة قطعة أو تعديل' }).click();
  await expect(garments.getByText('أُضيف.')).toBeVisible();

  // Taken with the shop's 50% deposit in cash.
  const mobile = testMobile(info.workerIndex);
  await createCustomer(page, mobile, uniqueName('سعد', mobile));
  await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
  await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^تقصير/ }).click();
  const take = page.getByRole('region', { name: 'السعر والموعد' });
  await expect(take.getByLabel('العربون، ر.س')).toHaveValue('40');
  await take.getByLabel('المطلوب تعديله').fill('تقصير الثوب 2 سم.');
  await take.getByRole('button', { name: 'إنشاء الطلب' }).click();
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
  const number = /\/orders\/(\d+)/.exec(page.url())?.[1] ?? '';
  const changes = page.getByRole('complementary', { name: 'تعديلات' });

  // Not ready yet: no handover. A payment by mada, up to the balance.
  await expect(changes.getByRole('region', { name: 'التسليم للعميل' })).toHaveCount(0);
  await page.getByRole('link', { name: 'الدفعات', exact: true }).click();
  const record = page.getByRole('region', { name: 'تسجيل دفعة' });
  await expect(record.getByLabel('المبلغ')).toHaveValue('40');
  await record.getByLabel('المبلغ').fill('50');
  await record.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(record.getByText('هذا أكثر من المبلغ المتبقي.')).toBeVisible();
  await record.getByLabel('المبلغ').fill('10');
  await record.getByLabel('الطريقة').selectOption({ label: 'بطاقة (مدى)' });
  await record.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(page.getByText('تم تسجيل الدفعة.')).toBeVisible();
  await expect(page.getByRole('row', { name: /دفعة.*بطاقة \(مدى\)/ })).toContainText('10 ر.س');
  await expectNoSidewaysScroll(page);

  // Ready: the handover needs the pickup code, and says what stays owed.
  await finishPieces(mobile.e164);
  await page.goto(`/orders/${number}`);
  const code = await pickupCode(page);
  const handover = changes.getByRole('region', { name: 'التسليم للعميل' });
  await expect(handover.getByText('30 ر.س')).toBeVisible();
  await handover.getByLabel('رمز الاستلام').fill(code === '1234' ? '4321' : '1234');
  await handover.getByRole('button', { name: 'تسليم للعميل' }).click();
  await expect(handover.getByText('هذا ليس رمز الاستلام لهذا الطلب.')).toBeVisible();
  await handover.getByLabel('رمز الاستلام').fill(code);
  await handover.getByLabel('المدفوع الآن').fill('20');
  await expect(handover.getByText('يبقى على العميل 10 ر.س، ويُسجَّل ذلك باسمك.')).toBeVisible();
  await handover.getByRole('button', { name: 'تسليم للعميل' }).click();
  await expect(handover.getByText('المدفوع أقل من المتبقي: اختر هذا لتسجيل الباقي على العميل.')).toBeVisible();
  await handover.getByLabel('يبقى الباقي على العميل').check();
  await handover.getByRole('button', { name: 'تسليم للعميل' }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${number}\\?done=handed&receipt=queued$`));
  await expect(page.getByText('تم التسليم. يبقى على العميل 10 ر.س، وسُجّل ذلك باسمك. رسالة الشكر مع رابط الإيصال في طريقها إلى العميل.')).toBeVisible();
  await expect(page.getByText('تم التسليم', { exact: true }).first()).toBeVisible();
  await expect(changes.getByRole('region', { name: 'التسليم للعميل' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // The receipt link in the thank-you the worker sent, on his phone: no sign-in, what he paid and what is left, no staff names.
  const thanks = await lastText(mobile.e164, 'إيصالك');
  expect(thanks).toMatch(/^محل الصندوق: شكراً لك\. إيصالك: http\S+\/r\/[A-Za-z0-9_-]{43}$/);
  const link = /\/r\/[A-Za-z0-9_-]{43}$/.exec(thanks)?.[0];
  const customer = await browser.newPage();
  csp.watch(customer.context());
  const opened = await customer.goto(link!);
  expect(opened?.headers()).toMatchObject({ 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' });
  await expect(customer.getByRole('heading', { level: 1 })).toHaveText('تم الاستلام. شكراً لك.');
  const yours = customer.getByRole('region', { name: 'إيصالك' });
  await expect(yours.getByRole('definition').filter({ hasText: '70 ر.س' })).toBeVisible();
  await expect(yours.getByRole('definition').filter({ hasText: '10 ر.س' })).toBeVisible();
  await expect(customer.getByRole('region', { name: 'الدفعات' }).getByRole('term')).toHaveCount(3);
  await expect(customer.getByText('المالك')).toHaveCount(0);
  await expectNoSidewaysScroll(customer);
  // The order page says it was sent, and opened, beside the messages the customer got: the confirmation, then the thank-you.
  await page.getByRole('link', { name: 'ما يراه العميل', exact: true }).click();
  const receipt = page.getByRole('region', { name: 'رابط العميل' });
  await expect(receipt.getByText(/^أُرسل في .+، ويُفتح حتى .+\.$/)).toBeVisible();
  await expect(receipt.getByText(/^فتحه العميل في /)).toBeVisible();
  // It promises no tax invoice: the shop hasn't said that it is registered for VAT.
  await expect(receipt.getByText('يعرض الرابط للعميل الإيصال: القطع والمدفوعات.')).toBeVisible();
  const sent = page.getByRole('list', { name: 'الرسائل إلى العميل' }).getByRole('listitem');
  await expect(sent).toHaveCount(2);
  await expect(sent.nth(0)).toContainText('تم التسليم');
  await expect(sent.nth(1)).toContainText('تأكيد الطلب');
  await expectNoSidewaysScroll(page);

  // Finance: owed after the handover, collected from there.
  await page.goto('/finance?tab=balances');
  await expect(page.getByRole('heading', { level: 1, name: 'المالية' })).toBeVisible();
  const kpis = page.getByRole('definition').filter({ hasText: '10 ر.س' });
  await expect(kpis.first()).toBeVisible();
  const row = page.getByRole('link', { name: `A-${number}` }).first();
  await expect(row).toBeVisible();
  // The table on a computer, cards on a phone: the one shown.
  await expect(page.getByText('مستحق', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'تسجيل دفعة' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/orders/${number}\\?tab=payments#record-payment$`));
  await expect(page.getByText('مستحق على العميل')).toBeVisible();
  await expect(record.getByLabel('المبلغ')).toHaveValue('10');
  await record.getByRole('button', { name: 'تسجيل دفعة' }).click();
  await expect(page.getByText('تم تسجيل الدفعة.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'تسجيل دفعة' })).toHaveCount(0);
  await page.goto('/finance?tab=balances');
  await expect(page.getByText('لا يوجد مبلغ متبقٍ. كل الطلبات مدفوعة.')).toBeVisible();

  // The first close: 70 riyals in cash and 10 by mada since the start, and the float it began with.
  await page.getByRole('link', { name: 'إقفال الصندوق' }).click();
  await expect(page).toHaveURL(/\/finance\?tab=cash$/);
  const byMethod = page.getByRole('region', { name: 'منذ آخر إقفال حسب طريقة الدفع' });
  await expect(byMethod).toContainText('منذ أول دفعة');
  await expect(byMethod.getByRole('definition').filter({ hasText: '70 ر.س' }).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'الدفعات منذ آخر إقفال' }).getByRole('row')).toHaveCount(5);
  await expectNoSidewaysScroll(page);

  const close = page.getByRole('region', { name: 'العدّ والإقفال' });
  await close.getByLabel('في الصندوق عند البدء').fill('200');
  await expect(close.getByText('النقد المتوقع في الصندوق: 270 ر.س')).toBeVisible();
  await close.getByLabel('النقد المعدود').fill('265');
  await expect(close.getByText('الفرق: −5 ر.س')).toBeVisible();
  await close.getByLabel('يبقى في الصندوق للغد').fill('200');
  await close.getByRole('button', { name: 'إقفال اليوم' }).click();
  await expect(close.getByText('العدّ يختلف عن المتوقع: اذكر السبب.')).toBeVisible();
  await close.getByLabel('سبب الفرق').fill('فكة أُعطيت مرتين.');
  await close.getByRole('button', { name: 'إقفال اليوم' }).click();
  await expect(page).toHaveURL(/\/finance\?tab=cash&branch=[0-9a-f-]{36}&done=closed$/);
  await expect(page.getByText('أُقفل اليوم بفرق −5 ر.س، وسُجّل باسمك مع السبب.')).toBeVisible();
  await expect(close.getByText(/^أُقفل صندوق اليوم الساعة .+ بواسطة المالك\./)).toBeVisible();
  await expect(page.getByText('لا دفعات منذ آخر إقفال.')).toBeVisible();
  const history = page.getByRole('region', { name: 'الإقفالات السابقة' });
  await expect(history.getByRole('row').nth(1)).toContainText('فكة أُعطيت مرتين.');
  await expect(history.getByRole('row').nth(1)).toContainText('−5 ر.س');
  await expectNoSidewaysScroll(page);

  // No tax invoice yet: the new shop has no VAT number, nor its showroom an address.
  await page.goto(`/orders/${number}?tab=payments`);
  const invoice = page.getByRole('region', { name: 'الفاتورة الضريبية' });
  await expect(invoice.getByText('لم تصدر فاتورة ضريبية لهذا الطلب بعد. ينقصها:')).toBeVisible();
  await expect(invoice.getByRole('listitem')).toHaveText(['الرقم الضريبي للمحل · أضفه في الإعداد', 'عنوان هذا المعرض · أضفه في الإعداد']);
  await page.goto('/finance');
  // Finance counts it among the orders without one, and asks whether the shop is registered for VAT (decision 351).
  const without = page.getByRole('region', { name: 'طلبات بلا فاتورة ضريبية' });
  await expect(without.getByText('طلب واحد، قيمته 80 ر.س.')).toBeVisible();
  await expect(without.getByText(/^هل المحل مسجل في ضريبة القيمة المضافة؟/)).toBeVisible();
  await expect(page.getByText('لا فواتير هذا الشهر.')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The owner adds them in Setup, from the order.
  await page.goto(`/orders/${number}?tab=payments`);
  await invoice.getByRole('link', { name: 'أضفه في الإعداد' }).first().click();
  await expect(page).toHaveURL(/\/settings\/shop$/);
  await page.getByLabel('الرقم الضريبي').fill('300000000000003');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('حُفظت التغييرات.')).toBeVisible();
  await page.goto(`/orders/${number}?tab=payments`);
  await expect(invoice.getByRole('listitem')).toHaveText(['عنوان هذا المعرض · أضفه في الإعداد']);
  await invoice.getByRole('link', { name: 'أضفه في الإعداد' }).click();
  await expect(page).toHaveURL(/\/settings\/branches\/[0-9a-f-]{36}$/);
  await page.getByRole('textbox', { name: 'العنوان (اختياري)' }).fill('حي العليا، الرياض');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('حُفظت التغييرات.')).toBeVisible();

  // Then the order's invoice is issued, dated today: a simplified tax invoice, on the receipt printer's roll.
  await page.goto(`/orders/${number}?tab=payments`);
  await expect(invoice.getByText('لم تصدر فاتورة ضريبية لهذا الطلب بعد، وكل ما تحتاجه متوفر الآن: أصدرها بتاريخ اليوم.')).toBeVisible();
  await invoice.getByRole('button', { name: 'أصدر الفاتورة الضريبية' }).click();
  const issued = invoice.getByRole('link', { name: 'INV-1' });
  await expect(issued).toBeVisible();
  await expect(invoice.getByText('فاتورة ضريبية مبسطة', { exact: true })).toBeVisible();
  await expectPdf(page, issued);
  await expectNoSidewaysScroll(page);
  // The customer's link shows it too.
  await customer.reload();
  await expect(customer.getByRole('region', { name: 'الفاتورة الضريبية' }).getByRole('link', { name: /^INV-1/ })).toBeVisible();
  await customer.close();

  // Finance lists it, paid, and exports the month: the list, and a ZIP of the PDFs with the list.
  await page.goto('/finance');
  await expect(page.getByRole('link', { name: 'INV-1' }).filter({ visible: true })).toHaveCount(1);
  await expect(page.getByText('مدفوعة', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expectNoSidewaysScroll(page);
  const csv = await page.request.get((await page.getByRole('link', { name: 'نزّل القائمة (CSV)' }).getAttribute('href'))!);
  expect(csv.headers()['content-type']).toBe('text/csv; charset=utf-8');
  const rows = (await csv.text()).replace(/^\uFEFF/, '').trimEnd().split('\r\n');
  expect(rows).toHaveLength(2);
  expect(rows[1]).toMatch(new RegExp(`^فاتورة ضريبية مبسطة,INV-1,\\d{4}-\\d{2}-\\d{2},\\d{2}:\\d{2}:\\d{2},A-${number},,,69\\.57,10\\.43,80\\.00,,,300000000000003_\\d{8}T\\d{6}_INV-1\\.pdf$`));
  const zip = await page.request.get((await page.getByRole('link', { name: 'نزّل ملفات PDF (ZIP)' }).getAttribute('href'))!);
  expect(zip.headers()['content-type']).toBe('application/zip');
  expect((await zip.body()).subarray(0, 2).toString('latin1')).toBe('PK');
});
