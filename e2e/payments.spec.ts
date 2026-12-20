import { expect, test, type Page } from '@playwright/test';
import { asOwner, testMobile } from './support/db';
import { createCustomer, expectNoSidewaysScroll, signUpNewShop, uniqueName } from './support/flows';

/**
 * M6 at the counter and in Finance, in a new shop so its drawer is its own: a payment after the
 * deposit, the handover with the pickup code and the rest owed, the balance collected from
 * Finance, then the shop's first cash close with its float and a difference.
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

test('a payment, the handover with its code and the rest owed, collected from Finance, then the first cash close', async ({ page }, info) => {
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
  await expect(page).toHaveURL(new RegExp(`/orders/${number}\\?done=handed$`));
  await expect(page.getByText('تم التسليم. يبقى على العميل 10 ر.س، وسُجّل ذلك باسمك.')).toBeVisible();
  await expect(page.getByText('تم التسليم', { exact: true }).first()).toBeVisible();
  await expect(changes.getByRole('region', { name: 'التسليم للعميل' })).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Finance: owed after the handover, collected from there.
  await page.goto('/finance');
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
  await page.goto('/finance');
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
});
