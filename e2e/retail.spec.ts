import type { Page, TestInfo } from '@playwright/test';
import { asOwner, testMobile } from './support/db';
import { expectNoSidewaysScroll, expectPdf, signInAsColleague, signUpNewShop } from './support/flows';
import { expect, test } from './support/test';

/**
 * The products (decisions 487 to 508), each part in a new shop. The owner switches the section on, ticks
 * what the shop sells in the ready list and types an item of its own with its name and price, then counts
 * the shelf. The front desk sells and exchanges, without seeing what anything costs, and the owner sees
 * what was earned. Barcodes are read by a scanner, and what a supplier brings goes on the shelf. In a shop
 * of two showrooms, choosing the other one loses nothing that was typed.
 */

/** A number or a name as the app puts it in a sentence: isolated from the words around it. */
const iso = (text: string) => `\u2068${text}\u2069`;

/** A line of a list: a row of a table on a computer, one of the page's list on a phone. */
const line = (page: Page, text: string | RegExp) => page.getByRole('main').getByRole('row').or(page.getByRole('main').getByRole('listitem')).filter({ hasText: text });

const said = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text });

/** A scanner reads a barcode: its keys come at once wherever the cursor is, and Enter after them. */
const scans = (page: Page, code: string) => page.keyboard.type(`${code}\n`);

async function shopOf(e164: string): Promise<string> {
  const { rows } = await asOwner((c) => c.query<{ id: string }>('SELECT s.tenant_id AS id FROM staff s JOIN users u ON u.id = s.user_id WHERE u.mobile = $1', [e164]));
  if (!rows[0]) throw new Error(`No shop of ${e164}`);
  return rows[0].id;
}

/** What the shelves of a shop have, by the item's Arabic name and its size. */
async function shelves(shopId: string): Promise<Record<string, number>> {
  const { rows } = await asOwner((c) => c.query<{ name: string; label: string | null; has: number }>(
    `SELECT i.name_ar AS name, z.label, sum(s."left")::int AS has FROM retail_shelf s
       JOIN retail_sizes z ON z.tenant_id = s.tenant_id AND z.id = s.size_id JOIN retail_items i ON i.tenant_id = z.tenant_id AND i.id = z.item_id
      WHERE s.tenant_id = $1 GROUP BY 1, 2`, [shopId]));
  return Object.fromEntries(rows.map((r) => [r.label === null ? r.name : `${r.name} ${r.label}`, r.has]));
}

/** The section on, in a shop registered for VAT, with what `items` say it sells: added as its own page adds them, and counted when they say how many. */
async function withGoods(page: Page, info: TestInfo, shop: { nameAr: string; nameEn: string }, items: { ar: string; en: string | null; group: string; price: number; cost?: number; sizes: { label: string | null; code?: string; has?: number }[] }[] = [], modules = ['retail']): Promise<string> {
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { ...shop, owner: 'المالك' });
  const shopId = await shopOf(owner.e164);
  await asOwner(async (c) => {
    await c.query(`UPDATE tenants SET vat_number = '300000000000003', no_vat = false WHERE id = $1`, [shopId]);
    for (const name of modules) await c.query(`INSERT INTO tenant_modules (id, tenant_id, module, on_at) VALUES (gen_random_uuid(), $1, $2, now())`, [shopId, name]);
    for (const i of items) {
      const { rows: [item] } = await c.query<{ id: string }>(`INSERT INTO retail_items (id, tenant_id, "group", name_ar, name_en, unit, price, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, $4, 'piece', $5, now()) RETURNING id`, [shopId, i.group, i.ar, i.en, i.price]);
      if (i.cost) await c.query(`INSERT INTO retail_costs (id, tenant_id, item_id, since, "each", cost) VALUES (gen_random_uuid(), $1, $2, now(), $3, $3)`, [shopId, item!.id, i.cost]);
      for (const [at, s] of i.sizes.entries()) {
        const { rows: [size] } = await c.query<{ id: string }>(`INSERT INTO retail_sizes (id, tenant_id, item_id, label, code, position) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5) RETURNING id`, [shopId, item!.id, s.label, s.code ?? null, at]);
        if (s.has === undefined) continue;
        await c.query(`INSERT INTO retail_moves (id, tenant_id, size_id, branch_id, kind, quantity) SELECT gen_random_uuid(), $1, $2, b.id, 'start', $3 FROM branches b WHERE b.tenant_id = $1 AND b.kind = 'showroom' ORDER BY b.created_at LIMIT 1`, [shopId, size!.id, s.has]);
      }
    }
  });
  return shopId;
}

const SHEMAGH = { ar: 'شماغ', en: 'Shemagh', group: 'headwear', price: 11_500, cost: 6_000, sizes: [{ label: '55', code: '6281000000055', has: 4 }, { label: '58', code: '6281000000058', has: 2 }] };
const CUFFLINKS = { ar: 'كبك', en: 'Cufflinks', group: 'accessories', price: 9_500, sizes: [{ label: null, code: '6281000000095', has: 3 }] };
/** The shop's own, which it named in Arabic alone and never counted. */
const OWN = { ar: 'علبة تطريز', en: null, group: 'other', price: 4_000, sizes: [{ label: null }] };

test('the owner ticks what the shop sells, types an item of its own with its price, and counts the shelf', async ({ page }, info) => {
  test.setTimeout(120_000);
  const shopId = await withGoods(page, info, { nameAr: 'محل المنتجات', nameEn: 'Products Shop' }, [], []);

  // Off, its pages aren't there. Switched on, it says what to do first.
  expect((await page.goto('/products'))?.status()).toBe(404);
  await page.goto('/settings/sections');
  const section = page.getByRole('listitem').filter({ hasText: 'الشماغ والعقال' });
  await section.getByRole('button', { name: 'شغّله: المنتجات' }).click();
  await section.getByRole('link', { name: 'افتحه' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المنتجات');
  await expectNoSidewaysScroll(page);
  await page.getByRole('main').getByRole('link', { name: 'أضف أصنافاً' }).last().click();

  // Nothing ticked is said, not saved.
  await page.getByRole('button', { name: 'أضف الأصناف' }).click();
  await expect(page.getByText('علّم على صنف واحد على الأقل، أو اكتب صنفاً من عندك.')).toBeVisible();
  // Two of the ready list: their sizes are there already, to be changed; their prices are the shop's to type.
  await page.getByRole('checkbox', { name: 'شماغ', exact: true }).check();
  const price = (item: string) => page.getByLabel(`السعر شامل الضريبة، بالريال · ${item}`), sizes = page.getByLabel('المقاسات أو الألوان · شماغ');
  await expect(price('شماغ')).toHaveValue('');
  await expect(sizes).toHaveValue(/55.*62/);
  await sizes.fill('٥٥، ٥٨');
  await page.getByLabel('كم يكلّفك (اختياري) · شماغ').fill('60');
  await page.getByRole('checkbox', { name: 'كبك', exact: true }).check();
  await price('كبك').fill('٩٥');
  // And one that no list has: the shop names it and prices it.
  await page.getByRole('button', { name: 'صنف من عندك' }).first().click();
  const own = page.getByRole('group', { name: 'صنف من عندك' });
  await expect(own.getByLabel('الاسم بالعربي')).toBeFocused();
  await own.getByLabel('الاسم بالعربي').fill('علبة تطريز');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أضف 3 أصناف' }).click();
  // The prices missing are asked for beside their fields, and nothing typed is lost.
  await expect(price('شماغ')).toHaveAccessibleDescription(/اكتب السعر\./);
  await expect(own.getByLabel('السعر شامل الضريبة، بالريال')).toHaveAccessibleDescription(/اكتب السعر\./);
  await expect(sizes).toHaveValue('٥٥، ٥٨');
  await expect(own.getByLabel('الاسم بالعربي')).toHaveValue('علبة تطريز');
  await price('شماغ').fill('115');
  await own.getByLabel('السعر شامل الضريبة، بالريال').fill('40');
  await page.getByRole('button', { name: 'أضف 3 أصناف' }).click();

  // Then how many there are: Enter goes on to the next, and what is left empty isn't counted.
  await expect(said(page, 'أُضيفت 3 أصناف.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('جرد المنتجات');
  const counted = (item: string) => page.getByLabel(`الموجود من ${iso(item)}`);
  await counted('شماغ (55)').fill('4');
  await counted('شماغ (55)').press('Enter');
  await expect(counted('شماغ (58)')).toBeFocused();
  await counted('شماغ (58)').fill('نصف');
  await counted('كبك').fill('٣');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'احفظ الجرد' }).click();
  await expect(counted('شماغ (58)')).toHaveAccessibleDescription(/اكتب عدداً صحيحاً\./);
  await expect(counted('شماغ (55)')).toHaveValue('4');
  await counted('شماغ (58)').fill('2');
  await page.getByRole('button', { name: 'احفظ الجرد' }).click();
  await expect(said(page, 'جُردت 3 مقاسات.')).toBeVisible();
  await expect(line(page, 'علبة تطريز').first()).toContainText('لم يُجرد');
  expect(await shelves(shopId)).toEqual({ 'شماغ 55': 4, 'شماغ 58': 2, كبك: 3 });
  await expectNoSidewaysScroll(page);

  // The ready list says what is there already. The item is changed: its price, a barcode, and a size it no longer comes in.
  await page.getByRole('main').getByRole('link', { name: 'أضف أصنافاً' }).click();
  await page.getByRole('main').getByRole('link', { name: 'شماغ', exact: true }).click();
  await page.getByRole('link', { name: 'عدّل' }).click();
  await page.getByLabel('السعر شامل الضريبة، بالريال').fill('120');
  await page.getByLabel('نبّهني إذا نقص عن (اختياري)').fill('3');
  await page.getByLabel('الباركود (اختياري)').first().fill('6281000000055');
  await page.getByRole('checkbox', { name: 'يُباع', exact: true }).last().uncheck();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'احفظ' }).click();
  await expect(said(page, 'حُفظ الصنف.')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('120 ر.س');
  await expectNoSidewaysScroll(page);
  await page.goto('/products/sell');
  await expect(page.getByRole('button', { name: `أضف ${iso('شماغ (55)')}` })).toBeVisible();
  await expect(page.getByRole('button', { name: `أضف ${iso('شماغ (58)')}` })).toHaveCount(0);
});

test('the front desk sells and exchanges without seeing what anything costs, and the owner sees what was earned', async ({ page, browser, baseURL, csp }, info) => {
  test.setTimeout(150_000);
  const shopId = await withGoods(page, info, { nameAr: 'محل الكاونتر', nameEn: 'Counter Shop' }, [SHEMAGH, CUFFLINKS, OWN]);

  // The front desk, in English: what things sell for, never what they cost; and the owner's pages aren't there.
  const desk = await browser.newContext({ viewport: page.viewportSize() });
  csp.watch(desk);
  await signInAsColleague(desk, baseURL, info, shopId, { name: 'ليلى', role: 'reception' });
  await desk.addCookies([{ name: 'khayt_locale', value: 'en', url: baseURL! }]);
  const till = await desk.newPage();
  await till.goto('/products');
  await expect(till.getByRole('navigation', { name: 'Parts of the products' }).getByRole('link')).toHaveText(['Items', 'Sales']);
  for (const address of ['/products/new', '/products?tab=earned']) expect((await till.goto(address))?.status(), address).toBe(404);

  // A sale: two shemaghs and the shop's own item, whose count nobody knows, which stops nothing.
  await till.goto('/dashboard');
  await till.getByRole('main').getByRole('link', { name: 'Sell from the counter' }).filter({ visible: true }).click();
  await expect(till.getByRole('heading', { level: 1 })).toHaveText('Sell');
  await till.getByRole('button', { name: 'Sell', exact: true }).click();
  await expect(till.getByText('Choose what the customer buys first.')).toBeVisible();
  await till.getByRole('button', { name: `Add ${iso('Shemagh (58)')}` }).click();
  await till.getByRole('button', { name: `One more ${iso('Shemagh (58)')}` }).click();
  // The shop typed no English name for its own item: it has its Arabic one everywhere.
  await till.getByRole('button', { name: `Add ${iso('علبة تطريز')}` }).click();
  const sell = till.getByRole('button', { name: 'Sell · SAR 270' });
  await expect(sell).toBeVisible();
  await expect(till.getByText('Discount in riyals')).toHaveCount(0);
  await expect(till.getByRole('button', { name: 'An item of your own' })).toHaveCount(0);
  await expectNoSidewaysScroll(till);
  await sell.click();
  // How it is paid is asked, never guessed, and the basket is still there.
  await expect(till.getByRole('radiogroup', { name: 'Paid by' })).toHaveAccessibleDescription(/Choose how it is paid\./);
  await expect(till.getByLabel(`How many of ${iso('Shemagh (58)')}`)).toHaveValue('2');
  await till.getByRole('radio', { name: 'Cash' }).check();
  // Cufflinks the owner puts aside while they are in the basket leave it, and the rest is still sold.
  const cufflinksSold = (on: boolean) => asOwner((c) => c.query(`UPDATE retail_items SET active = $2 WHERE tenant_id = $1 AND name_ar = 'كبك'`, [shopId, on]));
  await till.getByRole('button', { name: `Add ${iso('Cufflinks')}` }).click();
  await cufflinksSold(false);
  await till.getByRole('button', { name: 'Sell · SAR 365' }).click();
  await expect(till.getByText('Something you chose isn’t sold any more, and was taken out of the basket.')).toBeVisible();
  await expect(till.getByLabel(`How many of ${iso('Cufflinks')}`)).toHaveCount(0);
  await expect(till.getByRole('radio', { name: 'Cash' })).toBeChecked();
  await cufflinksSold(true);
  await till.getByLabel('Cash received').fill('300');
  await expect(said(till, 'Change to give back')).toContainText('SAR 30');
  await sell.click();
  await expect(said(till, /^Sold: /)).toBeVisible();
  await expectPdf(till, till.getByRole('link', { name: 'Print the receipt' }));
  // The next one starts empty.
  await expect(till.getByText('Choose what the customer buys from the items.')).toBeVisible();
  expect(await shelves(shopId)).toMatchObject({ 'شماغ 58': 0, كبك: 3 });

  // One of the two is changed for cufflinks: the difference is given back as it was paid.
  await till.getByRole('link', { name: 'Open the sale' }).click();
  await expect(till).toHaveURL(/\/orders\/[^/]+$/);
  const sold = new URL(till.url()).pathname.split('/').pop()!;
  await till.getByRole('link', { name: 'Take back or exchange' }).click();
  await till.getByRole('button', { name: 'Record the return' }).click();
  await expect(till.getByText('Choose what comes back first.')).toBeVisible();
  await till.getByRole('button', { name: `How many of ${iso('Shemagh (58)')} +1` }).click();
  await till.getByRole('button', { name: 'What they take instead' }).click();
  await till.getByRole('button', { name: `Add ${iso('Cufflinks')}` }).click();
  await expect(till.getByRole('main')).toContainText(/Give the customer back\s*SAR 20/);
  await expect(till.getByRole('radio', { name: 'Cash' })).toBeChecked();
  await expectNoSidewaysScroll(till);
  await till.getByRole('button', { name: 'Record the return' }).click();
  await expect(said(till, 'The return is recorded. This sale holds')).toBeVisible();
  await expect(till.getByRole('main').getByRole('link', { name: new RegExp(sold) })).toBeVisible();
  expect(await shelves(shopId)).toMatchObject({ 'شماغ 58': 1, كبك: 2 });
  await till.goto('/products?tab=sales');
  await expect(line(till, 'Returned').first()).toContainText(sold);
  await expectNoSidewaysScroll(till);
  await desk.close();

  // What it earned, the owner's: 115 a shemagh with VAT is 100 without it, and it cost 60. The other two have no cost yet.
  await page.goto('/products?tab=earned');
  await expect(line(page, 'شماغ').first()).toContainText('40 ر.س');
  await expect(page.getByText('صنفان لا نعرف كم كلّفاك')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('main').getByRole('link', { name: 'كبك' }).filter({ visible: true }).click();
  const cost = page.getByLabel('تكلفة الواحد قبل الضريبة بالريال'), mistake = page.getByRole('checkbox', { name: 'التكلفة السابقة كانت خطأ: صحّح ما بيع بها أيضاً' });
  await expect(mistake).toHaveCount(0);
  await cost.fill('٤٠');
  await page.getByRole('button', { name: 'احفظ التكلفة' }).click();
  await expect(said(page, 'حُفظت التكلفة.')).toBeVisible();
  await expect(page.getByText('42.61 ر.س')).toBeVisible();
  // Some were sold at it by now: another cost counts from now on, unless the owner says that one was a mistake.
  await expect(mistake).not.toBeChecked();
  await mistake.check();
  await cost.fill('50');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'احفظ التكلفة' }).click();
  await expect(said(page, 'حُفظت التكلفة، وصُحّح ما بيع بالتكلفة السابقة.')).toBeVisible();
  await expect(page.getByText('32.61 ر.س')).toBeVisible();
  // A piece was given away: it leaves the shelf, and counts as lost.
  const off = page.getByRole('region', { name: 'اشطب' });
  await off.getByLabel('العدد').fill('1');
  await off.getByRole('button', { name: 'اشطب' }).click();
  await expect(off.getByLabel('السبب')).toHaveAccessibleDescription(/اختر السبب\./);
  await off.getByLabel('السبب').selectOption({ label: 'هدية' });
  await expectNoSidewaysScroll(page);
  await off.getByRole('button', { name: 'اشطب' }).click();
  await expect(said(page, 'سُجّل الشطب.')).toBeVisible();
  expect(await shelves(shopId)).toMatchObject({ كبك: 1 });
  await page.goto('/products?tab=earned');
  await expect(page.getByText(`تالف ومفقود وهدايا: 50 ر.س`)).toBeVisible();
});

test('a scanner sells and counts, and what a supplier brings goes on the shelf', async ({ page }, info) => {
  test.setTimeout(150_000);
  const shopId = await withGoods(page, info, { nameAr: 'محل الماسح', nameEn: 'Scanner Shop' }, [SHEMAGH, CUFFLINKS, OWN], ['retail', 'buy']);

  // A scanner types the barcode and presses Enter: the item goes in the basket, and the form isn't sent.
  await page.goto('/products/sell');
  const scan = page.getByLabel('ابحث أو امسح الباركود');
  for (const code of ['6281000000058', '6281000000058', '٦٢٨١٠٠٠٠٠٠٠٩٥']) {
    await scan.fill(code);
    await scan.press('Enter');
    await expect(scan).toHaveValue('');
  }
  await expect(page.getByLabel(`عدد ${iso('شماغ (58)')}`)).toHaveValue('2');
  await expect(page.getByLabel(`عدد ${iso('كبك')}`)).toHaveValue('1');
  // One it doesn't know: the owner names it and prices it there, and it has that barcode from then on.
  await scan.fill('6281000009990');
  await scan.press('Enter');
  await expect(said(page, `لا صنف بالباركود ${iso('6281000009990')}.`)).toBeVisible();
  await page.getByRole('button', { name: 'صنف من عندك' }).click();
  const own = page.getByRole('group', { name: 'صنف من عندك' });
  await expect(own.getByLabel('الباركود')).toHaveValue('6281000009990');
  await expect(own.getByLabel('الاسم بالعربي')).toBeFocused();
  await own.getByLabel('الاسم بالعربي').fill('محفظة جلد');
  // Enter goes on to what is still to be typed.
  await own.getByLabel('الاسم بالعربي').press('Enter');
  const ownPrice = own.getByLabel('السعر شامل الضريبة، بالريال');
  await expect(ownPrice).toBeFocused();
  await ownPrice.press('Enter');
  await expect(ownPrice).toHaveAccessibleDescription(/اكتب السعر\./);
  await ownPrice.fill('75');
  await expectNoSidewaysScroll(page);
  await own.getByRole('button', { name: 'أضفه إلى السلة' }).click();
  await expect(own).toHaveCount(0);
  await expect(page.getByLabel(`عدد ${iso('محفظة جلد')}`)).toHaveValue('1');
  // Nothing that was in the basket is lost, and the next scan finds it.
  await expect(page.getByLabel(`عدد ${iso('شماغ (58)')}`)).toHaveValue('2');
  await scan.fill('6281000009990');
  await scan.press('Enter');
  await expect(page.getByLabel(`عدد ${iso('محفظة جلد')}`)).toHaveValue('2');
  // The owner alone takes something off.
  await page.getByLabel('خصم بالريال').fill('25');
  await page.getByRole('radio', { name: 'بطاقة (مدى)' }).check();
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'تم البيع · 450 ر.س' }).click();
  await expect(said(page, /^تم البيع/)).toBeVisible();
  expect(await shelves(shopId)).toEqual({ 'شماغ 55': 4, 'شماغ 58': 0, كبك: 2, 'محفظة جلد': -2 });

  // It is heard wherever the cursor is. On the item pressed before it, which isn't pressed again.
  const amount = (item: string) => page.getByLabel(`عدد ${iso(item)}`);
  await page.getByRole('button', { name: `أضف ${iso('شماغ (55)')}` }).click();
  await scans(page, '6281000000095');
  await expect(amount('كبك')).toHaveValue('1');
  await expect(amount('شماغ (55)')).toHaveValue('1');
  // On how it is paid, where Enter would have recorded the sale without it; and in what was given, which stays as it was typed.
  await page.getByRole('radio', { name: 'نقداً' }).check();
  await scans(page, '6281000000095');
  await expect(amount('كبك')).toHaveValue('2');
  const given = page.getByLabel('المستلم نقداً');
  await given.fill('500');
  await scans(page, '6281000000058');
  await expect(amount('شماغ (58)')).toHaveValue('1');
  await expect(given).toHaveValue('500');
  await given.press('Enter');
  // One it doesn't know isn't in the way of the next.
  await scans(page, '6281000001234');
  await expect(said(page, `لا صنف بالباركود ${iso('6281000001234')}.`)).toBeVisible();
  await expect(scan).toHaveValue('6281000001234');
  await scans(page, '6281000000058');
  await expect(amount('شماغ (58)')).toHaveValue('2');
  await expect(scan).toHaveValue('');
  // Nothing of all this recorded a sale.
  expect(await shelves(shopId)).toMatchObject({ 'شماغ 55': 4, كبك: 2 });

  // Counting with it: the barcode opens its size, and the figure typed there leads to the next barcode.
  await page.goto('/products/count');
  const find = page.getByLabel('ابحث عن صنف أو امسح باركوده'), counted = (item: string) => page.getByLabel(`الموجود من ${iso(item)}`);
  await find.fill('6281000000055');
  await find.press('Enter');
  await expect(counted('شماغ (55)')).toBeFocused();
  await expect(counted('كبك')).toBeHidden();
  await counted('شماغ (55)').fill('3');
  await counted('شماغ (55)').press('Enter');
  await expect(find).toBeFocused();
  await find.fill('كبك');
  await find.press('Enter');
  await expect(counted('كبك')).toBeFocused();
  await counted('كبك').fill('2');
  // Read from the figure itself, the next one opens its own size, and the figure stays.
  await scans(page, '6281000000055');
  await expect(counted('شماغ (55)')).toBeFocused();
  await expect(counted('كبك')).toHaveValue('2');
  await expect(counted('شماغ (55)')).toHaveValue('3');
  await expectNoSidewaysScroll(page);
  // What isn't found any more was still counted.
  await page.getByRole('button', { name: 'احفظ الجرد' }).click();
  await expect(said(page, 'جُرد مقاسان. واحد منها اختلف')).toBeVisible();
  expect(await shelves(shopId)).toEqual({ 'شماغ 55': 3, 'شماغ 58': 0, كبك: 2, 'محفظة جلد': -2 });

  // Ordered from a supplier by its size, like anything else the shop buys, and received: on the shelf, at what it cost.
  await page.goto('/purchasing/orders/new');
  await page.getByRole('link', { name: 'مورد جديد' }).click();
  await page.getByLabel('اسم المورد').fill('مستودع الأشمغة');
  await page.getByRole('button', { name: 'أضف المورد' }).click();
  await page.getByLabel('المورد', { exact: true }).selectOption({ label: 'مستودع الأشمغة' });
  await page.getByLabel('الصنف').selectOption({ label: 'شماغ (58)' });
  await page.getByLabel('الكمية').fill('10');
  await page.getByLabel('السعر', { exact: true }).fill('70');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'البضاعة عندي: احفظ واستلم' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/استلام/);
  await expect(page.getByLabel('الكمية المستلمة')).toHaveValue('10');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'ضعها على الرف' }).click();
  await expect(said(page, 'اكتمل')).toBeVisible();
  expect(await shelves(shopId)).toMatchObject({ 'شماغ 58': 10 });
  await page.goto('/products');
  await page.getByRole('main').getByRole('link', { name: 'شماغ' }).filter({ visible: true }).click();
  await expect(page.getByRole('region', { name: 'آخر الحركات' })).toContainText('PO-1');
  const item = page.url();

  // Its invoice needs nothing more; one for something never ordered here says what it was for: products, as its order was.
  await page.goto('/purchasing/invoices/new');
  await page.getByRole('main').getByRole('link', { name: 'مستودع الأشمغة' }).click();
  const bought = page.getByRole('group', { name: 'ماذا اشتريت بها؟' }), delivery = page.getByRole('checkbox', { name: /PO-1/ });
  await expect(bought.getByRole('radio', { name: 'منتجات للبيع' })).toBeChecked();
  await delivery.check();
  await expect(bought).toHaveCount(0);
  await delivery.uncheck();
  await page.getByLabel('رقم فاتورة المورد').fill('77');
  await page.getByLabel('إجمالي فاتورته').fill('230');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'سجّل الفاتورة' }).click();
  await expect(page.getByRole('main').getByRole('definition').filter({ hasText: 'منتجات للبيع' })).toBeVisible();

  // What came without an order is typed in as it comes.
  await page.goto(item);
  await page.getByRole('link', { name: 'وصلت بضاعة' }).click();
  await page.getByLabel(`وصل من ${iso('شماغ (55)')}`).fill('5');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أضف إلى الموجود' }).click();
  await expect(said(page, 'أُضيف ما وصل إلى الموجود.')).toBeVisible();
  expect(await shelves(shopId)).toEqual({ 'شماغ 55': 8, 'شماغ 58': 10, كبك: 2, 'محفظة جلد': -2 });
});

test('another showroom keeps the basket and the delivery that were typed, and a count is asked about first', async ({ page }, info) => {
  test.setTimeout(150_000);
  const shopId = await withGoods(page, info, { nameAr: 'محل المعرضين', nameEn: 'Two Showrooms' }, [SHEMAGH, CUFFLINKS]);
  const { rows: [first] } = await asOwner((c) => c.query<{ name: string }>(`SELECT name_ar AS name FROM branches WHERE tenant_id = $1`, [shopId]));
  await asOwner((c) => c.query(`INSERT INTO branches (id, tenant_id, name_ar, name_en, kind, sort_order, updated_at) VALUES (gen_random_uuid(), $1, 'معرض الملقا', 'Al Malqa', 'showroom', 5, now())`, [shopId]));
  await asOwner((c) => c.query('UPDATE retail_shelf SET known_since = now(), counted_at = now() WHERE tenant_id = $1', [shopId]));
  const here = first!.name, there = 'معرض الملقا', branch = page.getByRole('combobox', { name: 'الفرع' });
  const chosen = () => branch.evaluate((s: HTMLSelectElement) => s.selectedOptions[0]?.text);
  const shelf = async (name: string, item: string, label: string | null) => (await asOwner((c) => c.query<{ has: number }>(
    `SELECT s."left" AS has FROM retail_shelf s JOIN branches b ON b.id = s.branch_id JOIN retail_sizes z ON z.id = s.size_id JOIN retail_items i ON i.id = z.item_id
      WHERE s.tenant_id = $1 AND b.name_ar = $2 AND i.name_ar = $3 AND z.label IS NOT DISTINCT FROM $4`, [shopId, name, item, label]))).rows[0]?.has;

  // The basket was filled before anybody saw which showroom it was for: it stays, and what is left is the other's.
  await page.goto('/products/sell');
  const add = page.getByRole('button', { name: `أضف ${iso('شماغ (58)')}` }), many = page.getByLabel(`عدد ${iso('شماغ (58)')}`);
  await expect(add).toContainText('2');
  await add.click();
  await page.getByLabel('خصم بالريال').fill('5');
  await page.getByRole('radio', { name: 'مدى' }).check();
  await branch.selectOption({ label: there });
  await expect(add).toContainText('لم يُجرد');
  await expect(page).toHaveURL(/branch=/);
  await expect(many).toHaveValue('1');
  await expect(page.getByLabel('خصم بالريال')).toHaveValue('5');
  await page.getByRole('button', { name: 'تم البيع · 110 ر.س' }).click();
  await expect(said(page, /^تم البيع/)).toBeVisible();
  expect([await shelf(here, 'شماغ', '58'), await shelf(there, 'شماغ', '58')]).toEqual([2, -1]);
  // So does the next one's, begun on the page of the one before.
  await page.getByRole('button', { name: `أضف ${iso('كبك')}` }).click();
  await branch.selectOption({ label: here });
  await expect(add).toContainText('2');
  await expect(page.getByLabel(`عدد ${iso('كبك')}`)).toHaveValue('1');
  await expect(many).toHaveCount(0);

  // The page of what comes back says the discount once, and is for where it was sold until another is chosen.
  await page.getByRole('link', { name: 'افتح البيع' }).click();
  await expect(page.getByRole('main').getByRole('definition').filter({ hasText: /^\D*−5\sر\.س$/ })).toBeVisible();
  await page.getByRole('link', { name: 'أرجع أو استبدل' }).click();
  await expect.poll(chosen).toBe(there);
  await page.getByRole('checkbox', { name: 'رجع' }).check();
  await branch.selectOption({ label: here });
  await expect(page).toHaveURL(/branch=/);
  await expect(page.getByRole('checkbox', { name: 'رجع' })).toBeChecked();

  // What came is typed once, whichever showroom it turns out to be for.
  await page.goto('/products/in');
  await page.getByLabel(`وصل من ${iso('شماغ (55)')}`).fill('6');
  await branch.selectOption({ label: there });
  await expect(page).toHaveURL(/branch=/);
  await expect(page.getByLabel(`وصل من ${iso('شماغ (55)')}`)).toHaveValue('6');
  await page.getByRole('button', { name: 'أضف إلى الموجود' }).click();
  await expect(said(page, 'أُضيف ما وصل إلى الموجود.')).toBeVisible();
  expect(await shelf(there, 'شماغ', '55')).toBe(6);

  // A count is of one showroom's shelves: with some of it typed, the page asks before it goes.
  await page.goto('/products/count');
  const counted = page.getByLabel(`الموجود من ${iso('كبك')}`);
  await counted.fill('9');
  await branch.selectOption({ label: there });
  await expect(page.getByRole('alert').filter({ hasText: here })).toBeVisible();
  await expectNoSidewaysScroll(page);
  expect(await chosen()).toBe(here);
  await page.getByRole('button', { name: 'ابقَ هنا' }).click();
  await expect(counted).toHaveValue('9');
  await branch.selectOption({ label: there });
  await page.getByRole('button', { name: `انتقل إلى ${iso(there)} بدونها` }).click();
  await expect(counted).toHaveValue('');
  expect(await chosen()).toBe(there);
  // With nothing typed it goes at once.
  await branch.selectOption({ label: here });
  await expect.poll(chosen).toBe(here);
  await expect(page.getByRole('button', { name: 'ابقَ هنا' })).toHaveCount(0);
});
