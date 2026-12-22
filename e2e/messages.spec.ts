import type { Page } from '@playwright/test';
import { expect, test } from './support/test';
import { asOwner, lastText, messagesTo, optOutToken, testMobile, textsTo, type TestMobile } from './support/db';
import { createCustomer, expectNoSidewaysScroll, signUpNewShop, uniqueName } from './support/flows';

/**
 * M7 in a new shop, so its messages are its own: the owner words the confirmation, switches the
 * delay off and sets the reminder's time; the customer gets the shop's words (the worker sends
 * them to the development outbox); the order page shows what the customer sees and the messages
 * sent; a failed message is tried again from there and one waiting is stopped from the outbox.
 * Then an offer, which goes only to customers who agreed, and its link that stops offers.
 *
 * Offers go only in the day (09:00 to 20:00 Riyadh), so these tests read an offer's link from the
 * database, not from a text that may not have gone yet.
 */

/** An alteration the new shop can take orders for, as Setup adds it. */
async function addAlteration(page: Page): Promise<void> {
  await page.goto('/settings/catalog');
  const garments = page.getByRole('region', { name: 'قطع أخرى وتعديلات' });
  await garments.locator('summary', { hasText: 'إضافة قطعة أو تعديل' }).click();
  await garments.getByLabel('النوع').selectOption({ label: 'تعديل' });
  await garments.getByLabel('الاسم بالعربية').fill('تقصير');
  await garments.getByLabel('السعر، ر.س').fill('80');
  await garments.getByLabel('أيام العمل').fill('1');
  await garments.getByRole('button', { name: 'إضافة قطعة أو تعديل' }).click();
  await expect(garments.getByText('أُضيف.')).toBeVisible();
}

/** Sets a message's state as the sender would leave it (the worker sends at once: a test can't catch it waiting or make it fail). */
async function setMessage(id: string, status: 'failed' | 'queued', note: string | null): Promise<void> {
  await asOwner((c) => c.query("UPDATE outbound_messages SET status = $2, note = $3, send_at = now() + interval '1 day', updated_at = now() WHERE id = $1", [id, status, note]));
}

const CONFIRMED = 'أهلاً بك في محل الرسائل. طلبك {no} مسجل، وموعده {date}. تابعه: ';

/** A name as the app puts it in a sentence: isolated from the words around it. */
const iso = (text: string) => `\u2068${text}\u2069`;

test('the owner words the messages; the customer gets them; the order page and the outbox show what went', async ({ page }, info) => {
  test.slow();
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الرسائل', nameEn: 'Messages Shop', owner: 'المالك' });

  await page.goto('/settings');
  await page.getByRole('link', { name: 'رسائل العملاء' }).click();
  await expect(page).toHaveURL(/\/settings\/messages$/);
  await expect(page.getByRole('heading', { level: 2, name: 'رسائل الخدمة' })).toBeVisible();
  for (const name of ['تأكيد الطلب', 'تذكير البروفة', 'تأخير', 'جاهز', 'تم التسليم']) await expect(page.getByRole('region', { name, exact: true })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The confirmation in the shop's words: it must keep the customer's link, which a tap puts where the cursor is.
  const confirmed = page.getByRole('region', { name: 'تأكيد الطلب', exact: true });
  await confirmed.getByRole('link', { name: 'تعديل النص' }).click();
  await expect(page).toHaveURL(/\?edit=confirmed#tpl-confirmed$/);
  const arabic = confirmed.getByLabel('بالعربية', { exact: true });
  await arabic.fill(CONFIRMED.trim());
  await confirmed.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(confirmed.getByText(/^أبقِ \{link\} \(.+\): هذه الرسالة تحتاجها\.$/)).toBeVisible();
  await arabic.fill(CONFIRMED);
  await confirmed.getByRole('button', { name: /\{link\}/ }).click();
  await expect(arabic).toHaveValue(`${CONFIRMED}{link}`);
  await expect(confirmed.getByText(/مع قيمها: رسالة نصية واحدة\.$|مع قيمها: رسالتان نصيتان\.$/).first()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await confirmed.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page).toHaveURL(/\?saved=confirmed#tpl-confirmed$/);
  await expect(confirmed.getByText('حُفظ. تستخدم الرسائل الجديدة هذا النص.')).toBeVisible();
  await expect(confirmed.getByText(/أهلاً بك في محل الرسائل/)).toBeVisible();

  // The delay switched off, and the reminder the day before at 18:30.
  const delayed = page.getByRole('region', { name: 'تأخير', exact: true });
  const delaySwitch = delayed.getByRole('switch', { name: 'إرسال «تأخير» تلقائياً' });
  await expect(delaySwitch).toHaveAttribute('aria-checked', 'true');
  await delaySwitch.click();
  await expect(delayed.getByText('متوقفة: لم تعد تُرسل تلقائياً.')).toBeVisible();
  await expect(delaySwitch).toHaveAttribute('aria-checked', 'false');
  const reminder = page.getByRole('region', { name: 'تذكير البروفة', exact: true });
  await reminder.getByLabel('في اليوم السابق، الساعة').selectOption('18:30');
  await reminder.getByRole('button', { name: 'احفظ الوقت' }).click();
  await expect(reminder.getByText('حُفظ. تذكيرات البروفات التي تُحجز من الآن تُرسل في هذا الوقت.')).toBeVisible();
  await page.reload();
  await expect(reminder.getByLabel('في اليوم السابق، الساعة')).toHaveValue('18:30');
  await expect(delaySwitch).toHaveAttribute('aria-checked', 'false');

  // An order: the customer gets the confirmation in the shop's words, with the order's link.
  await addAlteration(page);
  const mobile = testMobile(info.workerIndex);
  const name = uniqueName('ماجد', mobile);
  await createCustomer(page, mobile, name);
  await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
  await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^تقصير/ }).click();
  const take = page.getByRole('region', { name: 'السعر والموعد' });
  await take.getByLabel('المطلوب تعديله').fill('تقصير الكم 1 سم.');
  await take.getByRole('button', { name: 'إنشاء الطلب' }).click();
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
  const number = /\/orders\/(\d+)/.exec(page.url())?.[1] ?? '';
  const text = await lastText(mobile.e164, 'أهلاً بك في محل الرسائل');
  expect(text).toMatch(new RegExp(`^محل الرسائل: أهلاً بك في محل الرسائل\\. طلبك A-${number} مسجل، وموعده .+\\. تابعه: http\\S+/r/[A-Za-z0-9_-]{43}$`));

  // What the customer sees, and the messages sent, on the order page.
  await page.getByRole('link', { name: 'ما يراه العميل', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/orders/${number}\\?tab=customer$`));
  const preview = page.getByRole('region', { name: 'ما يراه العميل', exact: true });
  await expect(preview.getByRole('heading', { name: 'استلمنا طلبك' })).toBeVisible();
  await expect(preview.getByRole('list', { name: 'مراحل طلبك' }).getByRole('listitem')).toHaveCount(4);
  await expect(page.getByRole('region', { name: 'رابط العميل' }).getByText(/^أُرسل في .+، ويُفتح حتى .+\.$/)).toBeVisible();
  const sent = page.getByRole('list', { name: 'الرسائل إلى العميل' }).getByRole('listitem');
  await expect(sent).toHaveCount(1);
  await expect(sent).toContainText('تأكيد الطلب');
  await expect(sent).toContainText(/أُرسلت|وصلت/);
  await sent.getByText('نص الرسالة').click();
  await expect(sent.getByText(/أهلاً بك في محل الرسائل/)).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The provider refused it: the counter tries again from the order page, and the worker sends it.
  const [message] = await messagesTo(mobile.e164);
  await setMessage(message!.id, 'failed', 'busy line');
  await page.reload();
  await expect(sent).toContainText('تعذّر الإرسال');
  await expect(sent).toContainText('لم يقبلها مزود الرسائل: busy line');
  // The page shows where it stands now: waiting, or already sent again (the worker is quick).
  await sent.getByRole('button', { name: 'أعد المحاولة' }).click();
  await expect(sent).not.toContainText('تعذّر الإرسال');
  await expect(sent).not.toContainText('busy line');
  await expect.poll(() => textsTo(mobile.e164), { timeout: 10_000 }).toBe(2);
  await page.reload();
  await expect(sent).toContainText(/أُرسلت|وصلت/);

  // The outbox: the message, its customer and order; one waiting is stopped there.
  await setMessage(message!.id, 'queued', null);
  await page.goto('/settings/messages');
  await page.getByRole('link', { name: 'صندوق الصادر' }).click();
  await expect(page).toHaveURL(/\/settings\/messages\/outbox$/);
  const row = page.getByRole('list', { name: 'صندوق الصادر' }).getByRole('listitem').filter({ hasText: `A-${number}` });
  await expect(row).toContainText('تأكيد الطلب');
  await expect(row).toContainText('بانتظار الإرسال');
  await expect(row.getByRole('link', { name })).toBeVisible();
  await expectNoSidewaysScroll(page);
  // Stopped, it says so in place of its button.
  await row.getByRole('button', { name: 'لا ترسلها' }).click();
  await expect(row.getByRole('button')).toHaveCount(0);
  await expect(row).toContainText('لم تُرسل');
  await expect(row).toContainText('أوقفها المحل.');
  await page.getByRole('link', { name: /^بانتظار الإرسال/ }).click();
  await expect(page.getByText('لا شيء بانتظار الإرسال.')).toBeVisible();
});

/** A customer who agrees to offers and reads English, from the counter. Returns the id. */
async function createFan(page: Page, mobile: TestMobile, name: string): Promise<string> {
  await page.goto(`/customers/new?mobile=${mobile.local}`);
  await page.getByLabel('الاسم', { exact: true }).fill(name);
  await page.getByRole('radio', { name: 'الإنجليزية' }).check();
  await page.getByRole('checkbox', { name: 'يوافق على رسائل العروض' }).check();
  await page.getByRole('button', { name: 'حفظ العميل' }).click();
  await expect(page).toHaveURL(/\/customers\/[0-9a-f-]{36}\?created=person$/);
  return new URL(page.url()).pathname.split('/')[2]!;
}

test('an offer goes only to customers who agreed, and its link stops offers', async ({ page, browser, csp }, info) => {
  test.slow();
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل العروض', nameEn: 'Offers Shop', owner: 'المالك' });
  const offers = page.getByRole('region', { name: 'العروض', exact: true });

  // Two customers: one agrees to offers, in English; the other doesn't.
  const fan = testMobile(info.workerIndex);
  const fanId = await createFan(page, fan, uniqueName('سامي', fan));
  await expect(page.getByRole('definition').filter({ hasText: 'الإنجليزية' })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: /^ممنوحة/ })).toBeVisible();
  const other = testMobile(info.workerIndex);
  await createCustomer(page, other, uniqueName('خالد', other));

  // The offer: a name, and words without values.
  await page.goto('/settings/messages');
  await expect(offers.getByText('لا عروض بعد. اكتب عرضاً لموسم أو مناسبة ثم أرسله.')).toBeVisible();
  await expect(offers).toContainText('(عميل واحد)');
  await offers.getByRole('link', { name: 'عرض جديد' }).click();
  const draft = page.getByRole('region', { name: 'عرض جديد' });
  await draft.getByLabel('الاسم بالعربية').fill('عرض العيد');
  await draft.getByLabel('الاسم بالإنجليزية').fill('Eid offer');
  await draft.getByLabel('بالعربية', { exact: true }).fill('خصم 10% على تفصيل طلبك {no} حتى نهاية الشهر.');
  await draft.getByLabel('بالإنجليزية', { exact: true }).fill('10% off tailoring until the end of the month.');
  await draft.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(draft.getByText('{no} ليست قيمة تحملها هذه الرسالة.')).toBeVisible();
  await draft.getByLabel('الاسم بالعربية').fill('عرض العيد');
  await draft.getByLabel('الاسم بالإنجليزية').fill('Eid offer');
  await draft.getByLabel('بالعربية', { exact: true }).fill('خصم 10% على التفصيل حتى نهاية الشهر.');
  await draft.getByLabel('بالإنجليزية', { exact: true }).fill('10% off tailoring until the end of the month.');
  await draft.getByRole('button', { name: 'حفظ', exact: true }).click();
  await expect(page).toHaveURL(/\?saved=offer#offer-[0-9a-f-]{36}$/);
  const eid = page.getByRole('region', { name: 'عرض العيد' });
  await expect(eid.getByText('لم يُرسل بعد.')).toBeVisible();
  await expect(eid.getByText('رابط إيقاف العروض').first()).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Sent, after a confirmation, to the one customer who agreed: now, or when offers may go.
  await eid.getByRole('link', { name: 'أرسل إلى عميل واحد' }).click();
  await expect(eid.getByText('إرسال «عرض العيد» الآن إلى عميل واحد ممن وافقوا على استقبال العروض؟')).toBeVisible();
  await eid.getByRole('button', { name: 'أرسل الآن' }).click();
  await expect(page).toHaveURL(/\?sent=1(&from=\d{2}:\d{2})?#offer-[0-9a-f-]{36}$/);
  await expect(eid.getByText(/^في طريقه إلى عميل واحد\.$|^يُرسل إلى عميل واحد الساعة .+: تُرسل العروض في النهار فقط\.$/)).toBeVisible();
  await expect(eid.getByText(/^أُرسل آخر مرة في .+ إلى عميل واحد\.$/)).toBeVisible();
  expect(await messagesTo(other.e164)).toEqual([]);
  const [offer] = await messagesTo(fan.e164);
  expect(offer).toMatchObject({ kind: 'marketing' });
  const token = optOutToken(offer!.id);
  // In the day it goes at once, in the customer's language, with the link that stops offers.
  if (new URL(page.url()).searchParams.get('from') === null) {
    const text = await lastText(fan.e164, 'Offers Shop');
    expect(text).toMatch(/^Offers Shop: 10% off tailoring until the end of the month\.\nTo stop offers: http\S+\/o\/[A-Za-z0-9_-]{43}$/);
    expect(text.endsWith(`/o/${token}`)).toBe(true);
  }

  // The customer's link: opening it changes nothing; the button stops offers.
  const customer = await browser.newPage();
  csp.watch(customer.context());
  const opened = await customer.goto(`/o/${token}`);
  expect(opened?.headers()).toMatchObject({ 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex, nofollow' });
  await expect(customer.getByRole('heading', { level: 1 })).toHaveText(`هل تريد إيقاف عروض ${iso('محل العروض')}؟`);
  await expectNoSidewaysScroll(customer);
  await customer.getByRole('button', { name: 'إيقاف العروض' }).click();
  await expect(customer.getByRole('heading', { level: 1 })).toHaveText('تم إيقاف العروض');
  await expect(customer.getByText(`لن يرسل لك ${iso('محل العروض')} العروض بعد الآن. تبقى رسائل طلباتك كما هي. إن أردت العروض مرة أخرى فأخبر المحل.`)).toBeVisible();
  await customer.reload();
  await expect(customer.getByRole('heading', { level: 1 })).toHaveText('تم إيقاف العروض');
  // How the shop keeps the customer's details is a tap away.
  await customer.getByRole('link', { name: 'إشعار الخصوصية' }).click();
  await expect(customer).toHaveURL(/\/privacy$/);
  await expect(customer.getByRole('heading', { level: 1 })).toHaveText('إشعار الخصوصية');
  await customer.close();

  // The shop sees it: nobody to send offers to now, and the customer's page says consent was withdrawn.
  await page.goto('/settings/messages');
  await expect(offers).toContainText('(لا أحد بعد)');
  await expect(eid.getByRole('link', { name: /^أرسل إلى/ })).toHaveCount(0);
  await page.goto(`/customers/${fanId}`);
  await expect(page.getByRole('definition').filter({ hasText: /^غير ممنوحة/ })).toBeVisible();
  await expectNoSidewaysScroll(page);
});
