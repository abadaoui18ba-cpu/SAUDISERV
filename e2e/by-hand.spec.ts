import type { BrowserContext, Page } from '@playwright/test';
import { asOwner, messagesTo, testMobile, textsTo } from './support/db';
import { createCustomer, drawSignature, expectNoSidewaysScroll, signUpNewShop, uniqueName } from './support/flows';
import { expect, test } from './support/test';

/**
 * A shop that sends its customers' messages itself (decision 342), as every real shop does until a
 * provider is connected: Khayt writes the message, one press opens the customer's chat in WhatsApp
 * with it, and it counts as sent. These run against a second copy of the app with
 * SMS_DRIVER=hand (playwright.config.ts). WhatsApp's page is stood in for: nothing leaves the test.
 */
const port = process.env.E2E_HAND_PORT;
const site = `http://localhost:${port ?? 3101}`;
test.skip(!port, 'Set E2E_HAND_PORT to a copy of the app running with SMS_DRIVER=hand.');
test.use({ baseURL: site });

/** Stands in for WhatsApp, and keeps the addresses opened there. */
async function standInForWhatsApp(context: BrowserContext): Promise<string[]> {
  const opened: string[] = [];
  await context.route('https://wa.me/**', (route) => {
    opened.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>WhatsApp</title>' });
  });
  return opened;
}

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

/** An alteration order for a customer, from their page. Returns its number. */
async function takeOrder(page: Page): Promise<string> {
  await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
  await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^تقصير/ }).click();
  const take = page.getByRole('region', { name: 'السعر والموعد' });
  await take.getByLabel('المطلوب تعديله').fill('تقصير الكم 1 سم.');
  await take.getByRole('button', { name: 'إنشاء الطلب' }).click();
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
  return /\/orders\/(\d+)/.exec(page.url())![1]!;
}

/** A message's state as the shop's outbox keeps it. */
const states = async (e164: string) => (await messagesTo(e164)).map((m) => `${m.kind}:${m.status}`);

test('the counter sends the confirmation from its own WhatsApp, with one press; a slip is put back', async ({ page, context, browser, csp }, info) => {
  test.slow();
  const opened = await standInForWhatsApp(context);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site });
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الواتساب', nameEn: 'WhatsApp Shop', owner: 'المالك' });
  await addAlteration(page);

  const mobile = testMobile(info.workerIndex);
  const name = uniqueName('ماجد', mobile);
  const customerId = await createCustomer(page, mobile, name);
  const number = await takeOrder(page);

  // Right on the order: what to tell the customer, written, with the order's link.
  const card = page.getByRole('region', { name: 'أرسل إلى العميل تأكيد الطلب' });
  const send = card.getByRole('link', { name: 'أرسلها عبر واتساب' });
  await expect(send).toBeVisible();
  await expect(card.getByText('يفتح واتساب والرسالة مكتوبة: اضغط إرسال فيه.')).toBeVisible();
  const url = new URL((await send.getAttribute('href'))!);
  expect(`${url.origin}${url.pathname}`).toBe(`https://wa.me/${mobile.e164.slice(1)}`);
  const text = url.searchParams.get('text')!;
  expect(text).toMatch(new RegExp(`^محل الواتساب: .*A-${number}.*${site}/r/[A-Za-z0-9_-]{43}`, 's'));
  await expect(card).toContainText(`A-${number}`);
  await expectNoSidewaysScroll(page);
  expect(await states(mobile.e164)).toEqual(['confirmed:queued']);

  // One press: WhatsApp opens with it, and it is marked as sent. No provider had it.
  const popup = page.waitForEvent('popup');
  await send.click();
  await (await popup).close();
  expect(opened).toHaveLength(1);
  expect(new URL(opened[0]!).searchParams.get('text')).toBe(text);
  await expect(card.getByText('سُجّلت أنها أُرسلت.')).toBeVisible();
  await expect.poll(() => states(mobile.e164)).toEqual(['confirmed:sent']);
  expect(await textsTo(mobile.e164)).toBe(0);

  // It wasn't sent after all: back among those to send; copied, it can go another way.
  await card.getByRole('button', { name: 'لم تُرسل' }).click();
  await expect(send).toBeVisible();
  await expect.poll(() => states(mobile.e164)).toEqual(['confirmed:queued']);
  await card.getByRole('button', { name: 'انسخ الرسالة' }).click();
  await expect(card.getByText('نُسخت. الصقها للعميل ثم اضغط:')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  await card.getByRole('button', { name: 'أرسلتها' }).click();
  await expect(card.getByText('سُجّلت أنها أُرسلت.')).toBeVisible();
  await expect.poll(() => states(mobile.e164)).toEqual(['confirmed:sent']);

  // The customer opens the link of the message: the order's page.
  const customer = await browser.newPage();
  csp.watch(customer.context());
  await customer.goto(/http\S+\/r\/[A-Za-z0-9_-]{43}/.exec(text)![0]);
  await expect(customer.getByRole('heading', { level: 1 })).toContainText('استلمنا طلبك');
  await customer.close();

  // The customer's tab says who sent it, and can open it again.
  await page.getByRole('link', { name: 'ما يراه العميل', exact: true }).click();
  const row = page.getByRole('list', { name: 'الرسائل إلى العميل' }).getByRole('listitem');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(/أرسلها المحل في/);
  await expect(row.getByRole('link', { name: 'افتحها من جديد' })).toHaveAttribute('href', url.toString());
  await expect(page.getByRole('region', { name: 'رابط العميل' }).getByText(/^أُنشئ في .+، ويُفتح حتى .+\.$/)).toBeVisible();
  await expectNoSidewaysScroll(page);

  // That number was someone else's: corrected, the link that went there closes, and a message for the
  // right one waits to be sent (decision 368).
  const right = testMobile(info.workerIndex);
  await page.goto(`/customers/${customerId}`);
  await page.getByRole('link', { name: 'تعديل البيانات' }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await page.getByRole('textbox', { name: /^رقم الجوال/ }).fill(right.local);
  await page.getByRole('button', { name: 'حفظ العميل' }).click();
  const saved = page.getByRole('status').filter({ hasText: 'حُفظت التغييرات. الروابط التي أُرسلت إلى الرقم السابق لم تعد تُفتح. رسالة إلى الرقم الجديد بانتظار أن ترسلها.' });
  await expect(saved).toBeVisible();
  await expectNoSidewaysScroll(page);
  const stranger = await browser.newPage();
  csp.watch(stranger.context());
  await stranger.goto(/http\S+\/r\/[A-Za-z0-9_-]{43}/.exec(text)![0]);
  await expect(stranger.getByRole('heading', { level: 1 })).toHaveText('هذا الرابط لم يعد يعمل');
  await expect(stranger.getByText(`A-${number}`)).toHaveCount(0);
  await stranger.close();
  await saved.getByRole('link', { name: 'افتح الرسائل المطلوب إرسالها' }).click();
  await expect(page).toHaveURL(/\/dashboard\/messages$/);
  const corrected = page.getByRole('list', { name: 'رسائل للإرسال' }).getByRole('listitem').filter({ hasText: name }).getByRole('link', { name: 'أرسلها عبر واتساب' });
  await expect(corrected).toHaveAttribute('href', new RegExp(`^https://wa\\.me/${right.e164.slice(1)}\\?text=`));
  const again = page.waitForEvent('popup');
  await corrected.click();
  await (await again).close();
  await expect.poll(() => states(right.e164)).toEqual(['confirmed:sent']);

  // The dashboard: the next order's message waits there; not worth sending, it is put aside, and back.
  await page.goto('/customers');
  const other = testMobile(info.workerIndex);
  const otherName = uniqueName('خالد', other);
  await createCustomer(page, other, otherName);
  const second = await takeOrder(page);
  await page.goto('/dashboard');
  const list = page.getByRole('region', { name: 'رسائل للإرسال' });
  const item = list.getByRole('listitem').filter({ hasText: otherName });
  await expect(item).toContainText(`A-${second}`);
  await item.getByRole('button', { name: 'لا ترسلها' }).click();
  await expect(item.getByText('لن تُرسل.')).toBeVisible();
  await expect.poll(() => states(other.e164)).toEqual(['confirmed:cancelled']);
  await item.getByRole('button', { name: 'أعدها' }).click();
  await expect(item.getByRole('link', { name: 'أرسلها عبر واتساب' })).toBeVisible();
  await expect.poll(() => states(other.e164)).toEqual(['confirmed:queued']);
  // The one sent a moment ago keeps its place for a while, to be opened again or put back; then it leaves.
  await expect(list.getByRole('listitem').filter({ hasText: name })).toContainText('سُجّلت أنها أُرسلت.');
  await asOwner((c) => c.query(`UPDATE outbound_messages SET updated_at = now() - interval '11 minutes' WHERE to_number = ANY($1)`, [[mobile.e164, right.e164]]));
  await page.reload();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expectNoSidewaysScroll(page);

  // The whole list, and the phone's last screen, carry the same button.
  await page.goto('/dashboard/messages');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('رسائل للإرسال');
  await expect(page.getByRole('list', { name: 'رسائل للإرسال' }).getByRole('listitem')).toHaveCount(1);
  await expectNoSidewaysScroll(page);
  await page.goto(`/take/done/${second}`);
  await expect(page.getByRole('region', { name: 'أرسل إلى العميل تأكيد الطلب' }).getByRole('link', { name: 'أرسلها عبر واتساب' })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // In Setup nothing says a message goes by itself, and there are no offers; the outbox counts those to send.
  await page.goto('/settings/messages');
  await expect(page.getByText(/وترسلها أنت من واتساب المحل بضغطة واحدة/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'العروض', exact: true })).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('تلقائياً');
  await page.goto('/settings/messages/outbox');
  await page.getByRole('link', { name: 'للإرسال (1)' }).click();
  const waiting = page.getByRole('list', { name: 'صندوق الصادر' }).getByRole('listitem');
  await expect(waiting).toHaveCount(1);
  await expect(waiting).toContainText(/تنتظر الإرسال منذ/);
  await expectNoSidewaysScroll(page);
  await context.addCookies([{ name: 'khayt_locale', value: 'en', url: site }]);
  await page.reload();
  await expect(page.getByRole('list', { name: 'Outbox' }).getByRole('listitem').getByRole('link', { name: 'Send on WhatsApp' })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test('the design to approve goes the same way, and the customer’s answer ends it', async ({ page, context, browser, csp }, info) => {
  test.slow();
  const opened = await standInForWhatsApp(context);
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل التصميم', nameEn: 'Design Shop', owner: 'المالك' });
  await page.goto('/settings/catalog');
  const prices = page.locator('section').filter({ has: page.getByRole('heading', { name: 'أسعار الثياب', exact: true }) });
  const thobe = prices.getByRole('group', { name: 'ثوب', exact: true });
  await thobe.getByLabel('السعر، ر.س').fill('250');
  await thobe.getByLabel('أيام العمل').fill('6');
  await prices.getByRole('button', { name: 'حفظ' }).click();
  await expect(prices.getByText(/^حُفظت\./)).toBeVisible();
  const mobile = testMobile(info.workerIndex);
  await createCustomer(page, mobile, uniqueName('بدر', mobile));
  await page.getByRole('link', { name: /^تصميم جديد لـ/ }).click();
  await expect(page).toHaveURL(/\/studio\/new\?customer=/);
  await page.getByRole('button', { name: 'حفظ التصميم' }).click();
  await expect(page).toHaveURL(/\/studio\/[0-9a-f-]{36}\?saved=new$/);

  // Sent for approval: the link is ready, in a message under the button.
  await page.getByRole('button', { name: 'إرسال للاعتماد' }).click();
  await expect(page.getByText('رابط الاعتماد جاهز. أرسله إلى العميل من هنا.')).toBeVisible();
  await expect(page.getByText('الرابط جاهز: أرسله إلى العميل.')).toBeVisible();
  const card = page.getByRole('region', { name: 'أرسل إلى العميل التصميم ليعتمده' });
  const send = card.getByRole('link', { name: 'أرسلها عبر واتساب' });
  const text = new URL((await send.getAttribute('href'))!).searchParams.get('text')!;
  const link = /http\S+\/l\/[A-Za-z0-9_-]{43}/.exec(text)![0];
  expect(link.startsWith(site)).toBe(true);
  await expectNoSidewaysScroll(page);
  const popup = page.waitForEvent('popup');
  await send.click();
  await (await popup).close();
  expect(opened).toHaveLength(1);
  await expect(card.getByText('سُجّلت أنها أُرسلت.')).toBeVisible();
  await expect(page.getByText('الرابط عند العميل.')).toBeVisible();
  await expect.poll(() => states(mobile.e164)).toEqual(['approval:sent']);

  // The customer approves on the link; the studio has nothing more to send.
  const customer = await browser.newPage();
  csp.watch(customer.context());
  await customer.goto(link);
  await customer.getByRole('button', { name: 'اعتماد التصميم' }).click();
  await drawSignature(customer.getByRole('img', { name: 'مربع التوقيع' }));
  await customer.getByRole('button', { name: 'تأكيد الاعتماد' }).click();
  await expect(customer.getByRole('heading', { level: 1 })).toHaveText('شكراً لك. تم اعتماد تصميمك.');
  await customer.close();
  await page.reload();
  await expect(page.getByText(/^اعتمده العميل عبر الرابط،/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'أرسلها عبر واتساب' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'افتحها من جديد' })).toHaveCount(0);
});

test('a campaign waits for the shop: one press a customer, in the day’s hours, until it is stopped', async ({ page, context }, info) => {
  test.slow();
  const opened = await standInForWhatsApp(context);
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل الحملة', nameEn: 'Campaign Shop', owner: 'المالك' });
  await page.goto('/settings/sections');
  await page.getByRole('button', { name: 'شغّله: العملاء والتسويق' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'العملاء والتسويق' }).getByRole('link', { name: 'افتحه' })).toBeVisible();
  const people = [testMobile(info.workerIndex), testMobile(info.workerIndex)];
  for (const [i, mobile] of people.entries()) {
    await page.goto(`/customers/new?mobile=${mobile.local}`);
    await page.getByLabel('الاسم', { exact: true }).fill(uniqueName(i ? 'أبو فهد' : 'سامي', mobile));
    await page.getByRole('checkbox', { name: 'يوافق على رسائل العروض' }).check();
    await page.getByRole('button', { name: 'حفظ العميل' }).click();
    await expect(page).toHaveURL(/\?created=person$/);
  }

  // Written for both, by name; nothing goes by itself.
  await page.goto('/marketing/campaigns/new?group=all');
  await expect(page.getByRole('main')).toContainText('وترسلها أنت من واتساب المحل');
  await page.getByRole('button', { name: 'اكتب الرسالتين' }).click();
  await page.waitForURL(/\/marketing\/campaigns\/[0-9a-f-]{36}\?done=written$/);
  await expect(page.getByRole('status').filter({ hasText: 'كُتبت الرسائل' })).toBeVisible();
  const card = page.getByRole('region', { name: 'للإرسال من واتساب المحل' });
  await expect(card).toContainText('أُرسل اليوم 0 من 50');
  for (const mobile of people) expect(await states(mobile.e164)).toEqual(['marketing:queued']);
  await expectNoSidewaysScroll(page);

  // Offers go between nine and eight, in Riyadh: the test runs at any hour.
  const hour = (new Date().getUTCHours() + 3) % 24;
  let left = 2;
  if (hour >= 9 && hour < 20) {
    const send = card.getByRole('listitem').first().getByRole('link', { name: 'أرسلها عبر واتساب' });
    const text = new URL((await send.getAttribute('href'))!).searchParams.get('text')!;
    expect(text).toMatch(new RegExp(`^محل الحملة: حياك الله (سامي|أبو فهد)،.*${site}/o/`, 's'));
    const popup = page.waitForEvent('popup');
    await send.click();
    await (await popup).close();
    expect(opened).toHaveLength(1);
    await page.reload();
    await expect(card).toContainText('أُرسل اليوم 1 من 50');
    left = 1;
  } else {
    await expect(card).toContainText('العروض تُرسل بين 9 صباحاً و8 مساءً.');
    await expect(card.getByRole('link', { name: 'أرسلها عبر واتساب' })).toHaveCount(0);
  }

  // Stopped: what wasn't sent won't be, and can't be brought back one by one.
  await page.getByRole('button', { name: 'أوقف الحملة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'توقفت الحملة' })).toBeVisible();
  const after = (await Promise.all(people.map((m) => states(m.e164)))).flat();
  expect(after.filter((s) => s === 'marketing:cancelled')).toHaveLength(left);
  await expect(page.getByRole('button', { name: 'أعدها' })).toHaveCount(0);
});

test('a visitor reads that the shop sends the messages, and nobody signs in with a texted code', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByText('رسائل مكتوبة لك', { exact: true })).toBeAttached();
  await expect(page.getByText(/وترسلها من واتساب محلك بضغطة واحدة/)).toBeAttached();
  await expect(page.getByText(/رسائل ترسل نفسها|رسالة تلقائية/)).toHaveCount(0);
  await page.goto('/sign-in/mobile');
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto('/sign-in/code');
  await expect(page).toHaveURL(/\/sign-in$/);
});
