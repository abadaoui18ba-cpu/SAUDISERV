import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { asOwner, DEMO_TENANT_ID, testMobile } from './support/db';
import { createCustomer, drawSignature, expectNoSidewaysScroll, expectPdf, figureHeight, MEASURES, saveFirstMeasures, signInAsDemoOwner, uniqueName } from './support/flows';

/**
 * M8: an order taken on the phone in four steps (the prototype's phone app), in the demo shop,
 * for customers with test numbers, which the next run removes with their orders (global-setup.ts).
 * Both projects run it: the phone it is made for, and a wide screen.
 */

/** A row of the last screen's summary. */
const row = (page: Page, term: string) => page.locator('dl > div').filter({ has: page.getByRole('term').filter({ hasText: term }) });

const PEOPLE = 'SELECT id FROM customer_profiles WHERE tenant_id = $1 AND customer_id = $2';

/** How many measurement sets the customer's people have. */
async function setsOf(customerId: string): Promise<number> {
  const { rows } = await asOwner((c) =>
    c.query<{ n: number }>(`SELECT count(*)::int AS n FROM measurement_sets WHERE tenant_id = $1 AND profile_id IN (${PEOPLE})`, [DEMO_TENANT_ID, customerId]),
  );
  return rows[0]?.n ?? 0;
}

/** As if the customer had been measured more than a year ago. */
async function makeOutOfDate(customerId: string): Promise<void> {
  await asOwner((c) =>
    c.query(`UPDATE measurement_sets SET taken_at = now() - interval '400 days' WHERE tenant_id = $1 AND profile_id IN (${PEOPLE})`, [DEMO_TENANT_ID, customerId]),
  );
}

test.describe('in the demo shop', () => {
  test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

  test('a new customer: the number, the measurements with plus and minus, the design signed on the screen, then the order with half paid', async ({ page }, info) => {
    const mobile = testMobile(info.workerIndex);
    const name = uniqueName('سلمان', mobile);

    // Step 1: a number no customer has offers a new one, who needs a name.
    await page.goto('/take');
    await expect(page.getByRole('heading', { level: 1, name: 'العميل' })).toBeVisible();
    await expect(page.getByText('الخطوة 1 / 4')).toBeVisible();
    await page.getByLabel('رقم جوال العميل').fill(mobile.local);
    const card = page.getByRole('region', { name: 'عميل جديد' });
    await expect(card).toBeVisible();
    await page.getByRole('button', { name: 'إنشاء الملف وأخذ المقاسات' }).click();
    await expect(card.getByText('أدخل اسم العميل.')).toBeVisible();
    await card.getByLabel('الاسم', { exact: true }).fill(name);
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'إنشاء الملف وأخذ المقاسات' }).click();

    // Step 2: the nine measures typed, the figure following each one (the length alone makes it
    // taller), then half a centimetre either way with plus and minus.
    await expect(page).toHaveURL(/\/take\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/measure$/);
    await expect(page.getByRole('heading', { level: 1, name: 'المقاسات' })).toBeVisible();
    const figure = page.getByRole('img', { name: `مجسم الثوب بمقاسات ${name}` });
    await expect.poll(() => figureHeight(figure)).toBeGreaterThan(0);
    const before = await figureHeight(figure);
    await page.getByLabel('الطول', { exact: true }).fill('160');
    await expect.poll(() => figureHeight(figure)).toBeGreaterThan(before);
    for (const [label, value] of Object.entries(MEASURES)) await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByRole('button', { name: 'الطول زائد 0.5 سم' }).click();
    await expect(page.getByLabel('الطول', { exact: true })).toHaveValue('150.5');
    await page.getByRole('button', { name: 'الصدر ناقص 0.5 سم' }).click();
    await expect(page.getByLabel('الصدر', { exact: true })).toHaveValue('109.5');
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'حفظ المقاسات والمتابعة' }).click();

    // Step 3: nothing is kept until the customer approves on the screen, signed.
    await expect(page).toHaveURL(/\/design\?measured=1$/);
    await expect(page.getByText('حُفظت المقاسات كنسخة جديدة.')).toBeVisible();
    await expect(page.getByText('لا يُحفظ شيء حتى يعتمد العميل على الشاشة.')).toBeVisible();
    await page.getByRole('radio', { name: 'كحلي B-36' }).check();
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'اعرض على العميل' }).click();
    const screen = page.getByRole('dialog');
    await screen.getByRole('button', { name: 'أعجبني. اعتماد' }).click();
    await expect(screen.getByText('B-36').first()).toBeVisible();
    await drawSignature(screen.getByRole('img', { name: 'مربع التوقيع' }));
    await screen.getByRole('button', { name: 'تأكيد الاعتماد' }).click();
    await expect(screen.getByRole('heading', { name: 'شكراً لك. تم اعتماد تصميمك.' })).toBeVisible();
    await screen.getByRole('button', { name: 'للموظف: المتابعة إلى الطلب' }).click();

    // Step 4: the approved design, half of it paid now unless the customer pays otherwise (rule 5).
    await expect(page).toHaveURL(/\/order\?design=[0-9a-f-]{36}$/);
    await expect(page.getByRole('region', { name: /كحلي/ })).toContainText('التصميم المعتمد');
    // The demo shop's stock is on, and one cloth of its list is the design's: the order is made from it.
    await expect(page.getByLabel('القماش').getByRole('option', { selected: true })).toHaveText(/^تويوبو ياباني كحلي · المتاح /);
    await expect(page.getByRole('group', { name: 'العربون الآن' }).getByRole('radio', { name: '50%' })).toBeChecked();
    const deposit = await page.getByLabel('العربون، ر.س').inputValue();
    expect(Number(deposit)).toBeGreaterThan(0);
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: 'إنشاء الطلب' }).click();

    // The end: the order, what was paid, the signature, the confirmation on its way, the receipt.
    await expect(page).toHaveURL(/\/take\/done\/\d+$/);
    const number = /\/take\/done\/(\d+)$/.exec(page.url())?.[1];
    await expect(page.getByRole('heading', { level: 2, name: `A-${number}` })).toBeVisible();
    await expect(row(page, 'العميل')).toContainText(name);
    await expect(row(page, 'العربون المدفوع')).toContainText(`${deposit} ر.س`);
    const signature = page.getByRole('img', { name: 'توقيع العميل' });
    await expect.poll(() => signature.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
    await expect(page.getByText('يصل التأكيد مع رابط الطلب إلى العميل عبر واتساب.')).toBeVisible();
    await expectPdf(page, page.getByRole('link', { name: 'اطبع الإيصال' }));
    await expectNoSidewaysScroll(page);

    await page.getByRole('link', { name: 'العميل التالي' }).click();
    await expect(page).toHaveURL(/\/take$/);
    await expect(page.getByLabel('رقم جوال العميل')).toHaveValue('');
  });

  test('a customer found by number, in English: valid measurements only confirmed, and out-of-date ones taken again before the order', async ({
    page,
    context,
    baseURL,
  }, info) => {
    const mobile = testMobile(info.workerIndex);
    const name = uniqueName('مشعل', mobile);
    const customerId = await createCustomer(page, mobile, name);
    await saveFirstMeasures(page);
    await context.addCookies([{ name: 'khayt_locale', value: 'en', url: baseURL! }]);

    // The number as the customer says it, with the country code: the card, and the person.
    await page.goto('/take');
    await page.getByLabel('Customer mobile number').fill(`+966 ${mobile.local.slice(1)}`);
    await expect(page).toHaveURL(new RegExp(`/take\\?customer=${customerId}$`));
    const card = page.getByRole('region', { name });
    await expect(card.getByText('Found', { exact: true })).toBeVisible();
    await expect(card.getByRole('link', { name: /Self$/ })).toHaveAttribute('aria-current', 'true');
    await expect(card.getByText('Saved measurements are valid. You only confirm them.')).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByRole('link', { name: 'Continue to measurements' }).click();

    // Step 2: still the same, they are only confirmed: no new version.
    await expect(page).toHaveURL(/\/measure$/);
    await expect(page.getByLabel('Length', { exact: true })).toHaveValue('150');
    await page.getByRole('button', { name: 'Measurements are right. Continue' }).click();
    await expect(page).toHaveURL(/\/design$/);
    await expect(page.getByText('Nothing is kept until the customer approves on the screen.')).toBeVisible();
    await expect(page.getByText('Measurements saved as a new version.')).toHaveCount(0);
    expect(await setsOf(customerId)).toBe(1);

    // Step 3: approved as it is.
    await page.getByRole('button', { name: 'Show the customer' }).click();
    const screen = page.getByRole('dialog');
    await screen.getByRole('button', { name: 'I like it. Approve' }).click();
    await drawSignature(screen.getByRole('img', { name: 'Signature box' }));
    await screen.getByRole('button', { name: 'Confirm approval' }).click();
    await expect(screen.getByRole('heading', { name: 'Thank you. Your design is approved.' })).toBeVisible();
    await screen.getByRole('button', { name: 'Staff: continue to the order' }).click();
    await expect(page).toHaveURL(/\/order\?design=[0-9a-f-]{36}$/);
    const order = page.url();

    // Meanwhile the measurements went out of date (rule 3): the order waits for new ones.
    await makeOutOfDate(customerId);
    await page.reload();
    await expect(page.getByText('These measurements are out of date. Measure again before the order.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create order' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Take measurements now' }).click();
    await expect(page).toHaveURL(/\/measure\?design=[0-9a-f-]{36}$/);
    await page.getByRole('button', { name: 'Save measurements and continue' }).click();

    // Back to the same approved design, then on to the order, nothing paid now.
    await expect(page).toHaveURL(/\/design\?design=[0-9a-f-]{36}&measured=1$/);
    await expect(page.getByText('Measurements saved as a new version.')).toBeVisible();
    await expect(page.getByText('Approved by the customer. Any change needs their approval again.')).toBeVisible();
    expect(await setsOf(customerId)).toBe(2);
    await page.getByRole('link', { name: 'Continue to the order' }).click();
    await expect(page).toHaveURL(order);
    await page.getByRole('group', { name: 'Deposit now' }).getByRole('radio', { name: 'None' }).check();
    await page.getByRole('button', { name: 'Create order' }).click();

    await expect(page).toHaveURL(/\/take\/done\/\d+$/);
    await expect(row(page, 'Deposit paid')).toContainText('SAR 0');
    await expect(page.getByText('The confirmation with the order’s link goes to the customer by WhatsApp.')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test('says when a number is not a Saudi mobile, and offers the printed receipt to a customer without one', async ({ page }) => {
    await page.goto('/take');
    const number = page.getByLabel('رقم جوال العميل');
    await number.fill('0412345678');
    await expect(page.getByText('هذا ليس رقم جوال سعودياً. راجع الأرقام.')).toBeVisible();
    await expect(number).toHaveAttribute('aria-invalid', 'true');

    await number.fill('');
    await page.getByRole('button', { name: 'عميل بدون رقم جوال' }).click();
    const card = page.getByRole('region', { name: 'عميل بدون رقم جوال' });
    await expect(card.getByText('بدون رقم يستلم العميل بالإيصال المطبوع.')).toBeVisible();
    await expect(page.getByLabel('رقم جوال العميل')).toHaveCount(0);
    await card.getByRole('button', { name: 'اكتب رقم جوال بدلاً من ذلك' }).click();
    await expect(page.getByLabel('رقم جوال العميل')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});
