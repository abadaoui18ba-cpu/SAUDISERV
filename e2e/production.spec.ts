import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { testMobile, type TestMobile } from './support/db';
import { createCustomer, expectNoSidewaysScroll, signInAsDemoOwner, signInOnAnotherDevice, signUpNewShop, uniqueName } from './support/flows';

/**
 * M5 in the workshop: the pieces of orders for test customers in the demo shop, which the next
 * run removes with their customers (global-setup.ts), and a new shop's workshop tablet.
 */

/** A number or a name as the app puts it in a sentence: isolated from the words around it. */
const iso = (text: string) => `\u2068${text}\u2069`;

/** An alteration ordered at the counter for a new test customer, nothing paid. Ends on the order; returns its number. */
async function orderAlteration(page: Page, mobile: TestMobile, name: string, alteration: RegExp): Promise<string> {
  await createCustomer(page, mobile, name);
  await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
  await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: alteration }).click();
  const form = page.getByRole('region', { name: 'السعر والموعد' });
  await form.getByRole('group', { name: 'العربون الآن' }).getByRole('radio', { name: 'بدون' }).check();
  await form.getByLabel('المطلوب تعديله').fill('تضييق الوسط 2 سم.');
  await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
  const number = /\/orders\/(\d+)/.exec(page.url())?.[1];
  if (!number) throw new Error(`Not an order page: ${page.url()}`);
  return number;
}

/** The value of one of the figures at the top of a worker's screen. */
const figure = (page: Page, label: string) => page.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');

test('a device that is not a workshop tablet says so, and offers to sign in', async ({ page }) => {
  await page.goto('/workshop');
  await expect(page.getByRole('heading', { name: 'هذا الجهاز ليس تابلت ورشة' })).toBeVisible();
  await page.getByRole('link', { name: 'تسجيل الدخول' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe('in the demo shop', () => {
  test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

  test('an alteration goes to cutting from its order, moves on the board, is given to a tailor on the workshop screen, and the quality check sends it back for rework', async ({
    page,
  }, info) => {
    const mobile = testMobile(info.workerIndex);
    const number = await orderAlteration(page, mobile, uniqueName('ماجد', mobile), /^تعديل/);
    const order = iso(`A-${number}`);

    // Its production tab: the owner sends it to cutting and gives cutting to Imran.
    await page.getByRole('link', { name: 'الإنتاج', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/orders/${number}\\?tab=production$`));
    await page.getByRole('button', { name: 'إرسال إلى القص' }).click();
    await expect(page.getByText(`انتقل ${order} إلى القص.`)).toBeVisible();
    await page.getByLabel('من يتولى القص').selectOption({ label: 'عمران خان' });
    await expect(page.getByText(`يتولى ${iso('عمران خان')} القص في ${order}.`)).toBeVisible();
    await expectNoSidewaysScroll(page);

    // The board: in cutting with Imran's name; its arrow moves it on to sewing.
    await page.goto('/board');
    const column = (stage: string) => page.getByRole('region', { name: stage, exact: true });
    await expect(column('القص').getByRole('article', { name: `A-${number}`, exact: true })).toContainText('عمران');
    await expectNoSidewaysScroll(page);
    await page.getByRole('button', { name: `نقل ${order} إلى الخياطة` }).click();
    await expect(page.getByText(`انتقل ${order} إلى الخياطة.`)).toBeVisible();
    await expect(column('الخياطة').getByRole('article', { name: `A-${number}`, exact: true })).toBeVisible();

    // The workshop screen: nobody sews it yet; the owner opens Rafiq's screen and gives it to him.
    await page.goto('/station');
    await page.getByRole('navigation', { name: 'العامل' }).getByRole('link', { name: /رفيق/ }).click();
    await expect(page).toHaveURL(/\/station\?worker=[0-9a-f-]{36}$/);
    const piece = page.getByRole('article', { name: `A-${number}`, exact: true });
    await expect(page.getByRole('region', { name: 'بانتظار عامل في الخياطة' }).getByRole('article', { name: `A-${number}`, exact: true })).toBeVisible();
    await expect(piece).toContainText('المطلوب: تضييق الوسط 2 سم.');
    await piece.getByRole('button', { name: `أسندها إلى ${iso('رفيق')}` }).click();
    await expect(page.getByText(`أصبح ${order} لدى ${iso('رفيق أحمد')}.`)).toBeVisible();
    await expect(page.getByRole('region', { name: 'قطعي' }).getByRole('article', { name: `A-${number}`, exact: true })).toBeVisible();
    await expectNoSidewaysScroll(page);

    // A problem reported from his screen shows on the order.
    await piece.getByText('بلّغ عن مشكلة').click();
    await piece.getByLabel('ما المشكلة؟').fill('القماش لا يكفي للتضييق.');
    await piece.getByRole('button', { name: 'بلّغ', exact: true }).click();
    await expect(page.getByText('تم التبليغ. يراه المشرف في الطلب.')).toBeVisible();
    await expect(piece).toContainText('مشكلة: القماش لا يكفي للتضييق.');

    // Finished for him: an alteration has no embroidery, so it goes to finishing.
    await piece.getByRole('button', { name: 'انتهيت. إلى التشطيب والكي' }).click();
    await expect(page.getByText(`انتقل ${order} إلى التشطيب والكي.`)).toBeVisible();

    // The order: finishing done, then the quality check sends it back to sewing, with the reason.
    await page.goto(`/orders/${number}?tab=production`);
    await page.getByRole('button', { name: 'إنهاء التشطيب والكي' }).click();
    await expect(page.getByText(`انتقل ${order} إلى فحص الجودة.`)).toBeVisible();
    await page.getByLabel('إلى مرحلة').selectOption({ label: 'الخياطة' });
    await page.getByRole('button', { name: 'إرجاع لإعادة العمل' }).click();
    // The empty reason is refused beside the field, which takes the focus.
    await expect(page.getByLabel('ما يجب إعادته')).toBeFocused();
    await expect(page.getByLabel('ما يجب إعادته')).toHaveAccessibleDescription(/هذه الخانة مطلوبة\./);
    await page.getByLabel('ما يجب إعادته').fill('الوسط أضيق من المقاس.');
    await page.getByRole('button', { name: 'إرجاع لإعادة العمل' }).click();
    await expect(page.getByText(`أُرجع ${order} إلى الخياطة لإعادة العمل.`)).toBeVisible();
    await expect(page.getByText('إعادة عمل ×1')).toBeVisible();
    await expectNoSidewaysScroll(page);

    // Every step is in the timeline.
    await page.getByRole('link', { name: 'السجل', exact: true }).click();
    const timeline = page.getByRole('main');
    await expect(timeline.getByText('أُرسل إلى القص', { exact: true })).toBeVisible();
    await expect(timeline.getByText(`أُسندت مرحلة القص إلى ${iso('عمران خان')}`)).toBeVisible();
    await expect(timeline.getByText('بُلّغ عن مشكلة في مرحلة الخياطة: القماش لا يكفي للتضييق.')).toBeVisible();
    await expect(timeline.getByText(`أنهى ${iso('رفيق أحمد')} مرحلة الخياطة`)).toBeVisible();
    await expect(timeline.getByText('أُرجع إلى الخياطة لإعادة العمل: الوسط أضيق من المقاس.')).toBeVisible();

    // Back in Rafiq's queue, marked as rework, with what the check found; the board says it too.
    await page.goto('/station');
    await page.getByRole('navigation', { name: 'العامل' }).getByRole('link', { name: /رفيق/ }).click();
    const again = page.getByRole('region', { name: 'قطعي' }).getByRole('article', { name: `A-${number}`, exact: true });
    await expect(again).toContainText('إعادة عمل ×1');
    await expect(again).toContainText(`أُرجعت إلى الخياطة: ${iso('الوسط أضيق من المقاس.')}`);
    await expectNoSidewaysScroll(page);
    await page.goto('/board');
    await expect(column('الخياطة').getByRole('article', { name: `A-${number}`, exact: true })).toContainText(`أُرجعت إلى الخياطة: ${iso('الوسط أضيق من المقاس.')}`);
    await expectNoSidewaysScroll(page);
  });
});

test('a new shop’s workshop tablet: the owner sets a cutter’s PIN and the tablet up, the cutter takes and finishes a piece on it, and the owner signs the tablet out', async ({
  page,
  browser,
  baseURL,
  csp,
}, info) => {
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل الورشة', nameEn: 'Workshop Shop', owner: 'المالك' });

  // A cutter, then their PIN: an obvious one is refused.
  await page.goto('/settings/team/new');
  await page.getByLabel('الاسم بالعربية').fill('قاسم');
  await page.getByLabel('الدور').selectOption('cutter');
  await page.getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('أُضيف إلى الفريق.')).toBeVisible();
  const pin = page.getByRole('region', { name: 'رمز الورشة' });
  await expect(pin.getByText('لا رمز بعد.')).toBeVisible();
  await pin.getByLabel('رمز جديد').fill('1234');
  await pin.getByRole('button', { name: 'ضبط الرمز' }).click();
  await expect(pin.getByText('سهل التخمين. اختر غيره.')).toBeVisible();
  await pin.getByLabel('رمز جديد').fill('2580');
  await pin.getByRole('button', { name: 'ضبط الرمز' }).click();
  await expect(pin.getByText('ضُبط الرمز.')).toBeVisible();
  await expect(pin.getByText('الرمز مضبوط.')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Something to cut: an alteration in the catalog, ordered at the counter and sent to cutting.
  await page.goto('/settings/catalog');
  const garments = page.getByRole('region', { name: 'قطع أخرى وتعديلات' });
  await garments.locator('summary', { hasText: 'إضافة قطعة أو تعديل' }).click();
  await garments.getByLabel('النوع').selectOption({ label: 'تعديل' });
  await garments.getByLabel('الاسم بالعربية').fill('تضييق');
  await garments.getByLabel('السعر، ر.س').fill('30');
  await garments.getByLabel('أيام العمل').fill('1');
  await garments.getByRole('button', { name: 'إضافة قطعة أو تعديل' }).click();
  await expect(garments.getByText('أُضيف.')).toBeVisible();
  const customer = testMobile(info.workerIndex);
  const number = await orderAlteration(page, customer, uniqueName('زياد', customer), /^تضييق/);
  const order = iso(`A-${number}`);
  await page.getByRole('link', { name: 'الإنتاج', exact: true }).click();
  await page.getByRole('button', { name: 'إرسال إلى القص' }).click();
  await expect(page.getByText(`انتقل ${order} إلى القص.`)).toBeVisible();

  // The owner makes this device the workshop tablet, and is signed out on it.
  await page.goto('/settings/team');
  await page.getByLabel('اسم التابلت').fill('طاولة القص');
  await page.getByRole('button', { name: 'استخدم هذا الجهاز تابلتاً للورشة' }).click();
  await expect(page).toHaveURL(/\/workshop$/);
  await expect(page.getByRole('heading', { level: 1, name: 'من يعمل الآن؟' })).toBeVisible();
  await expect(page.getByText('طاولة القص · محل الورشة')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/workshop$/);

  // The cutter: their name, a wrong PIN on the keys, then theirs.
  await page.getByRole('link', { name: /قاسم/ }).click();
  const keys = page.getByRole('group', { name: 'أزرار الأرقام' });
  for (const digit of '1111') await keys.getByRole('button', { name: digit, exact: true }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('رمز خاطئ. بقيت 4 محاولات.');
  await expect(page.getByLabel('رمز قاسم')).toHaveValue('');
  await expectNoSidewaysScroll(page);
  for (const digit of '2580') await keys.getByRole('button', { name: digit, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'قاسم' })).toBeVisible();

  // Their screen: the piece waits at cutting for anyone; they take it, finish it, and lock the tablet.
  const piece = page.getByRole('article', { name: `A-${number}`, exact: true });
  await expect(page.getByRole('region', { name: 'بانتظار عامل في القص' })).toContainText(`A-${number}`);
  await expect(page.getByRole('link', { name: `A-${number}` })).toHaveCount(0);
  await expect(figure(page, 'أنجزت اليوم')).toHaveText('0');
  await piece.getByRole('button', { name: 'خذها' }).click();
  await expect(page.getByText(`أصبح ${order} لك.`)).toBeVisible();
  await expect(page.getByRole('region', { name: 'قطعي' }).getByRole('article', { name: `A-${number}`, exact: true })).toBeVisible();
  await expect(figure(page, 'في قائمتي')).toHaveText('1');
  await expectNoSidewaysScroll(page);
  await piece.getByRole('button', { name: 'انتهيت. إلى الخياطة' }).click();
  await expect(page.getByText(`انتقل ${order} إلى الخياطة. أُضيفت قطعة واحدة إلى حسابك.`)).toBeVisible();
  await expect(page.getByText('القائمة فارغة. لا شيء ينتظر في هذه المحطة.')).toBeVisible();
  await expect(figure(page, 'أنجزت اليوم')).toHaveText('1');
  await page.getByRole('button', { name: 'قفل' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'من يعمل الآن؟' })).toBeVisible();

  // The owner, on their own phone: the tablet is listed, and signed out.
  const theirs = await browser.newContext();
  csp.watch(theirs);
  await signInOnAnotherDevice(theirs, baseURL, owner);
  const phone = await theirs.newPage();
  await phone.goto('/settings/team');
  // The card, around its table of the same name.
  const tablets = phone.getByRole('region', { name: 'أجهزة الورشة' }).first();
  await expect(tablets).toContainText('طاولة القص');
  await tablets.getByRole('button', { name: 'إخراج طاولة القص' }).click();
  await expect(tablets.getByText('لا أجهزة ورشة بعد.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'هذا الجهاز ليس تابلت ورشة' })).toBeVisible();
  await theirs.close();
});
