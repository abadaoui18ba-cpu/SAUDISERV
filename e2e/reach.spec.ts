import type { Page } from '@playwright/test';
import { asOwner, lastText, messagesTo, testMobile } from './support/db';
import { arabicDigits, createCustomer, expectNoSidewaysScroll, saveFirstMeasures, signInAsColleague, signInAsDemoOwner, signUpNewShop, uniqueName } from './support/flows';
import { expect, test } from './support/test';

/**
 * Customers and marketing (decisions 471 to 482). A new shop's owner switches it on, plans for Eid, starts an offer
 * and the loyalty card, and writes to the one customer who agreed; the front desk sees what it sends and writes down,
 * and nothing else. In the demo shop, an order of five takes its offer, down to the customer's receipt, and every tab
 * opens in both languages.
 */

const day = (daysFromNow: number) => new Date(Date.now() + 3 * 3_600_000 + daysFromNow * 86_400_000).toISOString().slice(0, 10);
const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

test('an owner plans for Eid, starts an offer and a card, and writes to a customer who agreed', async ({ page, browser, baseURL }, info) => {
  test.setTimeout(180_000);
  await signUpNewShop(page, testMobile(info.workerIndex), { nameAr: 'محل التسويق', nameEn: 'Marketing Shop', owner: 'المالك' });
  const main = page.getByRole('main');

  // Off, its pages aren't there.
  expect((await page.goto('/marketing'))?.status()).toBe(404);
  await page.goto('/settings/sections');
  const section = page.getByRole('listitem').filter({ hasText: 'العملاء والتسويق' });
  await section.getByRole('button', { name: 'شغّله: العملاء والتسويق' }).click();
  await section.getByRole('link', { name: 'افتحه' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('العملاء والتسويق');

  // The coming Eid, when it is near enough to plan for: its last day, and what the owner expects.
  await expect(page.getByRole('region', { name: 'تقويم المواسم' })).toContainText('اليوم الوطني');
  if (await page.getByLabel('آخر يوم لاستلام طلبات العيد').count()) {
    await expect(main).toContainText('اكتب كم ثوباً يخيط كل خياط في اليوم');
    await page.getByLabel('كم ثوباً تتوقع').fill('كثير');
    await page.getByRole('button', { name: 'احفظ', exact: true }).click();
    await expect(page.getByLabel('كم ثوباً تتوقع')).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel('كم ثوباً تتوقع').fill(arabicDigits('40'));
    const choice = await page.getByLabel('آخر يوم لاستلام طلبات العيد').locator('option').nth(1).getAttribute('value');
    await page.getByLabel('آخر يوم لاستلام طلبات العيد').selectOption(choice!);
    await page.getByRole('button', { name: 'احفظ', exact: true }).click();
    await expect(said(page, 'حُفظ.')).toBeVisible();
    await expect(page.getByLabel('آخر يوم لاستلام طلبات العيد')).toHaveValue(choice!);
    await expect(page.getByRole('region', { name: 'تقويم المواسم' })).toContainText('آخر يوم لطلبات العيد');
  } else {
    await expect(main).toContainText('لا عيد قريب');
  }
  await expectNoSidewaysScroll(page);

  // An offer: its name is asked for, and what was typed stays. It runs, is switched off and on.
  await page.getByRole('link', { name: 'العروض والولاء' }).click();
  await page.waitForURL(/tab=offers/);
  await page.getByRole('link', { name: 'ابدأ بـ: كل عدد من الثياب، وواحد عليه خصم' }).click();
  await page.waitForURL(/\/marketing\/offers\/new\?kind=every$/);
  await page.getByLabel('الخصم، بالمئة').fill(arabicDigits('100'));
  await page.getByRole('button', { name: 'أضف العرض' }).click();
  await expect(page.getByLabel('اسمه بالعربية')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('الخصم، بالمئة')).toHaveValue(arabicDigits('100'));
  await page.getByLabel('اسمه بالعربية').fill('الخامس علينا');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أضف العرض' }).click();
  await expect(said(page, 'أُضيف العرض')).toBeVisible();
  const offer = page.getByRole('region', { name: 'عروض المحل' }).getByRole('listitem').filter({ hasText: 'الخامس علينا' });
  await expect(offer).toContainText('واحد مجاناً من كل 5 ثياب في الطلب.');
  await offer.getByRole('button', { name: /^أوقف: / }).click();
  await expect(said(page, 'توقف العرض')).toBeVisible();
  await expect(offer).toContainText('متوقف');
  await offer.getByRole('button', { name: /^شغّل: / }).click();
  await expect(said(page, 'العرض يعمل من الآن')).toBeVisible();

  // The loyalty card: one for the shop.
  await page.getByRole('link', { name: 'ابدأ البطاقة' }).click();
  await page.waitForURL(/kind=card$/);
  await page.getByLabel('اسمه بالعربية').fill('بطاقة المحل');
  await page.getByLabel('كل كم ثوب؟').selectOption('7');
  await page.getByRole('button', { name: 'أضف العرض' }).click();
  await expect(page.getByRole('region', { name: 'بطاقة الولاء' })).toContainText('كل 7 ثياب: ثوب مجاناً.');
  await page.goto('/marketing/offers/new');
  await expect(page.getByRole('radio', { name: /^بطاقة الولاء/ })).toHaveCount(0);

  // Two customers, one of whom agreed to offers: the message goes to that one alone, by name.
  const fan = testMobile(info.workerIndex), other = testMobile(info.workerIndex), name = uniqueName('سامي', fan);
  await page.goto(`/customers/new?mobile=${fan.local}`);
  await page.getByLabel('الاسم', { exact: true }).fill(name);
  await page.getByRole('checkbox', { name: 'يوافق على رسائل العروض' }).check();
  await page.getByRole('button', { name: 'حفظ العميل' }).click();
  await expect(page).toHaveURL(/\?created=person$/);
  await createCustomer(page, other, uniqueName('نايف', other));
  await page.goto('/marketing?tab=groups');
  await page.getByRole('link', { name: 'كل العملاء', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('كل العملاء');
  await expect(main).toContainText('عميلان، وتصل الرسالة واحداً منهم');
  await expect(main).toContainText('لم يوافق');
  await page.getByRole('link', { name: 'راسلهم' }).click();
  await page.waitForURL(/\/marketing\/campaigns\/new\?group=all$/);
  await expect(main).toContainText('تصل إلى عميل واحد');
  await expect(main).toContainText('الخامس علينا');
  const words = page.getByLabel('الرسالة بالعربية');
  await words.fill('حياك الله {الاسم}، وصلت الأقمشة.');
  await page.getByRole('button', { name: 'أرسل إلى عميل واحد' }).click();
  await expect(words).toHaveAttribute('aria-invalid', 'true');
  await words.fill('حياك الله {name}، وصلت الأقمشة الجديدة.');
  await expect(main).toContainText('محل التسويق: حياك الله سامي، وصلت الأقمشة الجديدة.');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أرسل إلى عميل واحد' }).click();
  await page.waitForURL(/\/marketing\/campaigns\/[0-9a-f-]{36}\?done=written$/);
  await expect(said(page, 'كُتبت الحملة')).toBeVisible();
  const campaign = new URL(page.url()).pathname;
  const sent = await messagesTo(fan.e164);
  expect(sent.map((m) => m.kind)).toEqual(['marketing']);
  expect(await messagesTo(other.e164)).toEqual([]);
  await expectNoSidewaysScroll(page);
  // Nobody gets two within two weeks.
  await page.goto('/marketing/campaigns/new?group=all');
  await expect(main).toContainText('لا تصل إلى أحد الآن');
  await expect(page.getByLabel('الرسالة بالعربية')).toHaveCount(0);

  // The front desk: the campaigns to send and the occasions, not the plan, the offers or what a campaign brought.
  const shopId = await asOwner(async (c) => (await c.query<{ id: string }>(`SELECT c.tenant_id AS id FROM customers c WHERE c.mobile = $1`, [fan.e164])).rows[0]!.id);
  const desk = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  await signInAsColleague(desk, baseURL, info, shopId, { name: 'ليلى', role: 'reception' });
  const hers = await desk.newPage();
  await hers.goto('/marketing');
  await expect(hers.getByRole('navigation', { name: 'أقسام التسويق' }).getByRole('link')).toHaveText(['الحملات', 'العائلات والمناسبات']);
  for (const path of ['/marketing?tab=season', '/marketing?tab=offers', '/marketing/groups/all', '/marketing/campaigns/new?group=all', '/marketing/offers/new']) expect((await hers.goto(path))?.status(), path).toBe(404);
  await hers.goto(campaign);
  await expect(hers.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(hers.getByRole('main')).not.toContainText('مبيعاتها');
  await desk.close();
});

test('an order of five takes its offer, down to the customer’s receipt, and an occasion is kept', async ({ page, context, baseURL, browser }, info) => {
  test.setTimeout(120_000);
  await signInAsDemoOwner(context, baseURL);
  const mobile = testMobile(info.workerIndex), name = uniqueName('حمود', mobile), main = page.getByRole('main');
  const id = await createCustomer(page, mobile, name);
  await saveFirstMeasures(page);
  await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
  await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^زي مدرسي/ }).click();
  const form = page.getByRole('region', { name: 'السعر والموعد' });
  // One piece: no offer. Five at 140 riyals: the fifth is free, and saying no to it puts it back.
  await expect(form.getByText('الخامس علينا')).toHaveCount(0);
  await form.getByLabel('الكمية').fill('5');
  await expect(form.getByText('الخامس علينا').first()).toBeVisible();
  await expect(form).toContainText('560 ر.س');
  await expectNoSidewaysScroll(page);
  // Sent back for its deposit, the form still says who picked: Khayt, which picks again for what changes, or the counter.
  const picked = form.locator('input[name="offerPicked"]'), deposit = form.getByLabel('العربون، ر.س'), create = form.getByRole('button', { name: 'إنشاء الطلب' });
  /** Sent and answered: until then the form is what was sent, whatever is pressed in it. */
  const refused = async () => {
    await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/orders/new')), create.click()]);
    await expect(create).toBeEnabled();
    await expect(form).toContainText('لا يزيد على الإجمالي.');
  };
  await deposit.fill('9999');
  await refused();
  await expect(picked).toHaveValue('');
  await form.getByRole('radio', { name: 'بدون عرض' }).check();
  await expect(form).toContainText('700 ر.س');
  await refused();
  await expect(picked).toHaveValue('none');
  await expect(form).toContainText('700 ر.س');
  await form.getByRole('radio', { name: /الخامس علينا/ }).check();
  await expect(form).toContainText('560 ر.س');
  await deposit.fill('280');
  await create.click();
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
  const number = /\/orders\/(\d+)/.exec(page.url())![1]!;
  await page.getByRole('link', { name: 'الدفعات', exact: true }).click();
  await expect(main).toContainText('الخامس علينا');
  await expect(main).toContainText('560 ر.س');
  await expectNoSidewaysScroll(page);
  const text = await lastText(mobile.e164, `A-${number}`);

  // The offers count it, and the customer's page has their card.
  await page.goto('/marketing?tab=offers');
  await expect(page.getByRole('region', { name: 'عروض المحل' }).getByRole('listitem').filter({ hasText: 'الخامس علينا' })).toContainText('بخصم');
  expect(await asOwner(async (c) => (await c.query(`SELECT u.pieces, u.amount FROM reach_uses u JOIN orders o ON o.id = u.order_id JOIN customers k ON k.id = o.customer_id WHERE k.mobile = $1`, [mobile.e164])).rows)).toEqual([{ pieces: 1, amount: 14_000 }]);
  await page.goto(`/customers/${id}`);
  await page.getByRole('link', { name: 'أضف مناسبة' }).click();
  await page.waitForURL(/\/marketing\/occasions\/new\?customer=/);
  await page.getByRole('radio', { name: 'عرس' }).check();
  await page.getByLabel('يومها').fill(day(40));
  await page.getByRole('button', { name: 'احفظ المناسبة' }).click();
  await expect(page.getByLabel('كم ثوباً؟')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('يومها')).toHaveValue(day(40));
  await page.getByLabel('كم ثوباً؟').fill(arabicDigits('6'));
  await page.getByRole('checkbox', { name: 'طلب العميل أن نذكّره' }).check();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'احفظ المناسبة' }).click();
  await expect(said(page, 'حُفظت المناسبة')).toBeVisible();
  const occasion = page.getByRole('region', { name: 'المناسبات القادمة' }).getByRole('listitem').filter({ hasText: name });
  await expect(occasion).toContainText('6 ثياب');
  await expect(occasion.getByRole('link', { name: /^ذكّر في واتساب/ })).toHaveAttribute('href', new RegExp(`^https://wa\\.me/${mobile.e164.slice(1)}\\?text=`));
  await occasion.getByRole('button', { name: /^ذكّرته/ }).click();
  await expect(said(page, 'سُجّل أنك ذكّرت العميل')).toBeVisible();
  await expect(occasion.getByRole('link', { name: /^ذكّر في واتساب/ })).toHaveCount(0);
  await occasion.getByRole('button', { name: /^ارفعها من القائمة/ }).click();
  await expect(said(page, 'رُفعت المناسبة')).toBeVisible();
  await expect(page.getByRole('region', { name: 'المناسبات القادمة' }).getByRole('listitem').filter({ hasText: name })).toHaveCount(0);

  // The receipt the customer opens says what was given, and what it took off.
  const receipt = await browser.newPage();
  await receipt.goto(/http\S+\/r\/[A-Za-z0-9_-]{43}/.exec(text)![0]);
  await expect(receipt.getByRole('main')).toContainText('الخامس علينا');
  await expectNoSidewaysScroll(receipt);
  await receipt.close();
});

test('in the demo shop every tab opens, in both languages', async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await signInAsDemoOwner(context, baseURL);
  const pages = ['/marketing', '/marketing?tab=groups', '/marketing?tab=campaigns', '/marketing?tab=offers', '/marketing?tab=family', '/marketing/groups/kids', '/marketing/campaigns/new?group=away', '/marketing/offers/new?kind=until'];
  for (const locale of ['ar', 'en']) {
    await context.addCookies([{ name: 'khayt_locale', value: locale, url: baseURL! }]);
    for (const path of pages) {
      expect((await page.goto(path))?.status(), path).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoSidewaysScroll(page);
    }
  }
  await page.goto('/marketing?tab=groups');
  await expect(page.getByRole('main')).toContainText('Away for over half a year');
  await page.goto('/marketing?tab=campaigns');
  await expect(page.getByRole('main')).toContainText('9 of 9');
});
