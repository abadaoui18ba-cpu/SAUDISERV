/**
 * Khayt's admin console (decisions 278 to 291), through the real screens: only Khayt's admins open
 * it; an admin finds a new shop by its owner's address, keeps a note on it, pauses it (its team
 * can't open it, and the page for choosing a shop says why) and resumes it, and downloads the list;
 * signs an account out everywhere, turns it off (signing in says so) and on again; and finds all of
 * it in Khayt's own record. In Arabic and English, on a computer and a 390 px phone.
 */
import type { BrowserContext, TestInfo } from '@playwright/test';
import { asOwner, newEmailAccountSession, testEmail } from './support/db';
import { expectNoSidewaysScroll, signInWithPassword, signUpWithEmailAccount } from './support/flows';
import { expect, test } from './support/test';

const SECTIONS = 'أقسام الإدارة';

/** One of Khayt's admins, signed in on this browser: an account put on the admins list as `pnpm admin add` does. Returns the account's id. */
async function signInAsAdmin(context: BrowserContext, baseURL: string | undefined, info: TestInfo): Promise<string> {
  if (!baseURL) throw new Error('baseURL is not set in playwright.config.ts');
  const email = testEmail(info.workerIndex);
  const token = await newEmailAccountSession({ name: 'مشرف خيط', email, password: `إبرة-${info.workerIndex}-kh2026` });
  const id = await asOwner(async (c) => {
    const { rows } = await c.query<{ id: string }>('INSERT INTO admins (user_id) SELECT id FROM users WHERE email = $1 RETURNING user_id AS id', [email]);
    return rows[0]?.id;
  });
  if (!id) throw new Error(`No account for ${email}`);
  await context.addCookies([{ name: 'khayt_session', value: token, url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
  return id;
}

/** A shop's owner with an email account, signed in on their own browser, on their new shop's dashboard. */
async function newOwner(context: BrowserContext, info: TestInfo) {
  const account = { name: 'سالم', email: testEmail(info.workerIndex), password: `حرير-${info.workerIndex}-kh2026` };
  const shopName = `محل الإدارة ${account.email.slice(4, 16)}`;
  const page = await context.newPage();
  await signUpWithEmailAccount(page, account, shopName);
  return { page, account, shopName };
}

test('an admin finds a new shop, keeps a note, pauses it and resumes it, and downloads the list; nobody else sees the console', async ({
  page,
  browser,
  baseURL,
  csp,
}, info) => {
  const theirs = await browser.newContext();
  csp.watch(theirs);
  const owner = await newOwner(theirs, info);

  // Not an admin: there is no console.
  for (const path of ['/admin', '/admin/shops', '/admin/accounts', '/admin/activity', '/admin/admins', '/admin/shops/export']) {
    expect((await owner.page.request.get(path)).status(), path).toBe(404);
  }
  await owner.page.goto('/admin');
  await expect(owner.page.getByRole('navigation', { name: SECTIONS })).toHaveCount(0);

  await signInAsAdmin(page.context(), baseURL, info);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('نظرة عامة');
  await expect(page.getByRole('definition').first()).toBeVisible();
  await expectNoSidewaysScroll(page);

  // The shops: found by the owner's address.
  await page.getByRole('navigation', { name: SECTIONS }).getByRole('link', { name: 'المحلات', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('المحلات');
  await page.getByRole('searchbox', { name: 'ابحث في المحلات' }).fill(owner.account.email.toUpperCase());
  await page.getByRole('button', { name: 'بحث', exact: true }).click();
  const rows = page.getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText(owner.account.email);
  await expect(rows.nth(1)).toContainText('جديد');
  await expectNoSidewaysScroll(page);
  await rows.nth(1).getByRole('link', { name: owner.shopName }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(owner.shopName);
  await expect(page.getByRole('table')).toContainText(owner.account.email);
  await expectNoSidewaysScroll(page);

  // A note: never empty, then kept as written.
  const notes = page.getByRole('region', { name: 'الملاحظات' });
  await notes.getByRole('button', { name: 'أضف الملاحظة' }).click();
  await expect(notes.getByText('اكتب الملاحظة.')).toBeVisible();
  await notes.getByLabel('ملاحظة جديدة').fill('اتصلت بالمالك.\nسيضيف أول طلب هذا الأسبوع.');
  await notes.getByRole('button', { name: 'أضف الملاحظة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظت الملاحظة.' })).toBeVisible();
  await expect(notes.getByRole('listitem')).toHaveCount(1);
  await expect(notes.getByRole('listitem')).toContainText('سيضيف أول طلب هذا الأسبوع.');
  await expect(notes.getByRole('listitem')).toContainText('مشرف خيط');

  // Paused, with a reason only Khayt's team sees.
  const pause = page.getByRole('region', { name: 'إيقاف دخول المحل مؤقتاً' });
  await pause.getByRole('button', { name: 'أوقف المحل مؤقتاً' }).click();
  await expect(pause.getByText('اكتب سبب إيقاف المحل.')).toBeVisible();
  await pause.getByLabel('السبب (لا يراه إلا فريق خيط)').fill('طلب المالك إيقافه حتى الشهر القادم');
  await pause.getByRole('button', { name: 'أوقف المحل مؤقتاً' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُوقف المحل مؤقتاً.' })).toBeVisible();
  // On the page's warning, and in the record below.
  await expect(page.getByText('السبب: طلب المالك إيقافه حتى الشهر القادم')).toHaveCount(2);
  await expect(pause).toHaveCount(0);
  await expectNoSidewaysScroll(page);

  // Its team can't open it: the page for choosing a shop says why, and never the reason.
  await owner.page.goto('/dashboard');
  await expect(owner.page).toHaveURL(/\/sign-in\/shop$/);
  await expect(owner.page.getByText('موقوف مؤقتاً')).toBeVisible();
  await expect(owner.page.getByText('أوقف فريق خيط هذا المحل مؤقتاً، فلا يُفتح الآن.', { exact: false })).toBeVisible();
  await expect(owner.page.getByRole('button', { name: owner.shopName })).toHaveCount(0);
  await expect(owner.page.getByText('الشهر القادم')).toHaveCount(0);
  await expectNoSidewaysScroll(owner.page);

  // Resumed: it opens again.
  await page.getByRole('button', { name: 'أعد تشغيل المحل' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'عاد المحل يُفتح لفريقه.' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'إيقاف دخول المحل مؤقتاً' })).toBeVisible();
  await owner.page.goto('/dashboard');
  await expect(owner.page).toHaveURL(/\/dashboard$/);

  // Khayt's record, newest first.
  const record = page.getByRole('list', { name: 'ما فعله فريق خيط بهذا المحل' }).getByRole('listitem');
  await expect(record).toHaveCount(3);
  await expect(record.nth(0)).toContainText(`أعاد تشغيل ${owner.shopName}`);
  await expect(record.nth(1)).toContainText(`أوقف ${owner.shopName} مؤقتاً`);
  await expect(record.nth(1)).toContainText('السبب: طلب المالك إيقافه حتى الشهر القادم');
  await expect(record.nth(2)).toContainText(`كتب ملاحظة على ${owner.shopName}`);
  await expect(record.nth(0)).toContainText('مشرف خيط');

  // In English, and the list as a spreadsheet file in the admin's language.
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('region', { name: 'Notes' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'What Khayt’s team did to this shop' }).getByRole('listitem').nth(1)).toContainText(`Paused ${owner.shopName}`);
  await expectNoSidewaysScroll(page);
  await page.getByRole('link', { name: 'All shops' }).click();
  await page.getByRole('searchbox', { name: 'Search shops' }).fill(owner.account.email);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('table').getByRole('row').nth(1)).toContainText('Active');
  const download = page.getByRole('link', { name: 'Download CSV' });
  const exported = await page.request.get((await download.getAttribute('href')) ?? '');
  expect(exported.status()).toBe(200);
  expect(exported.headers()['content-type']).toContain('text/csv');
  expect(exported.headers()['content-disposition']).toMatch(/^attachment; filename="khayt-shops-\d{4}-\d{2}-\d{2}\.csv"$/);
  const lines = (await exported.text()).replace(/^\uFEFF/, '').split('\r\n');
  expect(lines[0]).toMatch(/^Shop,Shop name in English,Owner,Owner’s email,Owner’s mobile,Made on,State,/);
  expect(lines.filter(Boolean)).toHaveLength(2);
  expect(lines[1]).toContain(`${owner.shopName},,سالم,${owner.account.email},,`);
  expect(lines[1]).toContain(',Active,1,1,1,0,0,0,0,0,0,');
  await theirs.close();
});

test('an admin signs an account out everywhere, turns it off and on again, and finds it all in the record', async ({ page, browser, baseURL, csp }, info) => {
  const theirs = await browser.newContext();
  csp.watch(theirs);
  const person = await newOwner(theirs, info);
  const adminId = await signInAsAdmin(page.context(), baseURL, info);

  await page.goto('/admin/accounts');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('الحسابات');
  await page.getByRole('searchbox', { name: 'ابحث في الحسابات' }).fill(person.shopName);
  await page.getByRole('button', { name: 'بحث', exact: true }).click();
  const rows = page.getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1)).toContainText(person.account.email);
  await expect(rows.nth(1)).toContainText(person.shopName);
  await expectNoSidewaysScroll(page);
  await rows.nth(1).getByRole('link', { name: 'سالم' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('سالم');
  await expect(page.getByRole('region', { name: 'داخل من' }).getByRole('row')).toHaveCount(2);
  await expectNoSidewaysScroll(page);

  // Signed out everywhere: it signs in again.
  await page.getByRole('button', { name: 'أخرجه من كل الأجهزة' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'خرج الحساب من كل الأجهزة.' })).toBeVisible();
  await expect(page.getByText('ليس داخلاً من أي جهاز.')).toBeVisible();
  await person.page.reload();
  await expect(person.page).toHaveURL(/\/sign-in$/);
  await signInWithPassword(person.page, person.account);
  await expect(person.page).toHaveURL(/\/dashboard$/);

  // Turned off, after a second step: signed out, and signing in says so.
  await page.reload();
  await page.getByRole('link', { name: 'أوقف الحساب' }).click();
  await expect(page.getByText('إيقاف هذا الحساب الآن؟')).toBeVisible();
  await page.getByRole('link', { name: 'إلغاء' }).click();
  await expect(page.getByText('إيقاف هذا الحساب الآن؟')).toHaveCount(0);
  await page.getByRole('link', { name: 'أوقف الحساب' }).click();
  await page.getByRole('button', { name: 'نعم، أوقف الحساب' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُوقف الحساب، وخرج من كل الأجهزة.' })).toBeVisible();
  await expect(page.getByText(/^موقوف منذ /)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await person.page.reload();
  await expect(person.page).toHaveURL(/\/sign-in$/);
  await signInWithPassword(person.page, person.account);
  await expect(person.page).toHaveURL(/\/sign-in\/off$/);
  await expect(person.page.getByRole('heading', { level: 1 })).toHaveText('هذا الحساب موقوف');
  await expectNoSidewaysScroll(person.page);

  // On again.
  await page.getByRole('button', { name: 'أعد تشغيل الحساب' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُعيد تشغيل الحساب، ويمكنه الدخول.' })).toBeVisible();
  await signInWithPassword(person.page, person.account);
  await expect(person.page).toHaveURL(/\/dashboard$/);

  // The record: what was done to this account, newest first, with the devices signed out.
  const record = page.getByRole('list', { name: 'ما فعله فريق خيط بهذا الحساب' }).getByRole('listitem');
  await expect(record).toHaveCount(3);
  await expect(record.nth(0)).toContainText('أعاد تشغيل حساب سالم');
  await expect(record.nth(1)).toContainText('أوقف حساب سالم');
  await expect(record.nth(1)).toContainText('خرج من جهاز واحد');
  await expect(record.nth(2)).toContainText('أخرج سالم من كل الأجهزة');
  await page.getByRole('navigation', { name: SECTIONS }).getByRole('link', { name: 'السجل', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('السجل');
  await expect(page.getByRole('list', { name: 'سجل فريق خيط' })).toContainText('أعاد تشغيل حساب سالم');
  await expectNoSidewaysScroll(page);

  // The admin's own account: nothing to do to it here.
  await page.goto(`/admin/accounts/${adminId}`);
  await expect(page.getByText('هذا حسابك أنت.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(2);
  await page.getByRole('navigation', { name: SECTIONS }).getByRole('link', { name: 'المشرفون', exact: true }).click();
  await expect(page.getByRole('table').getByRole('row').filter({ hasText: 'أنت' })).toContainText('مشرف خيط');
  await expectNoSidewaysScroll(page);

  // In English.
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admins');
  await page.getByRole('navigation', { name: 'Admin sections' }).getByRole('link', { name: 'Accounts', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search accounts' }).fill(person.account.email);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('table').getByRole('link', { name: 'سالم' }).click();
  await expect(page.getByRole('list', { name: 'What Khayt’s team did to this account' }).getByRole('listitem').nth(1)).toContainText('Turned off سالم');
  await expect(page.getByRole('button', { name: 'Sign out everywhere' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await theirs.close();
});
