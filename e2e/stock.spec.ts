import type { Page } from '@playwright/test';
import { asOwner, testMobile } from './support/db';
import { createCustomer, expectNoSidewaysScroll, expectPdf, saveFirstMeasures, signInAsColleague, signInOnAnotherDevice, signUpNewShop, uniqueName } from './support/flows';
import { expect, test } from './support/test';

/**
 * The stock (decisions 405 to 430) in a new shop: the owner switches the section on and types what a
 * garment takes, the cloths and the rolls; an order holds its cloth, the workshop tablet's cutter cuts
 * it from the roll shown, and a count sets the shelf right. Then the front desk takes an order made
 * from the customer's own cloth, and gives back what is left of it. Last, two orders are cut from rolls
 * that nobody said, and a count finds cloth on a roll written as finished.
 */

/** A number or a name as the app puts it in a sentence: isolated from the words around it. */
const iso = (text: string) => `\u2068${text}\u2069`;

/** A line of one of the stock's lists: a row of a table on a computer, a card on a phone. */
const line = (page: Page, text: string | RegExp) => page.getByRole('main').getByRole('row').or(page.getByRole('main').getByRole('listitem')).filter({ hasText: text });

/** One of the figures at the top of a page, by what it counts. */
const figure = (page: Page, label: string) => page.getByRole('main').locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]').first();

async function shopOf(e164: string): Promise<string> {
  const { rows } = await asOwner((c) => c.query<{ id: string }>('SELECT s.tenant_id AS id FROM staff s JOIN users u ON u.id = s.user_id WHERE u.mobile = $1', [e164]));
  if (!rows[0]) throw new Error(`No shop of ${e164}`);
  return rows[0].id;
}

/** An abaya in the shop's catalog, ordered without a design. Returns its id. */
async function addAbaya(shopId: string): Promise<string> {
  const { rows } = await asOwner((c) =>
    c.query<{ id: string }>(
      `INSERT INTO garment_types (id, tenant_id, code, kind, name_ar, name_en, base_price, work_days, updated_at)
       VALUES (gen_random_uuid(), $1, 'e2e_abaya', 'other', 'عباية', 'Abaya', 36000, 6, now()) RETURNING id`,
      [shopId],
    ),
  );
  return rows[0]!.id;
}

/** The order form of an abaya, for a new customer, measured. */
async function openAbayaForm(page: Page, workerIndex: number, first: string) {
  const mobile = testMobile(workerIndex);
  await createCustomer(page, mobile, uniqueName(first, mobile));
  await saveFirstMeasures(page);
  await page.getByRole('link', { name: /^طلب جديد لـ/ }).click();
  await page.getByRole('region', { name: 'قطع أخرى وتعديلات' }).getByRole('link', { name: /^عباية/ }).click();
  const form = page.getByRole('region', { name: 'السعر والموعد' });
  await form.getByRole('group', { name: 'العربون الآن' }).getByRole('radio', { name: 'بدون' }).check();
  return form;
}

/** The number of the order just taken, from its address. */
async function orderTaken(page: Page): Promise<string> {
  await expect(page).toHaveURL(/\/orders\/\d+\?done=created$/);
  return /\/orders\/(\d+)/.exec(page.url())![1]!;
}

async function sendToCutting(page: Page, number: string): Promise<void> {
  await page.goto(`/orders/${number}?tab=production`);
  await page.getByRole('button', { name: 'إرسال إلى القص' }).click();
  await expect(page.getByText(`انتقل ${iso(`A-${number}`)} إلى القص.`)).toBeVisible();
}

test('a new shop sets its stock up; an order holds its cloth, the workshop tablet cuts it from the roll shown, and a count sets the shelf right', async ({ page, browser, baseURL, csp }, info) => {
  test.setTimeout(180_000);
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل المخزون', nameEn: 'Stock Shop', owner: 'المالك' });

  // Off, its pages aren't there. Switched on, it says what to do first.
  expect((await page.goto('/stock'))?.status()).toBe(404);
  await page.goto('/settings/sections');
  const section = page.getByRole('listitem').filter({ hasText: 'المخزون' });
  await section.getByRole('button', { name: 'شغّله: المخزون' }).click();
  await section.getByRole('link', { name: 'افتحه' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المخزون');
  await expect(line(page, 'اكتب كم متراً يأخذ الثوب')).toBeVisible();
  await expectNoSidewaysScroll(page);
  // The Team page says who keeps it: the owner and the cutter.
  await page.goto('/settings/team');
  const roles = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'المخزون' }) });
  await expect(roles.getByRole('row').filter({ hasText: 'قصّاص' }).getByRole('cell').last()).toContainText('نعم');
  await expect(roles.getByRole('row').filter({ hasText: 'الاستقبال' }).getByRole('cell').last()).toContainText('لا');
  await page.goto('/stock');

  // Nothing in the catalog takes cloth yet: the thobe's price comes first.
  await page.getByRole('link', { name: 'اكتبه' }).click();
  await expect(page.getByText('لا توجد في الكتالوج قطعة تُفصَّل بعد.')).toBeVisible();
  await page.getByRole('link', { name: 'اكتب سعر الثوب' }).click();
  await expect(page).toHaveURL(/\/settings\/catalog$/);
  const thobe = page.getByRole('group', { name: 'ثوب', exact: true });
  await thobe.getByLabel('السعر، ر.س').fill('250');
  await thobe.getByLabel('أيام العمل').fill('6');
  await page.locator('section').filter({ has: page.getByRole('heading', { name: 'أسعار الثياب' }) }).getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByText('حُفظت. التصاميم غير المعتمدة تعرض الأسعار الجديدة')).toBeVisible();
  const shopId = await shopOf(owner.e164);
  await addAbaya(shopId);

  // What a thobe and an abaya take, as an Arabic keyboard types it.
  await page.goto('/stock/needs');
  const takes = (garment: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: garment, exact: true }) }).getByLabel('المتر للقطعة الواحدة');
  await takes('ثوب').fill('كثير');
  await page.getByRole('button', { name: 'احفظ' }).click();
  await expect(takes('ثوب')).toHaveAccessibleDescription(/اكتب الأمتار، مثل 3\.2\./);
  await takes('ثوب').fill('٣٫٥');
  await takes('عباية').fill('٣');
  await page.getByRole('button', { name: 'احفظ' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ ما تأخذه كل قطعة.' })).toBeVisible();
  await expect(takes('ثوب')).toHaveValue('3.5');
  await expectNoSidewaysScroll(page);

  // A cloth, then its two rolls: the second one starts as a copy of the first.
  await page.goto('/stock');
  await page.getByRole('main').getByRole('listitem').getByRole('link', { name: 'قماش جديد' }).click();
  await page.getByRole('button', { name: 'أضف القماش' }).click();
  await expect(page.getByLabel('الاسم بالعربية')).toHaveAccessibleDescription(/اكتب الاسم\./);
  await page.getByLabel('الاسم بالعربية').fill('كريب أسود');
  await page.getByLabel('المنشأ').fill('كوري');
  await page.getByLabel('الحد الأدنى (م)').fill('10');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أضف القماش' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُضيف القماش.' })).toBeVisible();
  const cloth = new URL(page.url()).pathname;
  await page.getByRole('link', { name: 'أدخل طاقات' }).click();
  await page.getByLabel('الطول').fill('20');
  await page.getByLabel('تشغيلة الصبغ').fill('KR-1');
  await page.getByLabel('سعر الطاقة (ر.س)').fill('300');
  await page.getByRole('button', { name: 'طاقة أخرى' }).click();
  await expect(page.getByLabel('تشغيلة الصبغ').nth(1)).toHaveValue('KR-1');
  await page.getByLabel('الطول').nth(1).fill('5.5');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أدخل الطاقتين' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'دخلت طاقتان' })).toContainText('1');
  await expectPdf(page, page.getByRole('link', { name: 'اطبع الملصقات' }).first());
  await expect(figure(page, 'في المحل')).toContainText('25.5 م');
  await expectNoSidewaysScroll(page);

  // At the counter: an abaya has no design to find its cloth by, so it is asked for.
  const form = await openAbayaForm(page, info.workerIndex, 'فيصل');
  await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
  await expect(form.getByLabel('القماش')).toHaveAccessibleDescription(/اختر القماش الذي يُفصَّل منه\./);
  await form.getByLabel('القماش').selectOption({ label: 'كريب أسود · المتاح 25.5 م' });
  await expect(form.getByText('يحتاج الطلب 3 م، والمتاح 25.5 م.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
  const number = await orderTaken(page);
  // Held on the shortest roll that carries it, so the long one stays whole.
  await expect(page.getByRole('definition').filter({ hasText: 'كريب أسود' })).toContainText('الطاقة 2');
  await expect(page.getByRole('definition').filter({ hasText: 'كريب أسود' })).toContainText('محجوز له');
  await sendToCutting(page, number);

  // The workshop tablet, and a cutter with a PIN.
  await page.goto('/settings/team/new');
  await page.getByLabel('الاسم بالعربية').fill('قاسم');
  await page.getByLabel('الدور').selectOption('cutter');
  await page.getByRole('button', { name: 'حفظ' }).click();
  const pin = page.getByRole('region', { name: 'رمز الورشة' });
  await pin.getByLabel('رمز جديد').fill('2580');
  await pin.getByRole('button', { name: 'ضبط الرمز' }).click();
  await expect(pin.getByText('ضُبط الرمز.')).toBeVisible();
  const tablet = await browser.newContext({ viewport: page.viewportSize() });
  csp.watch(tablet);
  await signInOnAnotherDevice(tablet, baseURL, owner);
  const table = await tablet.newPage();
  await table.goto('/settings/team');
  await table.getByLabel('اسم التابلت').fill('طاولة القص');
  await table.getByRole('button', { name: 'استخدم هذا الجهاز تابلتاً للورشة' }).click();
  await expect(table).toHaveURL(/\/workshop$/);
  await table.getByRole('link', { name: /قاسم/ }).click();
  for (const digit of '2580') await table.getByRole('group', { name: 'أزرار الأرقام' }).getByRole('button', { name: digit, exact: true }).click();

  // The card says which roll and how much; "Done" records the cut as it was shown.
  const piece = table.getByRole('article', { name: `A-${number}`, exact: true });
  await piece.getByRole('button', { name: 'خذها' }).click();
  await expect(piece).toContainText('القماش: اقصص من');
  await expect(piece).toContainText('كريب أسود');
  await expect(piece.getByRole('listitem').filter({ hasText: 'الطاقة 2' })).toContainText('3 م');
  await expectNoSidewaysScroll(table);
  await piece.getByRole('button', { name: 'انتهيت. إلى الخياطة' }).click();
  await expect(table.getByText(`انتقل ${iso(`A-${number}`)} إلى الخياطة.`)).toBeVisible();
  await tablet.close();

  // The shelf follows: 2.5 m left on roll 2, too short for a thobe, and nothing held any more.
  await page.goto(cloth);
  await expect(figure(page, 'في المحل')).toContainText('22.5 م');
  await expect(figure(page, 'محجوز')).toContainText('0 م');
  await expect(line(page, 'الطاقة 2')).toContainText('2.5 م');
  await expect(line(page, 'الطاقة 2')).toContainText('لا تكفي ثوباً');
  await page.goto('/stock?tab=log');
  const cut = line(page, `A-${number}`);
  await expect(cut).toContainText('قص');
  await expect(cut).toContainText('−3 م');
  await expect(cut).toContainText('قاسم');
  await expectNoSidewaysScroll(page);
  await page.goto('/stock?tab=offcuts');
  await expect(line(page, 'كريب أسود')).toContainText('2.5 م');
  await expectNoSidewaysScroll(page);

  // Counted: roll 1 has 19.6 m, not 20; the difference is a movement of its own.
  await page.goto('/stock?tab=count');
  await page.getByRole('link', { name: `جرد كريب أسود` }).click();
  await page.getByLabel('المقاس على الطاقة 1، بالمتر').fill('19.6');
  await page.getByLabel('المقاس على الطاقة 2، بالمتر').fill('2.5');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'اعتمد الجرد' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ الجرد: الفرق' })).toContainText('−0.4 م');
  await expect(figure(page, 'في المحل')).toContainText('22.1 م');

  // The front desk, in English: the cloth and what is held, without what it cost, and not the owner's lists.
  const counter = await browser.newContext({ viewport: page.viewportSize() });
  csp.watch(counter);
  await signInAsColleague(counter, baseURL, info, shopId, { name: 'ريم', role: 'reception' });
  await counter.addCookies([{ name: 'khayt_locale', value: 'en', url: baseURL! }]);
  const desk = await counter.newPage();
  await desk.goto('/stock');
  await expect(desk.getByRole('heading', { level: 1 })).toHaveText('Stock');
  await expect(desk.getByRole('navigation', { name: 'Stock sections' }).getByRole('link')).toHaveText(['Cloth', 'Held and cutting', 'Customers’ own cloth']);
  await expect(line(desk, 'كريب أسود')).toContainText('22.1 m');
  await expect(desk.getByRole('main')).not.toContainText('SAR');
  await expectNoSidewaysScroll(desk);
  for (const address of ['/stock?tab=log', '/stock?tab=supplies', '/stock/rolls/new', '/stock/needs']) expect((await desk.goto(address))?.status(), address).toBe(404);
  await counter.close();
});

test('an order made from the customer’s own cloth: written as it is taken, never in the shop’s stock, and what is left is given back', async ({ page, browser, baseURL, csp }, info) => {
  test.setTimeout(120_000);
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل قماش العميل', nameEn: 'Own Cloth Shop', owner: 'المالك' });
  // The stock on, a cloth and what an abaya takes, as the first test types them.
  const shopId = await shopOf(owner.e164);
  const abaya = await addAbaya(shopId);
  await asOwner(async (c) => {
    await c.query(`INSERT INTO tenant_modules (id, tenant_id, module, on_at) VALUES (gen_random_uuid(), $1, 'stock', now())`, [shopId]);
    await c.query(`INSERT INTO stock_needs (tenant_id, garment_type_id, cm) VALUES ($1, $2, 300)`, [shopId, abaya]);
    await c.query(`INSERT INTO stock_cloths (id, tenant_id, name_ar, updated_at) VALUES (gen_random_uuid(), $1, 'كريب أسود', now())`, [shopId]);
  });

  // The front desk takes the order: what the cloth is and how much of it came.
  const counter = await browser.newContext({ viewport: page.viewportSize() });
  csp.watch(counter);
  await signInAsColleague(counter, baseURL, info, shopId, { name: 'ريم', role: 'reception' });
  const desk = await counter.newPage();
  const form = await openAbayaForm(desk, info.workerIndex, 'نواف');
  await form.getByLabel('القماش').selectOption({ label: 'قماش أحضره العميل' });
  await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
  await expect(form.getByLabel('كم متراً أحضر')).toHaveAccessibleDescription(/اكتب الأمتار، مثل 3\.5\./);
  await form.getByLabel('وصف القماش').fill('حرير أسود مطرز');
  await form.getByLabel('كم متراً أحضر').fill('٣٫٨');
  await expectNoSidewaysScroll(desk);
  await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
  const number = await orderTaken(desk);
  await expect(desk.getByRole('definition').filter({ hasText: 'حرير أسود مطرز' })).toContainText('3.8 م');

  await desk.goto('/stock?tab=own');
  await expect(line(desk, `A-${number}`)).toContainText('محفوظ، لم يُقص');
  await expectNoSidewaysScroll(desk);

  // Cut: the cutter's screen says to use the customer's cloth, and no roll of the shop's.
  await sendToCutting(page, number);
  await page.goto(`/stock/orders/${number}`);
  await expect(page.getByText('حرير أسود مطرز').filter({ visible: true }).first()).toBeVisible();
  await page.goto(`/orders/${number}?tab=production`);
  await page.getByRole('button', { name: 'إنهاء القص' }).click();
  await expect(page.getByText(`انتقل ${iso(`A-${number}`)} إلى الخياطة.`)).toBeVisible();

  // What is left goes back to the customer, and is written.
  await desk.reload();
  await expect(line(desk, `A-${number}`)).toContainText('قد يبقى نحو 0.8 م');
  await desk.getByRole('link', { name: `سُلّم الباقي: A-${number}` }).click();
  await desk.getByLabel('الأمتار المُعادة').fill('5');
  await desk.getByRole('button', { name: 'سُلّم الباقي' }).click();
  await expect(desk.getByText('هذا أكثر مما أحضره العميل.')).toBeVisible();
  await desk.getByLabel('الأمتار المُعادة').fill('0.7');
  await desk.getByRole('button', { name: 'سُلّم الباقي' }).click();
  await expect(desk.getByRole('status').filter({ hasText: 'سُجّل ما أُعيد للعميل.' })).toBeVisible();
  await expectNoSidewaysScroll(desk);
  await desk.goto('/stock?tab=own');
  await expect(line(desk, `A-${number}`)).toContainText('أُعيد الباقي: 0.7 م');
  await counter.close();
});

test('a cut that nobody said is asked for on the order’s own page: it is let go, or told after a count, which stays as it was measured', async ({ page }, info) => {
  test.setTimeout(150_000);
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل القص الناقص', nameEn: 'Untold Cut Shop', owner: 'المالك' });
  const shopId = await shopOf(owner.e164);
  const abaya = await addAbaya(shopId);
  // The stock on, and a cloth of which no roll was typed yet.
  const { rows } = await asOwner(async (c) => {
    await c.query(`INSERT INTO tenant_modules (id, tenant_id, module, on_at) VALUES (gen_random_uuid(), $1, 'stock', now())`, [shopId]);
    await c.query(`INSERT INTO stock_needs (tenant_id, garment_type_id, cm) VALUES ($1, $2, 300)`, [shopId, abaya]);
    return c.query<{ id: string }>(`INSERT INTO stock_cloths (id, tenant_id, name_ar, updated_at) VALUES (gen_random_uuid(), $1, 'كريب أسود', now()) RETURNING id`, [shopId]);
  });
  const cloth = rows[0]!.id;
  const card = (title: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).last();

  // Two orders are cut all the same, finished on the board where nobody sees the rolls.
  const cutNumbers: string[] = [];
  for (const first of ['سلطان', 'ماجد']) {
    const form = await openAbayaForm(page, info.workerIndex, first);
    await form.getByLabel('القماش').selectOption({ label: 'كريب أسود · المتاح 0 م' });
    await form.getByRole('button', { name: 'إنشاء الطلب' }).click();
    const number = await orderTaken(page);
    await sendToCutting(page, number);
    await page.getByRole('button', { name: 'إنهاء القص' }).click();
    await expect(page.getByText(`انتقل ${iso(`A-${number}`)} إلى الخياطة.`)).toBeVisible();
    cutNumbers.push(number);
  }
  const [told = '', gone = ''] = cutNumbers;
  // The worker hands the finished cuts to the stock.
  await expect(async () => {
    await page.goto('/stock?tab=cut');
    for (const n of cutNumbers) await expect(page.getByRole('link', { name: `حدّد الطاقة: A-${n}` })).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await expectNoSidewaysScroll(page);

  // Nobody knows the roll of one of them: it isn't asked for any more.
  await page.getByRole('link', { name: `حدّد الطاقة: A-${gone}` }).click();
  await expect(page.getByText('قُصّ ولم تُحدَّد طاقته')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'سجّل القص', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'أوقف السؤال' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'لن يُسأل عن طاقة هذه القطعة بعد الآن.' })).toBeVisible();
  await expect(page.getByText('لم يُسجَّل من أي طاقة قُصّت هذه القطعة أول مرة.')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The roll is typed as it came, 10 m, and measured: the 3 m of the other order are gone from it already.
  await page.goto(`/stock/rolls/new?cloth=${cloth}`);
  await page.getByLabel('الطول').fill('10');
  await page.getByRole('button', { name: 'أدخل الطاقة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'دخلت' })).toBeVisible();
  await page.getByRole('link', { name: 'اجرد', exact: true }).click();
  await expect(page.getByText('طلب قُصّ ولم تُحدَّد طاقته')).toBeVisible();
  await page.getByLabel('المقاس على الطاقة 1، بالمتر').fill('7');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'اعتمد الجرد' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ الجرد: الفرق' })).toContainText('−3 م');

  // Somebody remembers: the order gets its roll, and the roll keeps what was measured.
  await page.goto(`/stock/orders/${told}`);
  const record = card('سجّل القص');
  await expect(record).toContainText('والطاقة التي قيست بعد القص يبقى المكتوب عليها كما قيس.');
  await record.getByLabel('الطاقة').selectOption({ label: 'الطاقة 1 · عليها 7 م' });
  await record.getByLabel('الأمتار').fill('30');
  await record.getByRole('button', { name: 'سجّل القص' }).click();
  await expect(record.getByText('لم يكن على الطاقة 1 أكثر من')).toBeVisible();
  await record.getByLabel('الأمتار').fill('3');
  await record.getByRole('button', { name: 'سجّل القص' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّل القص.' })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: 'من الطاقة 1' })).toContainText('3 م');
  await expectNoSidewaysScroll(page);
  await page.goto('/stock/rolls/1');
  await expect(page.getByText('الباقي عليها').locator('xpath=following-sibling::b')).toHaveText('7 م');

  // Written off as finished, though there is cloth on it: its own page takes what was measured.
  await page.getByLabel('السبب').selectOption({ label: 'فضلة لا تكفي' });
  await page.getByRole('button', { name: 'أخرجه' }).click();
  await expect(page.getByText('انتهت هذه الطاقة.')).toBeVisible();
  const found = card('هل بقي عليها قماش؟');
  await found.getByRole('button', { name: 'احفظ ما عليها' }).click();
  await expect(found.getByLabel('المقاس على الطاقة 1، بالمتر')).toHaveAccessibleDescription(/اكتب الأمتار، مثل 22\.5\./);
  await found.getByLabel('المقاس على الطاقة 1، بالمتر').fill('1.5');
  await expectNoSidewaysScroll(page);
  await found.getByRole('button', { name: 'احفظ ما عليها' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ الجرد: الفرق' })).toContainText('1.5 م');
  // And in the count of the whole cloth, the finished rolls are folded under the others.
  await page.goto('/stock/rolls/1');
  await page.getByLabel('السبب').selectOption({ label: 'فضلة لا تكفي' });
  await page.getByRole('button', { name: 'أخرجه' }).click();
  await expect(page.getByText('انتهت هذه الطاقة.')).toBeVisible();
  await page.goto(`/stock/count/${cloth}`);
  await expect(page.getByText('المكتوب أنه لم يبقَ من هذا القماش شيء.')).toBeVisible();
  await page.getByText('طاقات مكتوب أنها انتهت (1)').click();
  await page.getByLabel('المقاس على الطاقة 1، بالمتر').fill('0.8');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'اعتمد الجرد' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ الجرد: الفرق' })).toContainText('0.8 م');
});
