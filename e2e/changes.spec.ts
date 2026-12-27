import { addWorkDays, riyadhDay, type Weekday } from '../src/domain/calendar';
import { expect, test } from './support/test';
import { asOwner, DEMO_TENANT_ID, testMobile } from './support/db';
import { createCustomer, expectNoSidewaysScroll, measureSheet, saveFirstMeasures, signInAsColleague, signInAsDemoOwner, signUpNewShop, typeMeasures, uniqueName } from './support/flows';

/**
 * What changes after an order is taken: its person is measured again and the shop says whether the
 * order uses it (decision 354), its fitting's day passes, and the driver takes it to the customer
 * (decision 359).
 */

/** A number or a name as the app puts it in a sentence: isolated from the words around it. */
const iso = (text: string) => `\u2068${text}\u2069`;

/** The demo shop works Saturday to Thursday. */
const DEMO_WEEK: Weekday[] = [6, 0, 1, 2, 3, 4];

const orderNumberIn = (url: string): string => {
  const number = /\/orders\/(\d+)/.exec(url)?.[1];
  if (!number) throw new Error(`Not an order page: ${url}`);
  return number;
};

test.describe('in the demo shop', () => {
  test.beforeEach(async ({ context, baseURL }) => signInAsDemoOwner(context, baseURL));

  test('a customer measured again: the order asks, takes the new measurements or keeps the earlier ones, and the workshop sees which', async ({ page }, info) => {
    test.slow();
    const mobile = testMobile(info.workerIndex);
    const name = uniqueName('مشعل', mobile);
    const customer = `/customers/${await createCustomer(page, mobile, name)}`;
    await saveFirstMeasures(page);

    // A bisht, with a fitting, nothing paid.
    await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
    await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^بشت/ }).click();
    const form = page.getByRole('region', { name: 'السعر والموعد' });
    await form.getByRole('group', { name: 'العربون الآن' }).getByRole('radio', { name: 'بدون' }).check();
    await form.getByRole('checkbox', { name: 'حجز بروفة' }).check();
    await form.getByLabel('يوم البروفة').fill(addWorkDays(riyadhDay(new Date()), 2, DEMO_WEEK));
    await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
    await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
    const number = orderNumberIn(page.url());
    const order = iso(`A-${number}`);

    // His page adds up what he has to pay.
    await page.goto(customer);
    await expect(page.getByRole('region', { name: 'الطلبات' })).toContainText('المتبقي 1,400 ر.س على طلبات لم تُسلَّم بعد.');

    // Measured again, the chest wider: his page asks about the open order there and then.
    await typeMeasures(page, { الصدر: '112' });
    await page.getByRole('button', { name: 'حفظ كنسخة جديدة' }).click();
    await expect(page.getByText('حُفظت نسخة جديدة، تغيّر مقاس واحد.')).toBeVisible();
    const notice = page.getByRole('region', { name: `أُخذت مقاسات ${iso(name)} من جديد` });
    await expect(notice).toContainText(`الطلب ${order}`);
    await expect(notice).toContainText('الصدر 112 بدل 110');
    await expectNoSidewaysScroll(page);
    await notice.getByRole('button', { name: 'اعتمد المقاسات الجديدة' }).click();
    await expect(page.getByText(`صار ${order} على المقاسات الجديدة.`)).toBeVisible();
    await expect(notice).toHaveCount(0);

    // The order's measurements are the new ones, with what changed, and its timeline says so.
    await page.goto(`/orders/${number}?tab=measurements`);
    await expect(page.getByText(/^غُيّرت في هذا الطلب بتاريخ .+: الصدر 112 بدل 110\.$/)).toBeVisible();
    await expectNoSidewaysScroll(page);

    // In cutting: measured once more, the waist now. The cutter's screen says to ask before going on.
    await page.goto(`/orders/${number}?tab=production`);
    await page.getByRole('button', { name: 'إرسال إلى القص' }).click();
    await expect(page.getByText(`انتقل ${order} إلى القص.`)).toBeVisible();
    await page.goto(customer);
    await typeMeasures(page, { الوسط: '103' });
    await page.getByRole('button', { name: 'حفظ كنسخة جديدة' }).click();
    await expect(notice).toContainText('القطعة لدى الورشة: القص. اسألها قبل أي تغيير، فقد يكون القماش قُصّ.');
    await page.goto('/station');
    await page.getByRole('navigation', { name: 'العامل' }).getByRole('link', { name: /عمران/ }).click();
    const piece = page.getByRole('article', { name: `A-${number}`, exact: true });
    await expect(piece).toContainText(/أُخذت المقاسات من جديد في .+ وفيها اختلاف\. اسأل الاستقبال أيها تعتمد قبل أن تكمل\./);
    await expect(piece).toContainText(/غُيّرت المقاسات في .+\. الورقة المطبوعة قبل ذلك تحمل القديمة\./);
    await expect(piece).toContainText('بدل 110');
    await expectNoSidewaysScroll(page);

    // The cloth is cut: the order keeps the earlier ones, answered on its own page, and nobody is asked again.
    await page.goto(`/orders/${number}`);
    await expect(notice).toContainText('الوسط 103 بدل 100');
    await notice.getByRole('button', { name: 'أبقِ المقاسات السابقة' }).click();
    await expect(page.getByText(`يبقى ${order} على المقاسات التي أُخذ بها.`)).toBeVisible();
    await expect(notice).toHaveCount(0);
    await page.goto(customer);
    await expect(measureSheet(page).getByLabel('الوسط', { exact: true })).toHaveValue('103');
    await expect(notice).toHaveCount(0);

    // His fitting's day passed and nobody said how it went: it stays in sight, above the coming week.
    await asOwner((c) =>
      c.query(`UPDATE fittings SET at = now() - interval '2 days' WHERE order_id = (SELECT id FROM orders WHERE tenant_id = $1 AND number = $2)`, [DEMO_TENANT_ID, number]),
    );
    await page.goto('/fittings');
    const passed = page.getByRole('region', { name: 'مضى موعدها ولم تُحدَّد نتيجتها' }).getByRole('article').filter({ hasText: name });
    await expect(passed).toContainText(`A-${number}`);
    await expectNoSidewaysScroll(page);
    await passed.getByRole('button', { name: 'تمت البروفة' }).click();
    await expect(passed).toHaveCount(0);
  });
});

test('the driver’s list: the deliveries first, with where to go; the map and the customer’s number are one tap away', async ({ page, browser, baseURL, csp }, info) => {
  test.slow();
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل التوصيل', nameEn: 'Delivery Shop', owner: 'المالك' });
  const shopId = await asOwner(async (c) => (await c.query<{ id: string }>('SELECT s.tenant_id AS id FROM staff s JOIN users u ON u.id = s.user_id WHERE u.mobile = $1', [owner.e164])).rows[0]!.id);
  await asOwner((c) =>
    c.query(
      `INSERT INTO garment_types (id, tenant_id, code, kind, name_ar, name_en, base_price, work_days, updated_at)
       VALUES (gen_random_uuid(), $1, 'e2e_hem', 'alteration', 'تقصير', 'Hemming', 4000, 1, now())`,
      [shopId],
    ),
  );

  /** An alteration for a new customer; to be delivered when an address is given. Returns the order's number and the customer. */
  async function take(first: string, address: string | null) {
    const mobile = testMobile(info.workerIndex);
    const name = uniqueName(first, mobile);
    await createCustomer(page, mobile, name);
    await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
    await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^تقصير/ }).click();
    const form = page.getByRole('region', { name: 'السعر والموعد' });
    await form.getByRole('group', { name: 'العربون الآن' }).getByRole('radio', { name: 'بدون' }).check();
    await form.getByLabel('المطلوب تعديله').fill('تقصير الثوب 2 سم.');
    if (address) {
      await form.getByRole('checkbox', { name: 'توصيل للعميل' }).check();
      await form.getByLabel('العنوان أو الوصف أو رابط الموقع للسائق').fill(address);
    }
    await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
    await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
    return { number: orderNumberIn(page.url()), mobile, name };
  }
  const map = 'https://maps.app.goo.gl/Khayt2026';
  const pickup = await take('هاني', null);
  const delivery = await take('سعود', `حي الملقا، بجانب المسجد. ${map}`);
  await asOwner(async (c) => {
    await c.query(`UPDATE order_items SET stage = 'ready' WHERE tenant_id = $1`, [shopId]);
    await c.query(`UPDATE orders SET stage = 'ready' WHERE tenant_id = $1`, [shopId]);
  });

  // The driver, in English on their own phone: what to deliver first, and where to.
  const context = await browser.newContext({ locale: 'en-US', viewport: page.viewportSize() });
  csp.watch(context);
  await signInAsColleague(context, baseURL, info, shopId, { name: 'فهد', role: 'driver' });
  const driver = await context.newPage();
  await driver.goto('/');
  await expect(driver).toHaveURL(/\/orders\?f=ready$/);
  await driver.getByRole('button', { name: 'English' }).click();
  await expect(driver.getByRole('heading', { level: 1, name: 'Orders' })).toBeVisible();
  const shown = driver.getByRole('link', { name: /A-\d+/ }).filter({ visible: true });
  await expect(shown).toHaveCount(2);
  await expect(shown.first()).toContainText(`A-${delivery.number}`);
  await expect(driver.getByText('حي الملقا، بجانب المسجد.', { exact: false }).filter({ visible: true })).toHaveCount(1);
  await expect(driver.getByText('Delivery', { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expectNoSidewaysScroll(driver);

  await shown.first().click();
  await expect(driver.getByRole('heading', { level: 1, name: delivery.name })).toBeVisible();
  await expect(driver.getByRole('link', { name: map })).toHaveAttribute('href', map);
  await expect(driver.getByRole('link', { name: 'Call' })).toHaveAttribute('href', `tel:${delivery.mobile.e164}`);
  await expect(driver.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', `https://wa.me/${delivery.mobile.e164.slice(1)}`);
  await expectNoSidewaysScroll(driver);
  // An order collected at the shop: nobody for the driver to call.
  await driver.goto(`/orders/${pickup.number}`);
  await expect(driver.getByRole('heading', { level: 1, name: pickup.name })).toBeVisible();
  await expect(driver.getByRole('link', { name: 'Call' })).toHaveCount(0);
  await context.close();

  // At the counter, a search looks in every tab: both orders are ready, neither is late.
  await page.goto('/orders?f=late');
  const search = page.getByRole('searchbox', { name: 'البحث في الطلبات' });
  await search.fill(`التجربة ${delivery.mobile.local.slice(-6)}`);
  await search.press('Enter');
  await expect(page.getByRole('link', { name: `A-${delivery.number}` }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'الطلبات المعروضة' }).getByRole('link', { name: /^الكل/ })).toHaveAttribute('aria-current', 'page');
});
