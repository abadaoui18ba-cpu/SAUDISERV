import { devices, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { asOwner, testMobile } from './support/db';
import { expectNoSidewaysScroll, signUpNewShop } from './support/flows';
import { expect, test } from './support/test';

/**
 * People and pay (decisions 447 to 458) in a new shop: the owner switches the section on, says when and where
 * the shop works, fills in a tailor's file and sends them their link. On their own phone, in Urdu, the tailor
 * ties it with its lock and checks in: at the shop, never from away. They ask for leave and an advance, the
 * owner answers, changes the leave, says a holiday, agrees to last month's pay and records it as paid; the
 * tailor reads their payslip.
 */

const SHOP = { latitude: 24.7136, longitude: 46.6753, accuracy: 12 };
/** Over a kilometre north. */
const AWAY = { ...SHOP, latitude: 24.7246 };

const iso = (text: string) => `\u2068${text}\u2069`;
const fact = (page: Page, term: string) => page.getByRole('main').getByRole('term').filter({ hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd[1]').first();
const day = (daysFromNow: number) => new Date(Date.now() + 3 * 3_600_000 + daysFromNow * 86_400_000).toISOString().slice(0, 10);

/** A tailor who joined two years ago; the owner added them in Team and roles. */
async function withTailor(e164: string): Promise<{ shopId: string; tailorId: string; branchId: string }> {
  const { rows } = await asOwner((c) =>
    c.query<{ shopId: string; tailorId: string; branchId: string }>(
      `INSERT INTO staff (id, tenant_id, branch_id, name_ar, name_en, role, daily_capacity, created_at, updated_at)
       SELECT gen_random_uuid(), o.tenant_id, o.branch_id, 'رشيد خان', 'Rashid Khan', 'tailor', 5, now() - interval '400 days', now() FROM staff o JOIN users u ON u.id = o.user_id WHERE u.mobile = $1
       RETURNING tenant_id AS "shopId", id AS "tailorId", branch_id AS "branchId"`,
      [e164],
    ),
  );
  if (!rows[0]) throw new Error(`No shop of ${e164}`);
  return rows[0];
}

/** A phone of its own, at the shop, with a fingerprint reader that says yes. */
async function workersPhone(browser: Browser, baseURL: string | undefined): Promise<{ context: BrowserContext; phone: Page; pressLock: (yes: boolean) => Promise<void> }> {
  const { viewport, userAgent, isMobile, hasTouch } = devices['Pixel 7'];
  const context = await browser.newContext({ baseURL, viewport, userAgent, isMobile, hasTouch, geolocation: SHOP, permissions: ['geolocation'] });
  const phone = await context.newPage(), cdp = await context.newCDPSession(phone);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  return { context, phone, pressLock: async (yes) => void (await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: yes })) };
}

test('a tailor checks in from their own phone at the shop, asks for leave, and is paid last month’s wage', async ({ page, browser, baseURL, csp }, info) => {
  test.setTimeout(180_000);
  const owner = testMobile(info.workerIndex);
  await signUpNewShop(page, owner, { nameAr: 'محل الموظفين', nameEn: 'People Shop', owner: 'المالك' });
  const { tailorId, branchId } = await withTailor(owner.e164);

  // Off, its pages aren't there. Switched on, it says what to do first.
  expect((await page.goto('/people'))?.status()).toBe(404);
  await page.goto('/settings/sections');
  const section = page.getByRole('listitem').filter({ hasText: 'الموظفون والرواتب' });
  await section.getByRole('button', { name: 'شغّله: الموظفون والرواتب' }).click();
  await section.getByRole('link', { name: 'افتحه' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الموظفون والرواتب');
  await expect(page.getByRole('main')).toContainText('ابدأ بملفات الموظفين');
  await expectNoSidewaysScroll(page);

  // The branch's hours and its place: clicked through to, as an owner does, then read from where they stand. A computer that only knows the district isn't believed.
  const place = page.getByLabel('مكان المحل'), here = page.getByRole('button', { name: 'أنا في المحل الآن' });
  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ ...SHOP, accuracy: 2400 });
  await page.getByRole('navigation', { name: 'أجزاء الموظفين والرواتب' }).getByRole('link', { name: 'الدوام والنطاق' }).click();
  await page.getByRole('main').getByRole('link', { name: /^حدد الدوام والنطاق: / }).click();
  await expect(page).toHaveURL(new RegExp(`/people/places/${branchId}$`));
  await here.click();
  await expect(page.getByRole('status').filter({ hasText: 'لا يعرف هذا الجهاز مكانه بدقة' })).toBeVisible();
  await expect(place).toHaveValue('');
  await page.context().setGeolocation(SHOP);
  await here.click();
  await expect(place).toHaveValue('24.713600, 46.675300');

  // Or typed, as Google Maps writes it.
  await page.getByLabel('مكان المحل').fill('في مكان ما');
  await page.getByRole('button', { name: 'احفظ الدوام والنطاق' }).click();
  await expect(page.getByLabel('مكان المحل')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('مكان المحل').fill(`${SHOP.latitude}, ${SHOP.longitude}`);
  await page.getByRole('button', { name: 'احفظ الدوام والنطاق' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ الدوام والنطاق.' })).toBeVisible();

  // The tailor's file. What is wrong is said beside its field, and nothing typed is lost.
  await page.goto('/people?tab=people');
  await page.getByRole('main').getByRole('link', { name: `أكمل ملفه: ${iso('رشيد خان')}` }).filter({ visible: true }).click();
  await page.getByText('أجر عن كل قطعة ينهيها').click();
  await page.getByLabel('الأساسي في الشهر').fill('٣٠٠٠');
  await page.getByLabel('رقم الهوية أو الإقامة').fill('998877');
  await page.getByLabel('تاريخ الالتحاق').fill(day(-760));
  await page.getByLabel('لغة صفحته على الجوال').selectOption('ur');
  await page.getByLabel('الإقامة', { exact: true }).fill(day(10));
  await page.getByRole('button', { name: 'احفظ الملف' }).click();
  await expect(page.getByLabel('رقم الهوية أو الإقامة')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('الأساسي في الشهر')).toHaveValue('٣٠٠٠');
  // By the piece, without saying how much for one: asked for beside it.
  await expect(page.getByLabel('أجر القطعة')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('أجر القطعة').fill('٢٥');
  await page.getByLabel('رقم الهوية أو الإقامة').fill('٢٢٩٨١١٤٣٧٦');
  await page.getByRole('button', { name: 'احفظ الملف' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظ الملف.' })).toBeVisible();
  await expect(fact(page, 'رقم الهوية أو الإقامة')).toContainText('2298114376');
  await expect(page.getByRole('main')).toContainText(/25\D{1,12}للقطعة/);
  await expect(page.getByRole('main')).toContainText('تنتهي بعد 10 أيام');

  // Their link, in their language, for the owner to send.
  await page.getByRole('button', { name: 'أنشئ رابطه' }).click();
  const link = await page.getByRole('textbox', { name: 'جوال العامل' }).inputValue();
  expect(link).toMatch(/\/w\/[\w-]{43}$/);

  const { context, phone, pressLock } = await workersPhone(browser, baseURL);
  csp.watch(context);
  await phone.goto(link);
  await expect(phone.locator('[lang=ur]').first()).toHaveAttribute('dir', 'rtl');
  await phone.getByRole('button', { name: 'میں سمجھ گیا' }).click();
  await phone.getByRole('button', { name: 'فون جوڑیں' }).click();
  await expect(phone.getByRole('status').filter({ hasText: 'آپ کا فون جڑ گیا' })).toBeVisible();
  const checkIn = phone.getByRole('button', { name: 'حاضری لگائیں' });

  // From a kilometre away nothing is recorded; nor when the phone can't tell where it is, or doesn't know the finger.
  await context.setGeolocation(AWAY);
  await checkIn.click();
  await expect(phone.getByRole('status').filter({ hasText: '1223' })).toBeVisible();
  await context.setGeolocation(null);
  await checkIn.click();
  await expect(phone.getByRole('status').filter({ hasText: 'درست لوکیشن آن کریں' })).toBeVisible();
  await context.setGeolocation(SHOP);
  await pressLock(false);
  await checkIn.click();
  await expect(phone.getByRole('status').filter({ hasText: 'فون آپ کی تصدیق نہ کر سکا' })).toBeVisible();
  await pressLock(true);
  await checkIn.click();
  await expect(phone.getByRole('status').filter({ hasText: 'آپ کی حاضری لگ گئی' })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'چھٹی درج کریں' })).toBeVisible();
  await expectNoSidewaysScroll(phone);

  // The owner sees them in, and how it was recorded.
  await page.goto('/people');
  await expect(page.getByRole('main').getByRole('term').filter({ hasText: 'حاضرون الآن' }).locator('xpath=following-sibling::dd[1]')).toHaveText('1');
  await expect(page.getByRole('main').getByText(/من جواله/).filter({ visible: true }).first()).toBeVisible();

  // Leave and an advance, asked for on the phone and answered by the owner.
  await phone.getByText('رخصت مانگیں').click();
  await phone.getByLabel('سے', { exact: true }).fill(day(20));
  await phone.getByLabel('تک', { exact: true }).fill(day(26));
  await phone.getByRole('button', { name: 'درخواست بھیجیں' }).filter({ visible: true }).click();
  await expect(phone.getByRole('status').filter({ hasText: 'آپ کی درخواست مالک تک پہنچ گئی' })).toBeVisible();
  await phone.getByText('رخصت مانگیں').click();
  await phone.getByText('ایڈوانس مانگیں').first().click();
  await phone.getByLabel(/رقم/).fill('500');
  await phone.getByRole('button', { name: 'درخواست بھیجیں' }).filter({ visible: true }).click();
  await expect(phone.getByRole('main').getByRole('listitem')).toHaveCount(3);

  await page.goto('/people?tab=leave');
  await expect(page.getByRole('main')).toContainText(`${iso('رشيد خان')} يطلب إجازة`);
  await page.getByRole('button', { name: /^وافق/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'وافقت على الإجازة' })).toBeVisible();
  await page.getByRole('link', { name: /^أعطه/ }).click();
  await expect(page.getByLabel('المبلغ')).toHaveValue('500');
  await page.getByLabel('القسط الشهري').fill('250');
  await page.getByRole('button', { name: 'سجّل السلفة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّلت سلفة' })).toBeVisible();

  // Their leave ends two days earlier; and the coming holiday is said, then taken back.
  await page.goto('/people?tab=leave');
  await page.getByRole('link', { name: `عدّل إجازة ${iso('رشيد خان')}` }).filter({ visible: true }).click();
  await page.getByLabel('آخر يوم في الإجازة').fill(day(19));
  await page.getByRole('button', { name: 'احفظ آخر يوم' }).click();
  await expect(page.getByLabel('آخر يوم في الإجازة')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('آخر يوم في الإجازة').fill(day(24));
  await page.getByRole('button', { name: 'احفظ آخر يوم' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'عُدّلت الإجازة.' })).toBeVisible();
  await expect(page.getByRole('main').getByText(/5 أيام/).filter({ visible: true }).first()).toBeVisible();
  await page.goto('/people?tab=hours');
  await page.getByRole('main').getByRole('link', { name: /^(يوم التأسيس|عيد الفطر|عيد الأضحى|اليوم الوطني):/ }).first().click();
  await expect(page.getByLabel('أول يوم')).toHaveValue(/^20\d\d-\d\d-\d\d$/);
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: 'احفظ الأيام' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظت الأيام' })).toBeVisible();
  await page.getByRole('button', { name: /^أزل:/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُزيلت الأيام.' })).toBeVisible();

  // Last month's pay: agreed to, then paid from the bank, and read on the phone.
  await page.goto('/people?tab=pay');
  await page.getByRole('navigation', { name: 'شهر الراتب' }).getByRole('link').first().click();
  await expect(page).toHaveURL(/month=\d{4}-\d{2}$/);
  // This month may be agreed to as well in its last week: the button is last month's once its name is over the page.
  await expect(page.getByRole('navigation', { name: 'شهر الراتب' }).getByRole('link')).toHaveCount(2);
  await page.getByRole('button', { name: /^اعتمد الرواتب/ }).click();
  await expect(page.getByRole('main')).toContainText('اعتُمدت الرواتب. حمّل ملف الأجور');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'ملف الأجور' }).click()]);
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
  await page.getByRole('button', { name: 'سجّل الدفع' }).click();
  await expect(page.getByRole('main')).toContainText('دُفعت كل رواتب');
  await expectNoSidewaysScroll(page);
  await phone.reload();
  await expect(phone.getByRole('main')).toContainText('ادا ہو گئی');

  // Stopped, the link opens nothing, and says nothing of anybody.
  await page.goto(`/people/${tailorId}`);
  await page.getByText('رابط جديد').first().click();
  await page.getByRole('button', { name: 'أوقف رابطه' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'توقف الرابط' })).toBeVisible();
  await phone.reload();
  await expect(phone.getByRole('main')).not.toContainText('رشيد');
  await expect(phone.getByRole('button')).toHaveCount(0);
  await context.close();
});
