/**
 * The free trial and the subscription (decisions 293 to 303), through the real screens: a new
 * shop's free days end and the shop locks for its whole team (the owner is shown how to subscribe,
 * the rest of the team that only the owner can); Khayt's team adds free days, then confirms the
 * payment the transfer brought, in the console, and the shop opens again; and the prices, the bank
 * account and the contact typed in the console are what a locked shop sees. In Arabic and English,
 * on a computer and a 390 px phone.
 */
import type { BrowserContext, TestInfo } from '@playwright/test';
import { asOwner, newEmailAccountSession, sessionFor, testEmail } from './support/db';
import { expectNoSidewaysScroll, signInAsAdmin, signUpWithEmailAccount } from './support/flows';
import { expect, test } from './support/test';

const LOCKED = 'انتهت أيامك المجانية. عملاؤك ومقاساتهم وطلباتك محفوظة. اشترك لتفتح المحل من جديد.';
const ONLY_THE_OWNER = 'الاشتراك لمالك المحل وحده: أخبره، ويُفتح المحل للفريق كله بعد الدفع.';

/** A shop's owner with an email account, signed in on their own browser, on their new shop's dashboard, with the shop's id. */
async function newOwner(context: BrowserContext, info: TestInfo) {
  const account = { name: 'سالم', email: testEmail(info.workerIndex), password: `حرير-${info.workerIndex}-kh2026` };
  const shopName = `محل الاشتراك ${account.email.slice(4, 16)}`;
  const page = await context.newPage();
  await signUpWithEmailAccount(page, account, shopName);
  const shopId = await asOwner(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `SELECT s.tenant_id AS id FROM staff s JOIN users u ON u.id = s.user_id WHERE u.email = $1 AND s.role = 'owner'`,
      [account.email],
    );
    return rows[0]?.id;
  });
  if (!shopId) throw new Error(`No shop for ${account.email}`);
  return { page, account, shopName, shopId };
}

/**
 * Someone at the shop's counter with their own account, signed in on their own browser, as after
 * joining on the owner's invitation (accounts.spec.ts goes through that).
 */
async function signInAsColleague(context: BrowserContext, baseURL: string | undefined, info: TestInfo, shopId: string): Promise<void> {
  if (!baseURL) throw new Error('baseURL is not set in playwright.config.ts');
  const email = testEmail(info.workerIndex);
  await newEmailAccountSession({ name: 'ريم', email, password: `زرار-${info.workerIndex}-kh2026` });
  await asOwner((c) =>
    c.query(
      `INSERT INTO staff (id, tenant_id, branch_id, name_ar, role, user_id, created_at, updated_at)
       SELECT gen_random_uuid(), b.tenant_id, b.id, 'ريم', 'reception', u.id, now(), now()
         FROM branches b CROSS JOIN users u WHERE b.tenant_id = $1 AND u.email = $2
        ORDER BY b.created_at LIMIT 1`,
      [shopId, email],
    ),
  );
  await context.addCookies([{ name: 'khayt_session', value: await sessionFor(email, shopId), url: baseURL, httpOnly: true, sameSite: 'Lax' }]);
}

/** The shop's 3 free days ended a minute ago: a browser test can't wait for them. */
async function endFreeDays(shopId: string): Promise<void> {
  await asOwner((c) =>
    c.query(`UPDATE tenants SET trial_starts_at = now() - interval '3 days 1 minute', trial_ends_at = now() - interval '1 minute' WHERE id = $1`, [shopId]),
  );
}

test('the free days end: the shop locks for its whole team; free days, then a payment confirmed by Khayt’s team, open it again', async ({
  page,
  browser,
  baseURL,
  csp,
}, info) => {
  const theirs = await browser.newContext();
  csp.watch(theirs);
  const owner = await newOwner(theirs, info);
  const colleagues = await browser.newContext();
  csp.watch(colleagues);
  await signInAsColleague(colleagues, baseURL, info, owner.shopId);
  const colleague = await colleagues.newPage();

  // During the free days: the shop opens for everyone, and only the owner sees the time left.
  await colleague.goto('/dashboard');
  await expect(colleague).toHaveURL(/\/dashboard$/);
  await expect(colleague.getByRole('complementary', { name: 'اشتراكك' })).toHaveCount(0);
  await expect(owner.page.getByRole('complementary', { name: 'اشتراكك' })).toContainText(/المتبقي من تجربتك المجانية: (يومان|3 أيام)/);

  // Over: every page of the shop, and its files, go to the subscription page (decision 294).
  await endFreeDays(owner.shopId);
  await owner.page.reload();
  await expect(owner.page).toHaveURL(/\/subscribe$/);
  await expect(owner.page.getByRole('heading', { level: 1 })).toHaveText('الاشتراك');
  await expect(owner.page.getByText('محلك مقفل')).toBeVisible();
  await expect(owner.page.getByText(LOCKED)).toBeVisible();
  await expect(owner.page.getByRole('heading', { level: 2, name: 'طريقة الاشتراك' })).toBeVisible();
  await expect(owner.page.getByRole('link', { name: 'العودة إلى المحل' })).toHaveCount(0);
  await expectNoSidewaysScroll(owner.page);
  for (const path of ['/customers', '/orders/new', '/settings/shop', '/account', '/welcome']) {
    await owner.page.goto(path);
    await expect(owner.page, path).toHaveURL(/\/subscribe$/);
  }
  expect((await owner.page.request.get('/api/shop/logo')).status()).toBe(404);
  // The rest of the team is told that only the owner subscribes.
  await colleague.reload();
  await expect(colleague).toHaveURL(/\/subscribe$/);
  await expect(colleague.getByText(ONLY_THE_OWNER)).toBeVisible();
  await expect(colleague.getByRole('heading', { level: 2, name: 'طريقة الاشتراك' })).toHaveCount(0);
  await expectNoSidewaysScroll(colleague);
  // In English too.
  await owner.page.getByRole('button', { name: 'English' }).click();
  await expect(owner.page.getByRole('heading', { level: 1 })).toHaveText('Subscription');
  await expect(owner.page.getByText('Your shop is locked')).toBeVisible();
  await expect(owner.page.getByRole('heading', { level: 2, name: 'How to subscribe' })).toBeVisible();
  await expectNoSidewaysScroll(owner.page);
  await owner.page.getByRole('button', { name: 'العربية' }).click();
  await expect(owner.page.getByRole('heading', { level: 1 })).toHaveText('الاشتراك');

  // Khayt's team, in the console: the shop's subscription says it is locked.
  await signInAsAdmin(page.context(), baseURL, info);
  await page.goto(`/admin/shops/${owner.shopId}`);
  const plan = page.getByRole('region', { name: 'الاشتراك' });
  await expect(plan.getByText('مقفل', { exact: true })).toBeVisible();
  await expect(plan.getByText('لم يدفع بعد')).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Free days: a number from 1 to 30 (typed on an Arabic keyboard too), counted from now as they're over.
  const days = plan.getByRole('region', { name: 'إضافة أيام مجانية' });
  await days.getByLabel('عدد الأيام').fill('٤٠');
  await days.getByRole('button', { name: 'أضف الأيام' }).click();
  await expect(days.getByText('اكتب عدد أيام من 1 إلى 30.')).toBeVisible();
  await days.getByLabel('عدد الأيام').fill('٥');
  await days.getByRole('button', { name: 'أضف الأيام' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'أُضيفت الأيام المجانية، والمحل مفتوح حتى تنتهي.' })).toBeVisible();
  await expect(plan.getByText('تجربة مجانية', { exact: true })).toBeVisible();
  await owner.page.goto('/dashboard');
  await expect(owner.page).toHaveURL(/\/dashboard$/);
  await expect(owner.page.getByRole('complementary', { name: 'اشتراكك' })).toContainText('المتبقي من تجربتك المجانية: 4 أيام');
  await colleague.goto('/dashboard');
  await expect(colleague).toHaveURL(/\/dashboard$/);

  // The transfer arrived: a month, which follows on from the free days.
  const pay = plan.getByRole('region', { name: 'تأكيد دفعة' });
  await pay.getByRole('button', { name: 'أكّد الدفع' }).click();
  await expect(pay.getByText('اختر شهراً أو سنة.')).toBeVisible();
  await pay.getByRole('radio', { name: /^شهر/ }).check();
  await pay.getByLabel('مرجع التحويل (اختياري)').fill('TRX 20261221');
  await pay.getByRole('button', { name: 'أكّد الدفع' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّل الدفع، والمحل مفتوح حتى نهاية المدة المدفوعة.' })).toBeVisible();
  await expect(plan.getByText('مشترك', { exact: true })).toBeVisible();
  await expect(plan.getByText('لم يدفع بعد')).toHaveCount(0);
  // No free days while paid time runs.
  await expect(days.getByText('للمحل مدة مدفوعة سارية، وتُضاف الأيام المجانية بعد انتهائها.')).toBeVisible();
  await expect(days.getByLabel('عدد الأيام')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  // Khayt's record, newest first.
  const record = page.getByRole('list', { name: 'ما فعله فريق خيط بهذا المحل' }).getByRole('listitem');
  await expect(record).toHaveCount(2);
  await expect(record.nth(0)).toContainText(`سجّل دفعة من ${owner.shopName}`);
  await expect(record.nth(0)).toContainText(/شهر حتى /);
  await expect(record.nth(0)).toContainText('المرجع: TRX 20261221');
  await expect(record.nth(1)).toContainText(`أضاف أياماً مجانية إلى ${owner.shopName}`);
  await expect(record.nth(1)).toContainText(/5 أيام، حتى /);

  // The owner: subscribed, with nothing to say above the pages until the last 7 days.
  await owner.page.goto('/subscribe');
  await expect(owner.page.getByText('مشترك', { exact: true })).toBeVisible();
  await expect(owner.page.getByText(/^اشتراكك سارٍ حتى /)).toBeVisible();
  await expect(owner.page.getByText('محلك مقفل')).toHaveCount(0);
  await expectNoSidewaysScroll(owner.page);
  await owner.page.getByRole('link', { name: 'العودة إلى المحل' }).click();
  await expect(owner.page).toHaveURL(/\/dashboard$/);
  await expect(owner.page.getByRole('complementary', { name: 'اشتراكك' })).toHaveCount(0);
  await theirs.close();
  await colleagues.close();
});

test('the prices, the bank account and the contact typed in the console are what a locked shop sees', async ({ page, browser, baseURL, csp, isMobile }, info) => {
  // The details are one row for all of Khayt: one browser changes them, and looks at the shop's page on a phone too.
  test.skip(isMobile, 'run once: the computer project also opens the shop on a phone');
  const before = await asOwner(async (c) => (await c.query<Record<string, unknown>>('SELECT * FROM subscription_settings')).rows[0]);
  try {
    // A locked shop, before anything is typed: it is asked to write, nothing is made up.
    await asOwner((c) => c.query('DELETE FROM subscription_settings'));
    const theirs = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    csp.watch(theirs);
    const owner = await newOwner(theirs, info);
    await endFreeDays(owner.shopId);
    await owner.page.goto('/subscribe');
    await expect(owner.page.getByText('راسلنا لمعرفة السعر.')).toBeVisible();
    await expect(owner.page.getByText('راسلنا ونرسل لك الحساب البنكي.')).toBeVisible();

    await signInAsAdmin(page.context(), baseURL, info);
    await page.goto('/admin');
    await page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name: 'الاشتراك', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/subscription$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('الاشتراك');
    await expectNoSidewaysScroll(page);

    // Every field is optional: what is left empty doesn't show.
    const field = (name: string) => page.getByRole('textbox', { name: `${name} (اختياري)` });
    // What can't be right is refused, field by field, and what was typed comes back.
    await field('شهر').fill('0');
    await field('رقم الآيبان').fill('SA12 3456');
    await field('البريد الإلكتروني').fill('billing@');
    await field('رقم واتساب').fill('12345');
    await page.getByRole('button', { name: 'احفظ' }).click();
    await expect(page.getByText('اكتب سعراً بالريال أكبر من صفر، أو اتركه فارغاً.')).toBeVisible();
    await expect(page.getByText('اكتب رقم آيبان سعودياً: SA ثم 22 رقماً.')).toBeVisible();
    await expect(page.getByText('اكتب بريداً إلكترونياً، أو اتركه فارغاً.')).toBeVisible();
    await expect(page.getByText('اكتب رقم جوال سعودياً، أو اتركه فارغاً.')).toBeVisible();
    await expect(field('رقم الآيبان')).toHaveValue('SA12 3456');

    // Typed as people type them: Arabic digits, small letters, spaces.
    await field('شهر').fill('٩٩');
    await field('سنة').fill('990');
    await field('البنك').fill('مصرف الراجحي');
    await field('اسم صاحب الحساب').fill('شركة خيط');
    await field('رقم الآيبان').fill('sa03 8000 0000 6080 1016 7519');
    await field('البريد الإلكتروني').fill('Billing@Example.com');
    await field('رقم واتساب').fill('٠٥٠٩٠٠٠٠٠١');
    await page.getByRole('button', { name: 'احفظ' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'حُفظت بيانات الاشتراك، وتراها المحلات في صفحة اشتراكها.' })).toBeVisible();
    await expect(field('شهر')).toHaveValue('99');
    await expect(field('رقم الآيبان')).toHaveValue('SA03 8000 0000 6080 1016 7519');
    await expect(field('البريد الإلكتروني')).toHaveValue('billing@example.com');
    await expect(field('رقم واتساب')).toHaveValue('050 900 0001');
    await expect(page.getByText(/^آخر تعديل في /)).toBeVisible();
    await expectNoSidewaysScroll(page);
    await page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name: 'السجل', exact: true }).click();
    await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'غيّر بيانات الاشتراك' }).first()).toBeVisible();

    // The locked shop's page: the prices with the year's saving, the account to copy, where the receipt goes.
    await owner.page.reload();
    const steps = owner.page.getByRole('region', { name: 'طريقة الاشتراك' });
    await expect(steps.getByText('99 ر.س', { exact: true })).toBeVisible();
    await expect(steps.getByText('990 ر.س', { exact: true })).toBeVisible();
    await expect(steps.getByText('وفّر 198 ر.س')).toBeVisible();
    await expect(steps.getByText('مصرف الراجحي')).toBeVisible();
    await expect(steps.getByText('شركة خيط')).toBeVisible();
    await expect(steps.getByText('SA03 8000 0000 6080 1016 7519')).toBeVisible();
    await steps.getByRole('button', { name: 'نسخ' }).click();
    await expect(steps.getByRole('button', { name: 'نُسخ' })).toBeVisible();
    expect(await owner.page.evaluate(() => navigator.clipboard.readText())).toBe('SA0380000000608010167519');
    const shop = encodeURIComponent(owner.shopName);
    await expect(steps.getByRole('link', { name: 'أرسل الإيصال بالبريد' })).toHaveAttribute('href', new RegExp(`^mailto:billing@example\\.com\\?subject=.*${shop}`));
    await expect(steps.getByRole('link', { name: 'أرسله عبر واتساب' })).toHaveAttribute('href', new RegExp(`^https://wa\\.me/966509000001\\?text=.*${shop}`));
    await expect(owner.page.getByRole('link', { name: 'تواصل معنا' })).toHaveAttribute('href', /^mailto:billing@example\.com\?subject=/);
    await expectNoSidewaysScroll(owner.page);
    await owner.page.getByRole('button', { name: 'English' }).click();
    const english = owner.page.getByRole('region', { name: 'How to subscribe' });
    await expect(english.getByText('SAR 99', { exact: true })).toBeVisible();
    await expect(english.getByText('Save SAR 198')).toBeVisible();
    await expectNoSidewaysScroll(owner.page);
    await owner.page.getByRole('button', { name: 'العربية' }).click();
    await expect(steps.getByText('99 ر.س', { exact: true })).toBeVisible();

    // The same page on the owner's phone: the steps under the ticket, nothing wider than the screen.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    csp.watch(phone);
    await phone.addCookies(await theirs.cookies());
    const small = await phone.newPage();
    await small.goto('/subscribe');
    await expect(small.getByText('محلك مقفل')).toBeVisible();
    await small.getByRole('link', { name: 'طريقة الاشتراك' }).click();
    await expect(small.getByRole('heading', { level: 2, name: 'طريقة الاشتراك' })).toBeInViewport();
    await expect(small.getByText('SA03 8000 0000 6080 1016 7519')).toBeVisible();
    await expectNoSidewaysScroll(small);
    await phone.close();
    await theirs.close();
  } finally {
    // The details as they were before this test.
    await asOwner(async (c) => {
      await c.query('DELETE FROM subscription_settings');
      if (before) {
        const columns = Object.keys(before);
        await c.query(
          `INSERT INTO subscription_settings (${columns.join(', ')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
          columns.map((column) => before[column]),
        );
      }
    });
  }
});
