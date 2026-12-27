import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { addDays, addWorkDays, riyadhDay, type Weekday } from '../src/domain/calendar';
import { asOwner, DEMO_TENANT_ID, testMobile } from './support/db';
import { createCustomer, drawSignature, expectNoSidewaysScroll, expectPdf, saveFirstMeasures, signInAsDemoOwner, signUpNewShop, uniqueName } from './support/flows';

/**
 * M4 at the counter: orders in the demo shop for customers with test numbers, which the next
 * run removes with their customers (global-setup.ts), and the order settings of a new shop.
 */

/** The demo shop works Saturday to Thursday. */
const DEMO_WEEK: Weekday[] = [6, 0, 1, 2, 3, 4];

/** The order's number, from the address of its page. */
function orderNumberIn(page: Page): string {
  const number = /\/orders\/(\d+)/.exec(page.url())?.[1];
  if (!number) throw new Error(`Not an order page: ${page.url()}`);
  return number;
}

test.describe('in the demo shop', () => {
  test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

  test('an alteration from the customer’s page: no deposit, its tag and sheet printed, its date and fitting changed, then cancelled', async ({ page }, info) => {
    const mobile = testMobile(info.workerIndex);
    const name = uniqueName('حمد', mobile);
    const customerId = await createCustomer(page, mobile, name);

    // From his page: no design yet, and the shop's other garments and alterations.
    await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
    await expect(page).toHaveURL(/\/orders\/new\?customer=[0-9a-f-]{36}&profile=[0-9a-f-]{36}$/);
    await expect(page.getByText('الخطوة 2 من 3 · القطعة والتفصيل').first()).toBeVisible();
    await expect(page.getByRole('region', { name: 'التصاميم المعتمدة' })).toContainText('لا يوجد تصميم معتمد لـ');
    await expectNoSidewaysScroll(page);
    await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^تعديل/ }).click();

    // An alteration needs no measurements, but says what to change.
    const form = page.getByRole('region', { name: 'السعر والموعد' });
    await expect(page.getByText('الخطوة 3 من 3 · السعر والموعد').first()).toBeVisible();
    await form.getByRole('group', { name: 'العربون الآن' }).getByRole('radio', { name: 'بدون' }).check();
    await expect(form.getByLabel('العربون، ر.س')).toHaveCount(0);
    await expectNoSidewaysScroll(page);
    await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
    await expect(form.getByLabel('المطلوب تعديله')).toHaveAttribute('aria-invalid', 'true');
    await form.getByLabel('المطلوب تعديله').fill('تقصير الكمين 2 سم.');
    await form.getByRole('button', { name: 'إنشاء الطلب' }).click();

    await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
    const number = orderNumberIn(page);
    await expect(page.getByText(`أُنشئ الطلب A-${number}. بطاقته جاهزة للطباعة.`)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByText('تقصير الكمين 2 سم.')).toBeVisible();
    await expect(page.getByText(/^استلام من المعرض · الرمز \d{4}$/)).toBeVisible();
    await expectNoSidewaysScroll(page);

    // The tag and the workshop sheet, as PDFs; an alteration has no approved picture.
    await expectPdf(page, page.getByRole('link', { name: 'بطاقة الطلب' }));
    expect(await expectPdf(page, page.getByRole('link', { name: 'ورقة الورشة' }))).not.toContain('/Subtype /Image');
    // The receipt he keeps: the shop's simplified tax invoice (its QR code is drawn as vector paths, checked in tax-documents.test.ts).
    await expectPdf(page, page.getByRole('link', { name: 'الإيصال' }));

    // The customer asks for a later day, and a fitting before it.
    const today = riyadhDay(new Date());
    const changes = page.getByRole('complementary', { name: 'تعديلات' });
    const promised = changes.getByRole('region', { name: 'تغيير موعد التسليم' });
    await promised.getByLabel('موعد التسليم الجديد').fill(addDays(today, 10));
    await promised.getByRole('button', { name: 'تغيير الموعد' }).click();
    await expect(promised.getByText('تغيّر موعد التسليم.')).toBeVisible();

    const fitting = changes.getByRole('region', { name: 'حجز بروفة' });
    await fitting.getByLabel('يوم البروفة').fill(addDays(today, 11));
    await fitting.getByRole('button', { name: 'احجز البروفة' }).click();
    await expect(fitting.getByText('تكون البروفة في موعد التسليم أو قبله.')).toBeVisible();
    await fitting.getByLabel('يوم البروفة').fill(addWorkDays(today, 1, DEMO_WEEK));
    await fitting.getByRole('button', { name: 'احجز البروفة' }).click();
    await expect(changes.getByRole('region', { name: 'نقل البروفة' }).getByText('تم حجز البروفة.')).toBeVisible();

    // The fittings page shows it in the coming week, and marks it done.
    await page.goto('/fittings');
    const card = page.getByRole('article').filter({ hasText: name });
    await expect(card).toContainText(`A-${number}`);
    await expectNoSidewaysScroll(page);
    await card.getByRole('button', { name: 'تمت البروفة' }).click();
    await expect(card.getByText('تمت', { exact: true })).toBeVisible();

    // Every change is in the order's timeline.
    await page.goto(`/orders/${number}?tab=timeline`);
    const timeline = page.getByRole('main');
    await expect(timeline.getByText('تم استلام الطلب عند الكاونتر')).toBeVisible();
    await expect(timeline.getByText(/^تغيّر موعد التسليم من .+ إلى .+/)).toBeVisible();
    await expect(timeline.getByText(/^تم حجز بروفة في /)).toBeVisible();
    await expect(timeline.getByText('تمت البروفة', { exact: true })).toBeVisible();

    // Found in the list by his number.
    await page.goto('/orders');
    const search = page.getByRole('searchbox', { name: 'البحث في الطلبات' });
    await search.fill(mobile.local);
    await search.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/orders\\?(.+&)?q=${mobile.local}(&|$)`));
    // The table on a computer, cards on a phone: the first one shown.
    await expect(page.getByRole('link', { name: `A-${number}` }).first()).toBeVisible();
    await expectNoSidewaysScroll(page);

    // Nothing cut and nothing paid: it can be cancelled, with a reason; a credit note cancels its
    // tax invoice, and it then prints nothing.
    await page.goto(`/orders/${number}`);
    const cancel = changes.getByRole('region', { name: 'إلغاء الطلب' });
    await expect(cancel.getByText(/^تُلغى الفاتورة INV-\d+ بإشعار دائن\.$/)).toBeVisible();
    await cancel.getByLabel('السبب').fill('غيّر العميل رأيه.');
    await cancel.getByRole('button', { name: 'إلغاء الطلب' }).click();
    await expect(page.getByText(/^أُلغي في .+\. السبب: غيّر العميل رأيه\.$/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'بطاقة الطلب' })).toHaveCount(0);
    await expect(changes).toHaveCount(0);
    expect((await page.request.get(`/orders/${number}/tag`)).status()).toBe(404);
    await page.getByRole('link', { name: 'الدفعات', exact: true }).click();
    const invoices = page.getByRole('region', { name: 'الفاتورة الضريبية' });
    await expect(invoices.getByText(/^أُلغيت بالإشعار CN-\d+$/)).toBeVisible();
    await expect(invoices.getByText('يلغي الفاتورة', { exact: false })).toContainText('غيّر العميل رأيه.');
    await expectPdf(page, invoices.getByRole('link', { name: /^CN-\d+$/ }));

    // Cancelled orders leave the open list, and stay under All.
    await page.goto(`/orders?q=${mobile.local}`);
    await expect(page.getByRole('link', { name: `A-${number}` })).toHaveCount(0);
    await page.goto(`/orders?f=all&q=${mobile.local}`);
    await expect(page.getByRole('link', { name: `A-${number}` }).first()).toBeVisible();
    // A search from the box looks in every tab, so it is found from the open ones too.
    await page.goto('/orders');
    await search.fill(`A-${number}`);
    await search.press('Enter');
    await expect(page.getByRole('link', { name: `A-${number}` }).first()).toBeVisible();

    // His page lists it. With nothing open and nothing owed he can be deleted: the shop keeps the
    // order and its invoices, without his details.
    await page.goto(`/customers/${customerId}`);
    await expect(page.getByRole('region', { name: 'الطلبات' }).getByRole('listitem').filter({ hasText: `A-${number}` })).toContainText('ملغى');
    await page.goto(`/customers/${customerId}/delete`);
    await expect(page.getByText('يحتفظ المحل بطلبه مع المدفوعات والفواتير الضريبية لسجلاته، دون اسمه أو رقمه أو مقاساته أو ملاحظاته.')).toBeVisible();
    await page.getByLabel('أفهم أن الحذف نهائي').check();
    await page.getByRole('button', { name: 'حذف نهائي' }).click();
    await expect(page).toHaveURL(/\/customers\?deleted=kept$/);
    await expect(page.getByText('حُذف العميل وبياناته. تبقى طلباته وفواتيره دونها.')).toBeVisible();
    expect((await page.goto(`/customers/${customerId}`))?.status()).toBe(404);
    await page.goto(`/orders/${number}`);
    await expect(page.getByRole('heading', { level: 1, name: 'عميل محذوف' })).toBeVisible();
    await expect(page.getByText(name)).toHaveCount(0);
    await expect(page.getByText('تقصير الكمين 2 سم.')).toHaveCount(0);
  });

  test('an order from an approved design waits for out-of-date measurements to be checked; two pieces, rush and a deposit by mada', async ({ page }, info) => {
    const mobile = testMobile(info.workerIndex);
    const name = uniqueName('فهد', mobile);
    await createCustomer(page, mobile, name);
    await saveFirstMeasures(page);

    // A design approved at the counter, as in the studio tests.
    await page.getByRole('link', { name: /^تصميم جديد لـ/ }).click();
    await expect(page).toHaveURL(/\/studio\/new\?customer=/);
    await page.getByRole('button', { name: 'شاشة العميل' }).click();
    const screen = page.getByRole('dialog');
    await screen.getByRole('button', { name: 'English' }).click();
    await screen.getByRole('button', { name: 'I like it. Approve' }).click();
    await drawSignature(screen.getByRole('img', { name: 'Signature box' }));
    await screen.getByRole('button', { name: 'Confirm approval' }).click();
    await expect(screen.getByRole('heading', { name: 'Thank you. Your design is approved.' })).toBeVisible();
    await screen.getByRole('button', { name: 'Staff: back to the studio' }).click();
    await expect(page).toHaveURL(/\/studio\/[0-9a-f-]{36}$/);
    const studio = page.url();

    // Thirteen months later, his measurements are out of date: no order before the quick check.
    await asOwner((c) =>
      c.query(
        `UPDATE measurement_sets SET taken_at = now() - interval '400 days'
          WHERE profile_id IN (SELECT p.id FROM customer_profiles p JOIN customers c ON c.id = p.customer_id WHERE c.tenant_id = $1 AND c.mobile = $2)`,
        [DEMO_TENANT_ID, mobile.e164],
      ),
    );
    await page.getByRole('link', { name: 'إنشاء طلب من التصميم' }).click();
    await expect(page).toHaveURL(/\/orders\/new\?customer=.+&design=[0-9a-f-]{36}$/);
    await expect(page.getByText('هذه المقاسات قديمة. أجرِ المراجعة السريعة أولاً.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'إنشاء الطلب' })).toHaveCount(0);
    await page.getByRole('link', { name: 'أجرِ المراجعة السريعة' }).click();

    const passport = page.getByRole('region', { name: /بطاقة المقاسات/ });
    await passport.getByLabel('الصدر').fill('111');
    await passport.getByRole('button', { name: 'حفظ المراجعة' }).click();
    await expect(page.getByText('حُفظت المراجعة السريعة كنسخة جديدة بتاريخ اليوم.')).toBeVisible();

    // Now the design can be ordered: two pieces, in a hurry, half paid by mada card.
    await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
    await page.getByRole('region', { name: 'التصاميم المعتمدة' }).getByRole('link', { name: /D-\d+/ }).click();
    const form = page.getByRole('region', { name: 'السعر والموعد' });
    await form.getByLabel('الكمية').fill('2');
    await form.getByRole('checkbox', { name: 'مستعجل +30%' }).check();
    await expect(form.getByText('يستغرق نحو 50% من أيام العمل.')).toBeVisible();
    await expect(form.getByRole('radio', { name: '50%' })).toBeChecked();
    await expect(form.getByLabel('العربون، ر.س')).not.toHaveValue('');
    await form.getByLabel('طريقة الدفع').selectOption({ label: 'بطاقة (مدى)' });
    await expectNoSidewaysScroll(page);
    // A form sent back for a mistake keeps everything else as it was chosen, the way he pays too.
    await form.getByLabel('الكمية').fill('0');
    await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
    await expect(form.getByLabel('الكمية')).toBeFocused();
    await expect(form.getByLabel('طريقة الدفع')).toHaveValue('mada');
    await form.getByLabel('الكمية').fill('2');
    await form.getByRole('button', { name: 'إنشاء الطلب' }).click();

    await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
    const number = orderNumberIn(page);
    await expect(page.getByText('مستعجل', { exact: true })).toBeVisible();
    await expect(page.getByText('2 × ثوب · جديد')).toBeVisible();
    await expect(page.getByText(/مثبّت في هذا الطلب$/)).toBeVisible();
    // Nothing cut yet: cancelling would give back what was paid, and cancel its tax invoice.
    const cancel = page.getByRole('complementary', { name: 'تعديلات' }).getByRole('region', { name: 'إلغاء الطلب' });
    await expect(cancel.getByText(/^المبلغ المُعاد: /)).toBeVisible();
    await expect(cancel.getByLabel('طريقة الإعادة')).toHaveValue('cash');
    await expect(cancel.getByText(/^تُلغى الفاتورة INV-\d+ بإشعار دائن\.$/)).toBeVisible();

    // The workshop sheet carries the front view he approved.
    expect(await expectPdf(page, page.getByRole('link', { name: 'ورقة الورشة' }))).toContain('/Subtype /Image');

    await page.getByRole('link', { name: 'الدفعات', exact: true }).click();
    await expect(page.getByRole('row', { name: /عربون/ })).toContainText('بطاقة (مدى)');
    await page.getByRole('link', { name: 'المقاسات', exact: true }).click();
    await expect(page.getByRole('main')).toContainText('المقاسات التي يُصنع منها الطلب، كما كانت عند استلامه.');
    await page.getByRole('link', { name: 'السجل', exact: true }).click();
    await expect(page.getByText(/^أُنشئ الطلب من التصميم المعتمد/)).toBeVisible();
    await expect(page.getByText(/^دُفع عربون .+ · بطاقة \(مدى\)$/)).toBeVisible();
    await expectNoSidewaysScroll(page);

    // The studio lists the order under the design.
    await page.goto(studio);
    await expect(page.getByRole('region', { name: 'طلبات من هذا التصميم' }).getByRole('link', { name: new RegExp(`A-${number}`) })).toBeVisible();
  });
});

test('a new shop sets a 30% deposit and prices an alteration, and the counter takes the order with them', async ({ page }, info) => {
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الطلبات', nameEn: 'Orders Shop', owner: 'المالك' });

  await page.goto('/settings/branches');
  const rules = page.getByRole('region', { name: 'القواعد' });
  await expect(rules.getByLabel('العربون الافتراضي، %')).toHaveValue('50');
  await rules.getByLabel('العربون الافتراضي، %').fill('30');
  await rules.getByRole('button', { name: 'حفظ' }).click();
  await expect(rules.getByText('حُفظت التغييرات.')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // An alteration for 30 riyals, done in a day.
  await page.goto('/settings/catalog');
  const garments = page.getByRole('region', { name: 'قطع أخرى وتعديلات' });
  await expect(garments).toContainText('لا يوجد بعد.');
  await garments.locator('summary', { hasText: 'إضافة قطعة أو تعديل' }).click();
  await garments.getByLabel('النوع').selectOption({ label: 'تعديل' });
  await garments.getByLabel('الاسم بالعربية').fill('تضييق');
  await garments.getByLabel('السعر، ر.س').fill('30');
  await garments.getByLabel('أيام العمل').fill('1');
  await garments.getByRole('button', { name: 'إضافة قطعة أو تعديل' }).click();
  await expect(garments.getByText('أُضيف.')).toBeVisible();
  await expect(garments.getByRole('listitem').filter({ hasText: 'تضييق' })).toContainText('30 ر.س');
  await expectNoSidewaysScroll(page);

  // At the counter: the shop's price, and its deposit offered first.
  const mobile = testMobile(info.workerIndex);
  await createCustomer(page, mobile, uniqueName('زياد', mobile));
  await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
  await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^تضييق/ }).click();
  const form = page.getByRole('region', { name: 'السعر والموعد' });
  await expect(form.getByRole('radio', { name: '30%' })).toBeChecked();
  await expect(form.getByLabel('العربون، ر.س')).toHaveValue('9');
  await form.getByLabel('المطلوب تعديله').fill('تضييق الوسط.');
  await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);

  await page.getByRole('link', { name: 'الدفعات', exact: true }).click();
  await expect(page.getByRole('row', { name: /عربون/ })).toContainText('9 ر.س');
  await expect(page.getByRole('definition').filter({ hasText: '21 ر.س' })).toBeVisible();
});
