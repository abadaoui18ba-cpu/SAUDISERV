import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { asOwner, DEMO_TENANT_ID, testMobile, type TestMobile } from './support/db';
import { arabicDigits, expectNoSidewaysScroll, signInAsDemoOwner } from './support/flows';

/**
 * M2 at the counter, in the demo shop: every customer made here has a test number, so the next
 * run removes it (global-setup.ts).
 */
test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

/** Plausible measurements, in centimetres, by their Arabic labels. */
const MEASURES = {
  الطول: '150',
  الكتف: '47',
  'طول الكم': '62',
  الصدر: '110',
  الوسط: '100',
  الحوض: '108',
  الرقبة: '41',
  الكبك: '24',
  'وسع الأسفل': '62',
};

/** A name nobody else in the run has: the test number's last six digits. */
const uniqueName = (first: string, mobile: TestMobile) => `${first} التجربة ${mobile.local.slice(-6)}`;

/** From the counter: the number, the offer of a new customer, the form, then their page. Returns the id. */
async function createCustomer(page: Page, mobile: TestMobile, name: string): Promise<string> {
  await page.goto('/customers');
  const search = page.getByRole('searchbox', { name: 'ابحث بالاسم أو رقم الجوال' });
  await search.fill(mobile.local);
  await search.press('Enter');
  await expect(page.getByText('لا يوجد ملف بهذا الرقم')).toBeVisible();
  await page.getByRole('link', { name: 'عميل جديد، خذ المقاسات' }).click();
  await expect(page).toHaveURL(/\/customers\/new\?mobile=/);
  await expect(page.getByLabel('رقم الجوال')).toHaveValue(`${mobile.local.slice(0, 3)} ${mobile.local.slice(3, 6)} ${mobile.local.slice(6)}`);
  await page.getByLabel('الاسم', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'حفظ العميل' }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}\?created=person$/);
  return new URL(page.url()).pathname.split('/')[2]!;
}

const sheet = (page: Page) => page.locator('form#measure');

async function typeMeasures(page: Page, values: Record<string, string>): Promise<void> {
  for (const [label, value] of Object.entries(values)) await sheet(page).getByLabel(label, { exact: true }).fill(value);
}

async function saveFirstMeasures(page: Page): Promise<void> {
  await typeMeasures(page, MEASURES);
  await page.getByRole('button', { name: 'حفظ المقاسات' }).click();
  await expect(page.getByText('حُفظت المقاسات.')).toBeVisible();
}

test('the counter starts from the number: a new customer is measured, and the warnings never block', async ({ page }, info) => {
  const mobile = testMobile(info.workerIndex);
  const name = uniqueName('سلمان', mobile);
  const id = await createCustomer(page, mobile, name);
  await expect(page.getByText('أُنشئ الملف. خذ المقاسات الآن.')).toBeVisible();
  const passport = page.getByRole('region', { name: /بطاقة المقاسات/ });
  await expect(passport).toContainText('لم تؤخذ بعد');
  await expect(page.getByRole('img', { name: `مجسم الثوب بمقاسات ${name}` })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // A mistyped sleeve: the check before cutting shows as it is typed, and the save goes through.
  await typeMeasures(page, { ...MEASURES, 'طول الكم': '92' });
  const warnings = page.getByText('راجع قبل القص');
  await expect(warnings).toBeVisible();
  await expect(page.getByText('طول الكم غير معتاد مع هذا الطول. هل أُدخل الرقم خطأ؟')).toBeVisible();
  await page.getByRole('button', { name: 'حفظ المقاسات' }).click();
  await expect(page.getByText('حُفظت المقاسات.')).toBeVisible();
  await expect(passport).toContainText('سارية');

  // Corrected: a new version, with the change beside the sleeve.
  await typeMeasures(page, { 'طول الكم': '62' });
  await expect(warnings).toBeHidden();
  await page.getByRole('button', { name: 'حفظ كنسخة جديدة' }).click();
  await expect(page.getByText('حُفظت نسخة جديدة، تغيّر مقاس واحد.')).toBeVisible();
  await expect(sheet(page)).toContainText('−30');

  // The same values again: nothing to save.
  await page.getByRole('button', { name: 'حفظ كنسخة جديدة' }).click();
  await expect(page.getByText('لم يتغير أي مقاس.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'سجل النسخ' }).getByRole('link')).toHaveCount(2);

  // Found again by name, whatever the spelling of the ending (ة or ه).
  await page.goto(`/customers?q=${encodeURIComponent(`التجربه ${mobile.local.slice(-6)}`)}`);
  await expect(page.getByRole('heading', { name: 'نتائج البحث' })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(new RegExp(`/customers/${id}\\?`));

  // And the whole number, typed with an Arabic keyboard, opens the customer straight away.
  await page.goto('/customers');
  const search = page.getByRole('searchbox', { name: 'ابحث بالاسم أو رقم الجوال' });
  await search.fill(arabicDigits(mobile.local));
  await search.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/customers/${id}\\?q=`));
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
});

test('measurements in inches, an earlier version on the figure, and a second person', async ({ page }, info) => {
  const mobile = testMobile(info.workerIndex);
  await createCustomer(page, mobile, uniqueName('فهد', mobile));
  await saveFirstMeasures(page);
  await typeMeasures(page, { الصدر: '112' });
  await page.getByRole('button', { name: 'حفظ كنسخة جديدة' }).click();
  await expect(page.getByText('حُفظت نسخة جديدة، تغيّر مقاس واحد.')).toBeVisible();

  // Inches, on this device.
  const units = page.getByRole('group', { name: 'الوحدة' });
  await units.getByRole('button', { name: 'إنش' }).click();
  await expect(units.getByRole('button', { name: 'إنش' })).toHaveAttribute('aria-pressed', 'true');
  const chest = sheet(page).getByLabel('الصدر', { exact: true });
  await expect(chest).toHaveValue('44.1');
  await expect(sheet(page).getByLabel('الطول', { exact: true })).toHaveValue('59.1');
  // Saving in inches moves nothing that wasn't touched.
  await page.getByRole('button', { name: 'حفظ كنسخة جديدة' }).click();
  await expect(page.getByText('لم يتغير أي مقاس.')).toBeVisible();
  await units.getByRole('button', { name: 'سم' }).click();
  await expect(chest).toHaveValue('112');

  // The earlier version, shown for reference.
  await page.getByRole('region', { name: 'سجل النسخ' }).getByRole('link', { name: /نسخة سابقة/ }).click();
  await expect(page.getByText(/هذه نسخة سابقة بتاريخ/)).toBeVisible();
  await expect(chest).toHaveValue('110');
  await expect(chest).not.toBeEditable();
  await expect(page.getByRole('button', { name: 'حفظ كنسخة جديدة' })).toHaveCount(0);
  await page.getByRole('link', { name: 'العودة إلى النسخة الحالية' }).click();
  await expect(chest).toHaveValue('112');
  await expect(chest).toBeEditable();

  // A son, with his own passport.
  await page.getByRole('link', { name: 'إضافة شخص' }).click();
  await expectNoSidewaysScroll(page);
  await page.getByLabel('الاسم', { exact: true }).fill('ريان');
  await page.getByLabel('الصلة').selectOption('son');
  await page.getByLabel('سنة الميلاد').fill(String(new Date().getFullYear() - 10));
  await page.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page.getByText(/خذ مقاساته الآن/)).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'الأشخاص' }).getByRole('link', { name: /ريان/ })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: /بطاقة المقاسات/ })).toContainText('لم تؤخذ بعد');
  await expect(page.getByRole('button', { name: 'حفظ المقاسات' })).toBeVisible();
});

test('out-of-date measurements come back with a quick check of three measures', async ({ page }, info) => {
  const mobile = testMobile(info.workerIndex);
  await createCustomer(page, mobile, uniqueName('ناصر', mobile));
  await saveFirstMeasures(page);

  // Thirteen months later.
  await asOwner((c) =>
    c.query(
      `UPDATE measurement_sets SET taken_at = now() - interval '400 days'
        WHERE profile_id IN (SELECT p.id FROM customer_profiles p JOIN customers c ON c.id = p.customer_id WHERE c.tenant_id = $1 AND c.mobile = $2)`,
      [DEMO_TENANT_ID, mobile.e164],
    ),
  );
  await page.reload();
  const passport = page.getByRole('region', { name: /بطاقة المقاسات/ });
  await expect(passport).toContainText('تحتاج مراجعة');
  await expect(passport).toContainText('مراجعة سريعة: أعد قياس هذه الثلاثة بالسنتيمتر');
  await expect(passport.getByLabel('الصدر')).toHaveValue('110');
  await expectNoSidewaysScroll(page);

  await passport.getByLabel('الصدر').fill('114');
  await passport.getByRole('button', { name: 'حفظ المراجعة' }).click();
  await expect(page).toHaveURL(/checked=big/);
  await expect(page.getByText('حُفظت. تغيّر أحد المقاسات بأكثر من 3 سم، ويُنصح بإعادة القياس كاملاً.')).toBeVisible();
  await expect(passport).toContainText('سارية');
  await expect(passport).toContainText('مؤكدة بمراجعة سريعة');
  await expect(sheet(page).getByLabel('الصدر', { exact: true })).toHaveValue('114');
});

test('a number belongs to one customer of the shop', async ({ page }, info) => {
  const mobile = testMobile(info.workerIndex);
  const id = await createCustomer(page, mobile, uniqueName('سعد', mobile));
  await page.goto(`/customers/new?mobile=${mobile.local}`);
  await page.getByLabel('الاسم', { exact: true }).fill(uniqueName('سعد الثاني', mobile));
  await page.getByRole('button', { name: 'حفظ العميل' }).click();
  await expect(page.getByLabel('رقم الجوال')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('[data-form-message]')).toContainText('هذا الرقم لعميل آخر في محلك.');
  await page.getByRole('link', { name: 'افتح ملفه' }).click();
  await expect(page).toHaveURL(new RegExp(`/customers/${id}$`));
});

test('on request, the owner downloads a customer’s data, then deletes it', async ({ page }, info) => {
  const mobile = testMobile(info.workerIndex);
  const name = uniqueName('وليد', mobile);
  const id = await createCustomer(page, mobile, name);
  await saveFirstMeasures(page);

  const privacy = page.getByRole('region', { name: 'البيانات والخصوصية' });
  const [download] = await Promise.all([page.waitForEvent('download'), privacy.getByRole('link', { name: 'تنزيل بياناته' }).click()]);
  const data = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(data.customer).toMatchObject({ name, mobile: mobile.e164, channel: 'whatsapp' });
  expect(data.profiles).toHaveLength(1);
  expect(data.profiles[0].measurements[0].cm).toMatchObject({ length: 150, chest: 110, sleeve: 62 });

  // The download is in the access log.
  await page.reload();
  await expect(page.getByRole('region', { name: 'من فتح هذا الملف' })).toContainText('نزّل البيانات');

  await privacy.getByRole('link', { name: 'حذف العميل وبياناته' }).click();
  await expect(page).toHaveURL(new RegExp(`/customers/${id}/delete$`));
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'حذف نهائي' }).click();
  await expect(page.getByText('أكّد أنك تفهم أن الحذف نهائي.')).toBeVisible();
  await page.getByLabel('أفهم أن الحذف نهائي').check();
  await page.getByRole('button', { name: 'حذف نهائي' }).click();
  await expect(page).toHaveURL(/\/customers\?deleted=1$/);
  await expect(page.getByText('حُذف العميل وبياناته.')).toBeVisible();
  expect((await page.goto(`/customers/${id}`))?.status()).toBe(404);
});
