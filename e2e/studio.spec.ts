import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { lastText, testMobile } from './support/db';
import { createCustomer, drawSignature, expectNoSidewaysScroll, signInAsDemoOwner, signUpNewShop, uniqueName } from './support/flows';

/**
 * M3: the design studio and the customer's approval, in the demo shop (its customers have test
 * numbers, so the next run removes them and their designs), and the prices of a new shop.
 */

/** The design's total, as the studio shows it under the price lines; only a shop registered for VAT, like the demo shop, says that it includes it. */
const studioTotal = (page: Page, label = 'الإجمالي شامل الضريبة') => page.locator('dt').filter({ hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::dd');

/** The studio's choices, by group: the fieldset's legend. */
const choices = (page: Page, group: string) => page.getByRole('group', { name: group, exact: true });

test.describe('in the demo shop', () => {
  test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

  test('a design sent by text message: the customer asks for a change, then approves it with a signature, which locks it', async ({ page, browser, csp }, info) => {
    const mobile = testMobile(info.workerIndex);
    const name = uniqueName('بدر', mobile);
    await createCustomer(page, mobile, name);

    // A new design for him, from his page.
    await page.getByRole('link', { name: /^تصميم جديد لـ/ }).click();
    await expect(page).toHaveURL(/\/studio\/new\?customer=/);
    await choices(page, 'اللون').getByRole('radio', { name: 'كحلي B-36' }).check();
    await choices(page, 'القصّة').getByRole('radio', { name: 'واسعة' }).check();
    await expect(page.getByText('لم يُحفظ بعد. لا يُحفظ شيء قبل الضغط على حفظ.')).toBeVisible();
    await expectNoSidewaysScroll(page);
    const total = await studioTotal(page).textContent();
    await page.getByRole('button', { name: 'حفظ التصميم' }).click();
    await expect(page).toHaveURL(/\/studio\/[0-9a-f-]{36}\?saved=new$/);
    await expect(page.getByText('حُفظ التصميم.')).toBeVisible();

    // Sent: the link goes in a message (the worker sends it), and the studio shows it once.
    await page.getByRole('button', { name: 'إرسال للاعتماد' }).click();
    await expect(page.getByText('رابط الاعتماد في طريقه إلى العميل. يرى العميل التصميم على جواله.')).toBeVisible();
    const url = await page.getByRole('textbox', { name: 'رابط الاعتماد' }).inputValue();
    expect(await lastText(mobile.e164)).toContain(url);
    const link = new URL(url).pathname;

    // WhatsApp opens the link by itself to draw its preview: the customer hasn't seen it yet.
    const preview = await page.request.get(link, { headers: { 'User-Agent': 'WhatsApp/2.24.20.89 A' } });
    expect(preview.status()).toBe(200);
    await page.reload();
    await expect(page.getByRole('region', { name: 'رابط الاعتماد' })).toContainText('لم يُفتح بعد.');

    // The customer, on his own phone: no sign-in, Arabic first, kept out of search engines.
    const customer = await browser.newPage();
    csp.watch(customer.context());
    const opened = await customer.goto(link);
    expect(opened?.headers()).toMatchObject({ 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' });
    // The link's preview in WhatsApp speaks of his design, with nothing of Khayt's.
    await expect(customer.locator('meta[name="description"]')).toHaveAttribute('content', 'راجع التصميم واعتمده بتوقيعك.');
    await expect(customer.locator('meta[property^="og:"]')).toHaveCount(0);
    await expect(customer.getByRole('heading', { level: 1 })).toHaveText('تصميمك جاهز للمراجعة');
    await expect(customer.getByText('السعر شامل الضريبة', { exact: true }).locator('xpath=following-sibling::b')).toHaveText(total!);
    await expectNoSidewaysScroll(customer);

    // A change request: a note is needed.
    await customer.getByRole('button', { name: 'طلب تعديل' }).click();
    await customer.getByRole('button', { name: 'إرسال الطلب' }).click();
    await expect(customer.getByText('اكتب التعديل الذي تريده، في 500 حرف كحد أقصى.')).toBeVisible();
    await customer.getByLabel('ما التعديل الذي تريده؟').fill('أريد الأكمام أطول بسنتيمتر.');
    await customer.getByRole('button', { name: 'إرسال الطلب' }).click();
    await expect(customer.getByText('أُرسل طلبك. سيرسل لك المحل نسخة جديدة لمراجعتها.')).toBeVisible();

    // The shop sees it beside the design.
    await page.reload();
    await expect(page.getByText('طلب العميل تعديلاً. عدّل واحفظ، ثم أعد الإرسال.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'رابط الاعتماد' })).toContainText(/ فُتح .+\.$/);
    await expect(page.getByText('أريد الأكمام أطول بسنتيمتر.')).toBeVisible();

    // He may still approve this version: a signature is needed.
    await customer.getByRole('button', { name: 'اعتماد التصميم' }).click();
    await customer.getByRole('button', { name: 'تأكيد الاعتماد' }).click();
    await expect(customer.getByText('الرجاء التوقيع داخل المربع أولاً.')).toBeVisible();
    await drawSignature(customer.getByRole('img', { name: 'مربع التوقيع' }));
    await customer.getByRole('button', { name: 'تأكيد الاعتماد' }).click();
    await expect(customer.getByRole('heading', { level: 1 })).toHaveText('شكراً لك. تم اعتماد تصميمك.');
    await expect(customer.getByRole('img', { name: 'توقيع العميل' })).toBeVisible();
    await expectNoSidewaysScroll(customer);
    // Opened again later: approved, and the signature stays with the shop.
    await customer.reload();
    await expect(customer.getByRole('heading', { level: 1 })).toHaveText('تم اعتماد التصميم');
    await expect(customer.getByRole('img', { name: 'توقيع العميل' })).toHaveCount(0);

    // In the studio: approved on the link, with the stored signature, and locked.
    await page.reload();
    await expect(page.getByText(/^اعتمده العميل عبر الرابط،/)).toBeVisible();
    await expect(page.getByText('معتمد ومقفل. أي تعديل يبدأ نسخة جديدة تحتاج اعتماداً من جديد.')).toBeVisible();
    const signature = page.getByRole('img', { name: 'توقيع العميل' });
    await expect.poll(() => signature.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
    await expect(page.getByRole('button', { name: 'إرسال للاعتماد' })).toHaveCount(0);

    // Any edit starts version 2, and the link he has no longer shows the design.
    await choices(page, 'القصّة').getByRole('radio', { name: 'عادية' }).check();
    await page.getByRole('button', { name: 'حفظ كنسخة 2' }).click();
    await expect(page.getByText('بدأت النسخة 2 وتحتاج اعتماداً من جديد.')).toBeVisible();
    await customer.reload();
    await expect(customer.getByRole('heading', { level: 1 })).toHaveText('تغيّر هذا التصميم');
    expect(await customer.content()).not.toContain(name);

    // A link that was never sent.
    expect((await customer.goto(`/l/${'A'.repeat(43)}`))?.status()).toBe(404);
    await expect(customer.getByRole('heading', { level: 1 })).toHaveText('هذا الرابط لا يعمل');
    await customer.close();
  });

  test('at the counter, the customer checks the design on the shop’s screen, in English, and signs there', async ({ page }, info) => {
    const mobile = testMobile(info.workerIndex);
    await createCustomer(page, mobile, uniqueName('مشعل', mobile));
    await page.getByRole('link', { name: /^تصميم جديد لـ/ }).click();
    await expect(page).toHaveURL(/\/studio\/new\?customer=/);

    // The customer screen has its own language: the studio stays in Arabic.
    await page.getByRole('button', { name: 'شاشة العميل' }).click();
    const screen = page.getByRole('dialog');
    await screen.getByRole('button', { name: 'English' }).click();
    await expect(screen.getByRole('button', { name: 'I like it. Approve' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await screen.getByRole('radio', { name: 'Navy B-36' }).check();
    await screen.getByRole('button', { name: 'I like it. Approve' }).click();

    // The whole design is shown before signing; the design is saved and approved in one go.
    await expect(screen.getByRole('heading', { name: 'Please check, then sign' })).toBeVisible();
    await expect(screen.getByText('B-36').first()).toBeVisible();
    await screen.getByRole('button', { name: 'Confirm approval' }).click();
    await expect(screen.getByText('Please sign in the box first.')).toBeVisible();
    await drawSignature(screen.getByRole('img', { name: 'Signature box' }));
    await screen.getByRole('button', { name: 'Confirm approval' }).click();
    await expect(screen.getByRole('heading', { name: 'Thank you. Your design is approved.' })).toBeVisible();
    await screen.getByRole('button', { name: 'Staff: back to the studio' }).click();

    await expect(page).toHaveURL(/\/studio\/[0-9a-f-]{36}$/);
    await expect(page.getByText(/^اعتُمد عند الكاونتر،/)).toBeVisible();
    await expect(choices(page, 'اللون').getByRole('radio', { name: 'كحلي B-36' })).toBeChecked();
    const signature = page.getByRole('img', { name: 'توقيع العميل' });
    await expect.poll(() => signature.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(640);
    await expectNoSidewaysScroll(page);
  });
});

test('a new shop sets its prices from the studio’s note, and the studio prices with them', async ({ page }, info) => {
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الأسعار', nameEn: 'Prices Shop', owner: 'المالك' });
  const step = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'أسعار الثياب' }) });
  await expect(step.getByRole('link', { name: 'حدّد الأسعار' })).toBeVisible();

  // No price yet: the studio says so, and sends the owner to the prices.
  const mobile = testMobile(info.workerIndex);
  await createCustomer(page, mobile, uniqueName('زياد', mobile));
  await page.getByRole('link', { name: /^تصميم جديد لـ/ }).click();
  await expect(page).toHaveURL(/\/studio\/new\?customer=/);
  const design = page.url();
  await expect(page.getByText('لا سعر بعد: يحدد المالك سعر الثوب من الإعدادات.')).toBeVisible();
  await page.getByRole('link', { name: 'حدد الأسعار' }).click();
  await expect(page).toHaveURL(/\/settings\/catalog$/);
  await expectNoSidewaysScroll(page);

  const card = (title: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
  const prices = card('أسعار الثياب');
  const thobe = prices.getByRole('group', { name: 'ثوب', exact: true });
  await thobe.getByLabel('السعر، ر.س').fill('abc');
  await thobe.getByLabel('أيام العمل').fill('0');
  await prices.getByRole('button', { name: 'حفظ' }).click();
  await expect(prices.getByText('سعر من 0.01 إلى 100,000 ر.س، بخانتين عشريتين على الأكثر.')).toBeVisible();
  await expect(prices.getByText('عدد أيام صحيح، من 1 إلى 90.')).toBeVisible();
  await thobe.getByLabel('السعر، ر.س').fill('250');
  await thobe.getByLabel('أيام العمل').fill('6');
  await prices.getByRole('button', { name: 'حفظ' }).click();
  await expect(prices.getByText('حُفظت. التصاميم غير المعتمدة تعرض الأسعار الجديدة، والمعتمدة تبقى بأسعارها.')).toBeVisible();

  // An extra charge for a cloth.
  const cloth = card('القماش والنسيج');
  await cloth.getByRole('textbox', { name: /قطن سويسري/ }).fill('45');
  await cloth.getByRole('button', { name: 'حفظ' }).click();
  await expect(cloth.getByText(/^حُفظت\./)).toBeVisible();
  // Every weave switched off is refused, and the boxes stay as they were ticked.
  for (const weave of ['سادة', 'مقلّم ناعم', 'مبرد']) await cloth.getByRole('checkbox', { name: weave, exact: true }).uncheck();
  await cloth.getByRole('button', { name: 'حفظ' }).click();
  await expect(cloth.getByText('أبقِ خياراً واحداً على الأقل متاحاً في: النسيج.')).toBeVisible();
  await expect(cloth.getByRole('checkbox', { name: 'مبرد', exact: true })).not.toBeChecked();

  // The design is priced now, with the cloth's extra.
  await page.goto(design);
  await choices(page, 'القماش').getByRole('radio', { name: /^قطن سويسري/ }).check();
  await expect(studioTotal(page, 'الإجمالي')).toHaveText('295 ر.س');

  await page.goto('/dashboard');
  await expect(step).toContainText('تم');
  await expect(step.getByRole('link')).toHaveCount(0);
});
