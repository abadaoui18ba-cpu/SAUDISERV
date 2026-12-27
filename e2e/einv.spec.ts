/**
 * E-invoicing (decisions 393 to 404), through the real screens and the real worker, with a stand-in
 * for ZATCA: a new shop's owner switches the section on, connects the showroom with the code, sees a
 * person's invoice reported, and completes a company's details so that its invoice is cleared.
 * In Arabic and English, on a computer and a 390 px phone.
 */
import type { TestInfo } from '@playwright/test';
import { asOwner, testEmail } from './support/db';
import { expectNoSidewaysScroll, expectPdf, signUpWithEmailAccount } from './support/flows';
import { expect, test } from './support/test';

const OTP = '123456';

/** The shop registered for VAT, with two customers, and a way to sell to them without the counter's screens (orders.spec.ts has those). */
async function prepare(email: string) {
  return asOwner(async (c) => {
    const { rows } = await c.query<{ shop: string; staff: string; branch: string }>(
      `SELECT s.tenant_id AS shop, s.id AS staff, (SELECT id FROM branches b WHERE b.tenant_id = s.tenant_id AND kind = 'showroom' ORDER BY created_at LIMIT 1) AS branch
         FROM staff s JOIN users u ON u.id = s.user_id WHERE u.email = $1`,
      [email],
    );
    const { shop, staff, branch } = rows[0]!;
    await c.query(`UPDATE tenants SET vat_number = '300000000000003', cr_number = '1010000000' WHERE id = $1`, [shop]);
    await c.query(`UPDATE branches SET address = 'حي العليا، الرياض' WHERE id = $1`, [branch]);
    return { shop, staff, branch };
  });
}

/** An invoice issued now, as the counter leaves it: the row and the event that the worker takes. */
async function issue(at: Awaited<ReturnType<typeof prepare>>, number: number, buyer: { name: string } | null): Promise<void> {
  const lines = JSON.stringify([{ nameAr: 'ثوب', nameEn: 'Thobe', design: null, rush: false, quantity: 1, unitPrice: 28_000, total: 28_000, unitNet: 24_348, net: 24_348, vat: 3_652 }]);
  const seller = JSON.stringify({ nameAr: 'محل', nameEn: null, vatNumber: '300000000000003', crNumber: '1010000000', address: 'حي العليا، الرياض', branchAr: 'المعرض', branchEn: null });
  const name = buyer?.name ?? 'سعد الدوسري';
  await asOwner(async (c) => {
    const one = async (sql: string, values: unknown[]) => (await c.query<{ id: string }>(sql, values)).rows[0]!.id;
    const customer = await one(
      `INSERT INTO customers (id, tenant_id, name, name_key, home_branch_id, is_company, address, updated_at) VALUES (gen_random_uuid(), $1, $2, $2, $3, $4, $5, now()) RETURNING id`,
      [at.shop, name, at.branch, buyer !== null, buyer && 'حي المعذر، الرياض'],
    );
    const profile = await one(`INSERT INTO customer_profiles (id, tenant_id, customer_id, name, relation, updated_at) VALUES (gen_random_uuid(), $1, $2, $3, 'self', now()) RETURNING id`, [at.shop, customer, name]);
    const order = await one(
      `INSERT INTO orders (id, tenant_id, number, customer_id, profile_id, branch_id, type, promised_on, total, pickup_code, created_by_id, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 'new', current_date + 7, 28000, '4821', $6, now()) RETURNING id`,
      [at.shop, 5000 + number, customer, profile, at.branch, at.staff],
    );
    const frozen = buyer && JSON.stringify({ name, vatNumber: null, crNumber: null, address: 'حي المعذر، الرياض', poNumber: null, national: null });
    const invoice = await one(
      `INSERT INTO invoices (id, tenant_id, type, kind, number, order_id, branch_id, net, vat, total, seller, buyer, lines, qr, staff_id)
       VALUES (gen_random_uuid(), $1, 'invoice', $2::invoice_kind, $3, $4, $5, 24348, 3652, 28000, $6, $7, $8, 'AQ==', $9) RETURNING id`,
      [at.shop, buyer ? 'standard' : 'simplified', number, order, at.branch, seller, frozen, lines, at.staff],
    );
    await c.query(`INSERT INTO shop_events (id, tenant_id, kind, entity_id, at) VALUES (gen_random_uuid(), $1, 'invoice.issued', $2, now())`, [at.shop, invoice]);
  });
}

test('the owner connects a showroom to ZATCA; a person’s invoice is reported, and a company’s waits for its details, then is cleared', async ({ page }, info: TestInfo) => {
  test.slow();
  const account = { name: 'سالم', email: testEmail(info.workerIndex), password: `حرير-${info.workerIndex}-kh2026` };
  await signUpWithEmailAccount(page, account, `محل الفوترة ${account.email.slice(4, 16)}`);
  const at = await prepare(account.email);

  // Off, its pages aren't there.
  expect((await page.goto('/e-invoicing'))?.status()).toBe(404);
  await page.goto('/settings/sections');
  await expectNoSidewaysScroll(page);
  const section = page.getByRole('listitem').filter({ hasText: 'الفوترة الإلكترونية' });
  await section.getByRole('button', { name: 'شغّله' }).click();
  await section.getByRole('link', { name: 'افتحه' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الفوترة الإلكترونية');
  await expect(page.getByText('معرض واحد لم يُربط بعد')).toBeVisible();
  await expect(page.getByText('بيئة تجريبية')).toBeVisible();

  await page.goto('/e-invoicing?tab=showrooms');
  await page.getByRole('link', { name: 'اربطه' }).click();
  await expect(page.getByText('300000000000003')).toBeVisible();
  const connect = page.getByRole('button', { name: 'اربط المعرض' });
  await connect.click();
  await expect(page.getByText('رقم المبنى 4 أرقام.')).toBeVisible();
  await page.getByLabel('رقم المبنى').fill('١٢٣٤');
  await page.getByLabel('الشارع').fill('طريق الملك فهد');
  await page.getByLabel('الحي').fill('العليا');
  await page.getByLabel('المدينة').fill('الرياض');
  await page.getByLabel('الرمز البريدي').fill('12211');
  await page.getByLabel('رمز التحقق').fill('654321');
  await connect.click();
  await expect(page.getByText('لم تقبل الهيئة الرمز')).toBeVisible();
  await expect(page.getByLabel('الشارع')).toHaveValue('طريق الملك فهد');
  await expectNoSidewaysScroll(page);
  await page.getByLabel('رمز التحقق').fill(OTP);
  await connect.click();
  await expect(page.getByRole('status').filter({ hasText: 'رُبط المعرض' })).toBeVisible();

  // Connected, it can't be switched off.
  await page.goto('/settings/sections');
  await page.getByRole('button', { name: 'أوقفه' }).click();
  await expect(page.getByText('لا يمكن إيقافه')).toBeVisible();

  await issue(at, 1, null);
  await issue(at, 2, { name: 'شركة الاختبار' });
  // The printed copy, whichever comes first: it is stamped, and the worker sends it.
  await page.goto('/orders/5001?tab=payments');
  await expectPdf(page, page.getByRole('link', { name: 'INV-1', exact: true }));
  await expect(async () => {
    await page.reload();
    await expect(page.getByText('أُبلغت الهيئة')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 40_000 });

  await page.goto('/orders/5002?tab=payments');
  await expect(page.getByText('موقوفة', { exact: true })).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.getByText('فاتورة تحتاجك قبل أن تقبلها الهيئة')).toBeVisible();
  await page.goto('/e-invoicing');
  await page.getByRole('link', { name: 'افتحها' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('INV-2');
  await expect(page.getByText('لا تُسلَّم هذه الفاتورة')).toBeVisible();
  await page.getByRole('button', { name: 'أرسلها' }).click();
  await expect(page.getByText('اكتب الرقم الضريبي أو رقم السجل التجاري.')).toBeVisible();
  await page.getByLabel('الرقم الضريبي').fill('300000000000103');
  await page.getByLabel('رقم المبنى').fill('7000');
  await page.getByLabel('الشارع').fill('التخصصي');
  await page.getByLabel('الحي').fill('المعذر');
  await page.getByLabel('المدينة').fill('الرياض');
  await page.getByLabel('الرمز البريدي').fill('12711');
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'أرسلها' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'خُتمت' })).toBeVisible();
  await expect(async () => {
    await page.reload();
    await expect(page.getByText('اعتمدتها الهيئة')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 40_000 });
  await expect(page.getByText('لا تُسلَّم هذه الفاتورة')).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'نزّل ملف XML' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^300000000000003_\d{8}T\d{6}_INV-2\.xml$/);

  // In English, the list and the record.
  await page.context().addCookies([{ name: 'khayt_locale', value: 'en', url: new URL(page.url()).origin }]);
  await page.goto('/e-invoicing?tab=list');
  await expect(page.getByRole('row', { name: /INV-1.*Reported/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /INV-2.*Cleared/ })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'INV-1' }).click();
  await expect(page.getByText('Technical record')).toBeVisible();
  await expectNoSidewaysScroll(page);
});
