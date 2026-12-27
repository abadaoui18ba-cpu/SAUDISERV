/**
 * The free trial and the subscription (decisions 293 to 303 and 312 to 324), through the real
 * screens: a new shop's free days end and the shop locks for its whole team (the owner is shown how
 * to subscribe, the rest of the team that only the owner can); Khayt's team adds free days, then
 * confirms the payment the transfer brought, on a plan, in the console, and the shop opens again;
 * and a flexible plan, the bank account and the contact typed in the console are what a locked
 * shop sees, whose owner chooses the plan, which then holds the shop to what it covers; a new
 * shop's owner finds the contact on the dashboard (decision 378); and the guide's film, whose link is
 * typed beside them (decisions 509 to 512), shows to everyone from then on. In Arabic and English, on a
 * computer and a 390 px phone.
 */
import type { Browser, BrowserContext, Page, TestInfo } from '@playwright/test';
import { clock, GUIDE_CHAPTERS } from '../src/domain/guide';
import { asOwner, testEmail } from './support/db';
import { expectNoSidewaysScroll, signInAsAdmin, signInAsColleague, signUpWithEmailAccount } from './support/flows';
import { expect, test } from './support/test';

const LOCKED = 'انتهت أيامك المجانية. عملاؤك ومقاساتهم وطلباتك محفوظة. اشترك لتفتح المحل من جديد.';
const ASK_KHAYT = 'تحتاج مساعدة أو معلومات أكثر؟ راسلنا مباشرة.';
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

interface PlanRow {
  month: number;
  year: number;
  pointsOfSale?: number;
  workshops?: number;
  extraPointOfSale?: { month: number; year: number };
}

/**
 * A plan made directly, in halalas: the console offers it, and shops don't see it unless they are
 * on it (it isn't shown), so it changes no other test's subscription page. Its English name starts
 * with "e2e ", so a later run removes it (global-setup.ts).
 */
async function newPlan(nameAr: string, plan: PlanRow): Promise<string> {
  const id = await asOwner(async (c) => {
    const { rows } = await c.query<{ id: string }>(
      `INSERT INTO packs (id, name_ar, name_en, month_price, year_price, points_of_sale, workshops, extra_point_of_sale_month, extra_point_of_sale_year, shown)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, false) RETURNING id`,
      [
        nameAr,
        `e2e ${nameAr}`,
        plan.month,
        plan.year,
        plan.pointsOfSale ?? null,
        plan.workshops ?? null,
        plan.extraPointOfSale?.month ?? null,
        plan.extraPointOfSale?.year ?? null,
      ],
    );
    return rows[0]?.id;
  });
  if (!id) throw new Error('No plan made');
  return id;
}

/** A second showroom, opened during the free days: a flexible plan prices the points of sale a shop has open (decision 315). */
async function openSecondShowroom(shopId: string): Promise<void> {
  await asOwner((c) =>
    c.query(`INSERT INTO branches (id, tenant_id, name_ar, kind, sort_order, updated_at) VALUES (gen_random_uuid(), $1, 'معرض العليا', 'showroom', 2, now())`, [shopId]),
  );
}

/** The shop's 7 free days ended a minute ago: a browser test can't wait for them. */
async function endFreeDays(shopId: string): Promise<void> {
  await asOwner((c) =>
    c.query(`UPDATE tenants SET trial_starts_at = now() - interval '7 days 1 minute', trial_ends_at = now() - interval '1 minute' WHERE id = $1`, [shopId]),
  );
}

/**
 * The guide (decisions 509 to 512): once its film's link is typed in the console, beside the bank account and
 * the contact, everyone finds the film: visitors, and a shop's team on the page they are on. Part of the test
 * below, which alone changes these settings.
 */
async function followTheGuide({
  page,
  browser,
  baseURL,
  csp,
  info,
  shopId,
  phone,
  small,
}: {
  /** Khayt's admin, signed in */
  page: Page;
  browser: Browser;
  baseURL: string | undefined;
  csp: { watch: (context: BrowserContext) => void };
  info: TestInfo;
  shopId: string;
  /** The shop's owner on their phone, and its page */
  phone: BrowserContext;
  small: Page;
}): Promise<void> {
  const field = (name: string) => page.getByRole('textbox', { name: `${name} (اختياري)` });
  // No trace of it before its film's link is in the console.
  const anyone = await browser.newContext();
  csp.watch(anyone);
  const visitor = await anyone.newPage();
  for (const address of ['/guide', '/en/guide']) expect((await visitor.goto(address))?.status(), address).toBe(404);
  // The English address made English this browser's language: back to one that never came.
  await anyone.clearCookies();
  await visitor.goto('/');
  await expect(visitor.getByRole('link', { name: 'شاهد كيف يعمل خيط' })).toHaveCount(0);
  await visitor.goto('/sign-up');
  await expect(visitor.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'شاهد كيف تنشئ حسابك' })).toHaveCount(0);
  expect(await (await visitor.request.get('/sitemap.xml')).text()).not.toContain('/guide<');
  // A link that isn't YouTube's is refused; the one its page gives is kept, beside the rest.
  await page.goto('/admin/subscription');
  await field('رابط الفيديو في يوتيوب').fill('https://example.com/film');
  await page.getByRole('button', { name: 'احفظ', exact: true }).click();
  await expect(page.getByText('الصق رابط الفيديو من يوتيوب، أو اتركه فارغاً.')).toBeVisible();
  await expect(field('رابط الفيديو في يوتيوب')).toHaveValue('https://example.com/film');
  await field('رابط الفيديو في يوتيوب').fill('https://www.youtube.com/watch?v=e2e_film_01&feature=share');
  await page.getByRole('button', { name: 'احفظ', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'حُفظت بيانات الاشتراك' })).toBeVisible();
  await expect(field('رابط الفيديو في يوتيوب')).toHaveValue('https://youtu.be/e2e_film_01');
  await expect(field('رقم واتساب')).toHaveValue('050 900 0001');
  await expectNoSidewaysScroll(page);

  // YouTube is stood in for: what each page asks of it, and when.
  const asked: string[] = [];
  const film = async (context: BrowserContext) => {
    await context.route(/youtube|ytimg|google/, async (route) => {
      asked.push(route.request().url());
      await route.fulfill({ contentType: 'text/html', body: '<title>film</title>' });
    });
  };
  const startOf = (key: string) => String(GUIDE_CHAPTERS.find((c) => c.key === key)!.at);
  const played = () => asked.map((address) => new URL(address)).map((u) => [u.host, u.pathname, u.searchParams.get('start'), u.searchParams.get('hl')]);
  await film(anyone);
  // On the landing page, a press away from the top; nothing is asked of YouTube before somebody plays it (decision 511).
  await visitor.goto('/');
  await expect(visitor.getByRole('link', { name: 'شاهد كيف يعمل خيط' })).toHaveAttribute('href', '#guide');
  await visitor.getByRole('link', { name: 'شاهد كيف يعمل خيط' }).click();
  const start = visitor.getByRole('button', { name: 'شغّل الفيديو: البداية' });
  await expect(start).toBeInViewport();
  expect(asked).toEqual([]);
  await start.click();
  await expect(visitor.getByTitle('شرح خيط بالفيديو')).toBeVisible();
  await expect.poll(played).toEqual([['www.youtube-nocookie.com', '/embed/e2e_film_01', '0', 'ar']]);
  await expectNoSidewaysScroll(visitor);
  // Its own page, for anyone, in each language: every chapter with its time, and one to open at.
  asked.length = 0;
  await visitor.goto('/sign-up');
  await visitor.getByRole('link', { name: 'شاهد كيف تنشئ حسابك' }).click();
  await expect(visitor).toHaveURL(/\/guide\?c=account$/);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('شرح خيط بالفيديو');
  await expect(visitor.getByRole('listitem')).toHaveCount(GUIDE_CHAPTERS.length);
  await expect(visitor.getByRole('listitem').filter({ hasText: 'المخزون' })).toContainText(clock(Number(startOf('stock'))));
  await visitor.getByRole('button', { name: 'شغّل الفيديو: إنشاء الحساب' }).first().click();
  await visitor.getByRole('listitem').getByRole('button', { name: 'شغّل الفيديو: المخزون' }).click();
  await expect.poll(played).toEqual([
    ['www.youtube-nocookie.com', '/embed/e2e_film_01', startOf('account'), 'ar'],
    ['www.youtube-nocookie.com', '/embed/e2e_film_01', startOf('stock'), 'ar'],
  ]);
  await expect(visitor.getByRole('link', { name: 'افتحه في يوتيوب' })).toHaveAttribute('href', `https://youtu.be/e2e_film_01?t=${startOf('stock')}`);
  await visitor.getByRole('button', { name: 'English' }).click();
  await expect(visitor).toHaveURL(/\/en\/guide$/);
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('Khayt on video');
  await expect(visitor.getByRole('button', { name: 'Play the video: Stock' })).toBeVisible();
  expect(await (await visitor.request.get('/sitemap.xml')).text()).toContain('/en/guide<');
  await visitor.goto('/privacy');
  await expect(visitor.getByText(/nothing is asked of YouTube until you play it/)).toBeVisible();
  await anyone.close();

  // Inside a shop, Help is in the bar above every page: the page's own chapter, playing over it, and for the owner Khayt's WhatsApp (decision 512).
  await asOwner((c) => c.query(`UPDATE tenants SET trial_ends_at = now() + interval '3 days' WHERE id = $1`, [shopId]));
  asked.length = 0;
  await film(phone);
  await small.goto('/customers');
  const help = small.getByRole('banner').getByRole('button', { name: 'مساعدة' });
  await help.click();
  await expect(small.getByRole('link', { name: 'اسأل فريق خيط على واتساب' })).toHaveAttribute('href', /^https:\/\/wa\.me\/966509000001\?text=/);
  await expectNoSidewaysScroll(small);
  await small.keyboard.press('Escape');
  await expect(small.getByRole('link', { name: 'اسأل فريق خيط على واتساب' })).toHaveCount(0);
  await expect(help).toBeFocused();
  await help.click();
  expect(asked).toEqual([]);
  await small.getByRole('button', { name: /شرح هذه الصفحة بالفيديو.*العميل والمقاسات/ }).click();
  const shown = small.getByRole('dialog', { name: 'شرح خيط بالفيديو' });
  await expect(shown).toBeVisible();
  await expect.poll(played).toEqual([['www.youtube-nocookie.com', '/embed/e2e_film_01', startOf('customers'), 'ar']]);
  await expectNoSidewaysScroll(small);
  await shown.getByRole('button', { name: 'إغلاق الفيديو' }).click();
  await expect(shown).toHaveCount(0);
  await small.goto('/more');
  await expect(small.getByRole('main').getByRole('link', { name: 'شرح خيط بالفيديو' })).toHaveAttribute('href', '/guide');
  await small.goto('/welcome');
  await expect(small.getByRole('link', { name: 'شاهد كيف تجهّز محلك' })).toHaveAttribute('href', '/guide?c=shop');
  // The front desk has the film too, and not the owner's way to Khayt's team.
  const desk = await browser.newContext();
  csp.watch(desk);
  await signInAsColleague(desk, baseURL, info, shopId, { name: 'هند', role: 'reception' });
  const theirDesk = await desk.newPage();
  await theirDesk.goto('/orders');
  await theirDesk.getByRole('banner').getByRole('button', { name: 'مساعدة' }).click();
  await expect(theirDesk.getByRole('button', { name: /شرح هذه الصفحة بالفيديو.*الطلب والعربون/ })).toBeVisible();
  await expect(theirDesk.getByRole('link', { name: 'اسأل فريق خيط على واتساب' })).toHaveCount(0);
  await desk.close();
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
  await signInAsColleague(colleagues, baseURL, info, owner.shopId, { name: 'ريم', role: 'reception' });
  const colleague = await colleagues.newPage();

  // During the free days: the shop opens for everyone, and only the owner sees the time left.
  await colleague.goto('/dashboard');
  await expect(colleague).toHaveURL(/\/dashboard$/);
  await expect(colleague.getByRole('complementary', { name: 'اشتراكك' })).toHaveCount(0);
  await expect(owner.page.getByRole('complementary', { name: 'اشتراكك' })).toContainText('المتبقي من تجربتك المجانية: 7 أيام');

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
  for (const path of ['/customers', '/orders/new', '/settings/shop', '/more', '/welcome']) {
    await owner.page.goto(path);
    await expect(owner.page, path).toHaveURL(/\/subscribe$/);
  }
  expect((await owner.page.request.get('/api/shop/logo')).status()).toBe(404);
  // The account is the person's: it opens, its password can be changed, and it leads back (decision 365).
  await owner.page.getByRole('link', { name: 'حسابي' }).click();
  await expect(owner.page).toHaveURL(/\/account$/);
  await expect(owner.page.getByRole('heading', { level: 1 })).toHaveText('حسابي');
  await expect(owner.page.getByRole('navigation', { name: 'أقسام التطبيق' })).toHaveCount(0);
  await expect(owner.page.getByText('مقفل', { exact: true })).toBeVisible();
  const newPassword = `مخمل-${info.workerIndex}-kh2027`;
  await owner.page.getByLabel('كلمة المرور الحالية').fill(owner.account.password);
  await owner.page.getByLabel('كلمة المرور الجديدة').fill(newPassword);
  await owner.page.getByRole('button', { name: 'غيّر كلمة المرور' }).click();
  await expect(owner.page.getByText('غُيّرت كلمة المرور، وسُجّل الخروج من الأجهزة الأخرى.')).toBeVisible();
  await expectNoSidewaysScroll(owner.page);
  await owner.page.getByRole('link', { name: 'رجوع' }).click();
  await expect(owner.page).toHaveURL(/\/subscribe$/);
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
  await expect(owner.page.getByRole('complementary', { name: 'اشتراكك' })).toContainText('المتبقي من تجربتك المجانية: 5 أيام');
  await colleague.goto('/dashboard');
  await expect(colleague).toHaveURL(/\/dashboard$/);

  // The transfer arrived: a month on a plan, which follows on from the free days.
  const planName = `باقة ${owner.account.email.slice(4, 16)}`;
  await newPlan(planName, { month: 4_900, year: 49_000 });
  await page.reload();
  const pay = plan.getByRole('region', { name: 'تأكيد دفعة' });
  await pay.getByRole('radio', { name: planName }).check();
  await expect(pay.getByText('يدفع هذا المحل 49 ر.س شهرياً · 490 ر.س سنوياً.')).toBeVisible();
  await pay.getByRole('button', { name: 'أكّد الدفع' }).click();
  await expect(pay.getByText('اختر شهراً أو سنة.')).toBeVisible();
  await pay.getByRole('radio', { name: /^شهر/ }).check();
  const reference = `TRX ${Date.now()}${info.workerIndex}`;
  await pay.getByLabel('مرجع التحويل (اختياري)').fill(reference);
  await pay.getByRole('button', { name: 'أكّد الدفع' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّل الدفع: المحل على باقته، ومفتوح حتى نهاية المدة المدفوعة.' })).toBeVisible();
  await expect(plan.getByText('مشترك', { exact: true })).toBeVisible();
  await expect(plan.getByText('لم يدفع بعد')).toHaveCount(0);
  await expect(plan.getByRole('link', { name: planName })).toBeVisible();
  // No free days while paid time runs.
  await expect(days.getByText('للمحل مدة مدفوعة سارية، وتُضاف الأيام المجانية بعد انتهائها.')).toBeVisible();
  await expect(days.getByLabel('عدد الأيام')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  // Khayt's record, newest first.
  const record = page.getByRole('list', { name: 'ما فعله فريق خيط بهذا المحل' }).getByRole('listitem');
  await expect(record).toHaveCount(2);
  await expect(record.nth(0)).toContainText(`سجّل دفعة من ${owner.shopName}`);
  await expect(record.nth(0)).toContainText(/شهر حتى /);
  await expect(record.nth(0)).toContainText(`المرجع: ${reference}`);
  await expect(record.nth(0)).toContainText(`الباقة: ${planName}`);
  await expect(record.nth(0)).toContainText('السعر وقتها: 49 ر.س');
  await expect(record.nth(1)).toContainText(`أضاف أياماً مجانية إلى ${owner.shopName}`);
  await expect(record.nth(1)).toContainText(/5 أيام، حتى /);

  // The same transfer again, typed otherwise, is noticed: it is recorded only once said to be another one (decision 367).
  await pay.getByRole('radio', { name: planName }).check();
  await pay.getByRole('radio', { name: /^شهر/ }).check();
  await pay.getByLabel('مرجع التحويل (اختياري)').fill(reference.toLowerCase().replace(' ', '-'));
  await pay.getByRole('button', { name: 'أكّد الدفع' }).click();
  await expect(pay.getByText(/^هذا المرجع في سجل خيط من قبل لهذا المحل، في .+ بمبلغ 49 ر\.س\./)).toBeVisible();
  await expect(record).toHaveCount(2);
  await expectNoSidewaysScroll(page);
  await pay.getByRole('checkbox', { name: 'إنه تحويل آخر بالمرجع نفسه' }).check();
  await pay.getByRole('button', { name: 'أكّد الدفع' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّل الدفع: المحل على باقته، ومفتوح حتى نهاية المدة المدفوعة.' })).toBeVisible();
  await expect(record).toHaveCount(3);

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

test('a plan, the bank account and the contact typed in the console are what a locked shop sees, priced for the shop as it is', async ({
  page,
  browser,
  baseURL,
  csp,
  isMobile,
}, info) => {
  // The bank account, the contact and the guide's film are one row for all of Khayt: one browser changes them, and looks at the shop's page on a phone too.
  test.skip(isMobile, 'run once: the computer project also opens the shop on a phone');
  // It follows the settings everywhere they show: longer than most.
  test.setTimeout(90_000);
  const before = await asOwner(async (c) => (await c.query<Record<string, unknown>>('SELECT * FROM subscription_settings')).rows[0]);
  try {
    // A locked shop, before anything is typed: it is told that the account isn't there yet. Nothing is made up,
    // and it isn't asked to write when there is nowhere to write to (decision 364).
    await asOwner((c) => c.query('DELETE FROM subscription_settings'));
    const theirs = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    csp.watch(theirs);
    const owner = await newOwner(theirs, info);
    await owner.page.reload();
    await expect(owner.page.getByRole('heading', { level: 2, name: 'ابدأ من هنا' })).toBeVisible();
    await expect(owner.page.getByRole('region', { name: ASK_KHAYT })).toHaveCount(0);
    await expect(owner.page.getByRole('link', { name: 'مساعدة' })).toHaveCount(0);
    await openSecondShowroom(owner.shopId);
    await endFreeDays(owner.shopId);
    await owner.page.goto('/subscribe');
    await expect(owner.page.getByText(/الحساب البنكي (غير موجود )?هنا بعد/)).toBeVisible();
    await expect(owner.page.getByRole('main').getByText(/راسلنا/)).toHaveCount(0);

    // The console's first page says what is missing, and where to add it (decision 366).
    await signInAsAdmin(page.context(), baseURL, info);
    await page.goto('/admin');
    const sections = page.getByRole('navigation', { name: 'أقسام الإدارة' });
    const needs = page.getByRole('region', { name: 'ما بقي تجهيزه' });
    await expect(needs.getByRole('heading', { level: 3 }).filter({ hasText: /^(كيف يصلون إليك|حسابك البنكي)$/ })).toHaveCount(2);
    await expectNoSidewaysScroll(page);
    await needs.getByRole('link', { name: 'أضف الحساب البنكي' }).click();
    await expect(page).toHaveURL(/\/admin\/subscription#details$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('الاشتراك');
    await expectNoSidewaysScroll(page);

    // A new plan, flexible: one workshop, and points of sale as the shop needs, one included and each other one paid for.
    await page.getByRole('link', { name: 'باقة جديدة' }).click();
    await expect(page).toHaveURL(/\/admin\/subscription\/plans\/new$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('باقة جديدة');
    const field = (name: string) => page.getByRole('textbox', { name: `${name} (اختياري)` });
    // What can't be right is refused, field by field, and what was typed comes back.
    await field('شهر').fill('0');
    await field('كل نقطة بيع إضافية، شهرياً').fill('39');
    // The sections it gives: the stock; e-invoicing is in every plan.
    await page.getByRole('checkbox', { name: 'المخزون' }).check();
    await page.getByRole('button', { name: 'أنشئ الباقة' }).click();
    await expect(page.getByText('اكتب الاسم بالعربية.')).toBeVisible();
    await expect(page.getByText('سعر بالريال أكبر من صفر، أو اتركه فارغاً.')).toBeVisible();
    await expect(page.getByText('اكتب العدد المشمول أولاً: الإضافة فوقه.')).toBeVisible();
    await expect(field('كل نقطة بيع إضافية، شهرياً')).toHaveValue('39');
    await expect(page.getByRole('checkbox', { name: 'المخزون' })).toBeChecked();
    await expectNoSidewaysScroll(page);
    // Typed as people type them: Arabic digits too. What is left empty has no limit.
    const planName = `المرنة ${owner.account.email.slice(4, 16)}`;
    await page.getByRole('textbox', { name: 'الاسم بالعربية' }).fill(planName);
    await field('الاسم بالإنجليزية').fill(`e2e Flexible ${owner.account.email.slice(4, 16)}`);
    await field('لمن هي، بالعربية').fill('ورشة واحدة وعدة نقاط بيع');
    await field('شهر').fill('١٤٩');
    await field('سنة').fill('1490');
    await field('نقاط البيع').fill('1');
    await field('الورش').fill('1');
    await field('عدد الفريق').fill('10');
    await field('كل نقطة بيع إضافية، سنوياً').fill('390');
    await page.getByRole('button', { name: 'أنشئ الباقة' }).click();
    await expect(page).toHaveURL(/\/admin\/subscription\/plans\/[0-9a-f-]{36}\?done=planSaved$/);
    await expect(page.getByRole('status').filter({ hasText: 'حُفظت الباقة.' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(planName);
    await expect(page.getByText('مرنة', { exact: true })).toBeVisible();
    await expect(field('شهر')).toHaveValue('149');
    await expect(field('أجهزة الورشة')).toHaveValue('');
    await expect(page.getByRole('checkbox', { name: 'المخزون' })).toBeChecked();
    const planPage = page.url();
    await expectNoSidewaysScroll(page);
    // The list of plans says what it covers.
    await sections.getByRole('link', { name: 'الاشتراك', exact: true }).click();
    const row = page.getByRole('row').filter({ hasText: planName });
    await expect(row).toContainText('تشمل نقطة بيع واحدة، وكل نقطة بيع إضافية بـ39 ر.س شهرياً أو 390 ر.س سنوياً');
    await expect(row).toContainText('ورشة واحدة');
    await expect(row).toContainText('10 أشخاص في الفريق');
    await expect(row).toContainText('أجهزة ورشة بلا حد');
    await expect(row).toContainText('الأقسام: المخزون');
    await expect(row).toContainText('1,490 ر.س سنوياً');

    // The bank account and the contact: every field is optional, what is left empty doesn't show.
    await field('رقم الآيبان').fill('SA12 3456');
    await field('البريد الإلكتروني').fill('billing@');
    await field('رقم واتساب').fill('12345');
    await page.getByRole('button', { name: 'احفظ', exact: true }).click();
    await expect(page.getByText('اكتب رقم آيبان سعودياً: SA ثم 22 رقماً.')).toBeVisible();
    await expect(page.getByText('اكتب بريداً إلكترونياً، أو اتركه فارغاً.')).toBeVisible();
    await expect(page.getByText('اكتب رقم جوال سعودياً، أو اتركه فارغاً.')).toBeVisible();
    await expect(field('رقم الآيبان')).toHaveValue('SA12 3456');
    await field('البنك').fill('مصرف الراجحي');
    await field('اسم صاحب الحساب').fill('شركة خيط');
    await field('رقم الآيبان').fill('sa03 8000 0000 6080 1016 7519');
    await field('البريد الإلكتروني').fill('Billing@Example.com');
    await field('رقم واتساب').fill('٠٥٠٩٠٠٠٠٠١');
    await page.getByRole('button', { name: 'احفظ', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: 'حُفظت بيانات الاشتراك، وتراها المحلات في صفحة اشتراكها.' })).toBeVisible();
    await expect(field('رقم الآيبان')).toHaveValue('SA03 8000 0000 6080 1016 7519');
    await expect(field('البريد الإلكتروني')).toHaveValue('billing@example.com');
    await expect(field('رقم واتساب')).toHaveValue('050 900 0001');
    await expect(page.getByText(/^آخر تعديل في /)).toBeVisible();
    await expectNoSidewaysScroll(page);
    await sections.getByRole('link', { name: 'السجل', exact: true }).click();
    await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: `أنشأ باقة ${planName}` })).toBeVisible();
    await expect(page.getByRole('main').getByRole('listitem').filter({ hasText: 'غيّر بيانات الاشتراك' }).first()).toBeVisible();

    // A visitor with a question finds the same contact on the landing page, beside the form and at the foot.
    const visitors = await browser.newContext();
    csp.watch(visitors);
    const visitor = await visitors.newPage();
    await visitor.goto('/');
    const start = visitor.getByRole('region', { name: 'شغّل محلك على خيط، 7 أيام مجاناً.' });
    await expect(start.getByText('عندك سؤال قبل أن تبدأ؟')).toBeAttached();
    await expect(start.getByRole('link', { name: 'واتساب' })).toHaveAttribute('href', /^https:\/\/wa\.me\/966509000001\?text=/);
    await expect(start.getByRole('link', { name: 'البريد الإلكتروني' })).toHaveAttribute('href', /^mailto:billing@example\.com\?subject=/);
    await expect(visitor.getByRole('contentinfo').getByRole('link', { name: 'تواصل معنا' })).toHaveAttribute('href', /^mailto:billing@example\.com/);
    // So does someone who can't sign in, with the address and the number written out.
    await visitor.goto('/sign-in/forgot');
    await expect(visitor.getByRole('link', { name: 'billing@example.com' })).toHaveAttribute('href', /^mailto:billing@example\.com\?subject=/);
    await expect(visitor.getByRole('link', { name: /^واتساب .*050 900 0001/ })).toHaveAttribute('href', /^https:\/\/wa\.me\/966509000001\?text=/);
    await expectNoSidewaysScroll(visitor);
    await visitors.close();
    // A new shop's owner finds both on the dashboard, written out, with the shop's name already in the message, here on a phone.
    const theirPhone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    csp.watch(theirPhone);
    const newcomer = await newOwner(theirPhone, info);
    const askKhayt = newcomer.page.getByRole('region', { name: ASK_KHAYT });
    const chat = askKhayt.getByRole('link', { name: 'واتساب 050 900 0001' });
    await expect(chat).toHaveAttribute('href', /^https:\/\/wa\.me\/966509000001\?text=/);
    const said = (await chat.getAttribute('href')) ?? '';
    expect(decodeURIComponent(said)).toContain(`أنا من ${newcomer.shopName} وعندي سؤال عن خيط.`);
    const letter = askKhayt.getByRole('link', { name: 'billing@example.com' });
    expect(decodeURIComponent((await letter.getAttribute('href')) ?? '')).toBe(`mailto:billing@example.com?subject=سؤال من ${newcomer.shopName}`);
    await expect(chat).toBeInViewport();
    await expect(letter).toBeInViewport();
    await expectNoSidewaysScroll(newcomer.page);
    // The page before it, right after signing up, has them too; and the bar above every page has WhatsApp.
    await newcomer.page.goto('/welcome');
    await expect(newcomer.page.getByText(ASK_KHAYT)).toBeVisible();
    await expect(newcomer.page.getByRole('link', { name: 'واتساب' })).toHaveAttribute('href', said);
    await expect(newcomer.page.getByRole('link', { name: 'البريد الإلكتروني' })).toHaveAttribute('href', /^mailto:billing@example\.com\?subject=/);
    await newcomer.page.goto('/orders');
    await expect(newcomer.page.getByRole('banner').getByRole('link', { name: 'مساعدة: راسل خيط على واتساب' })).toHaveAttribute('href', said);
    await expectNoSidewaysScroll(newcomer.page);
    await newcomer.page.getByRole('button', { name: 'English' }).click();
    const help = newcomer.page.getByRole('banner').getByRole('link', { name: 'Help: write to Khayt on WhatsApp' });
    expect(decodeURIComponent((await help.getAttribute('href')) ?? '')).toContain(`I’m from ${newcomer.shopName} and I have a question about Khayt.`);
    await theirPhone.close();
    // Only the owner: the rest of the team asks the owner.
    const team = await browser.newContext();
    csp.watch(team);
    await signInAsColleague(team, baseURL, info, newcomer.shopId, { name: 'ريم', role: 'reception' });
    const colleague = await team.newPage();
    await colleague.goto('/dashboard');
    await expect(colleague.getByRole('heading', { level: 1 })).toContainText('ريم');
    await expect(colleague.getByRole('region', { name: ASK_KHAYT })).toHaveCount(0);
    await expect(colleague.getByRole('link', { name: 'مساعدة' })).toHaveCount(0);
    await team.close();
    // And whoever works in a shop that Khayt's team paused: the message names the shop.
    await asOwner((c) => c.query('UPDATE tenants SET suspended_at = now() WHERE id = $1', [owner.shopId]));
    await owner.page.goto('/dashboard');
    await expect(owner.page).toHaveURL(/\/sign-in\/shop$/);
    const paused = owner.page.getByRole('link', { name: 'billing@example.com' });
    expect(decodeURIComponent((await paused.getAttribute('href')) ?? '')).toContain(owner.shopName);
    await owner.page.getByRole('link', { name: 'حسابي' }).click();
    await expect(owner.page.getByText('موقوف مؤقتاً', { exact: true })).toBeVisible();
    await owner.page.getByRole('link', { name: 'رجوع' }).click();
    await expect(owner.page).toHaveURL(/\/sign-in\/shop$/);
    await asOwner((c) => c.query('UPDATE tenants SET suspended_at = NULL WHERE id = $1', [owner.shopId]));
    await owner.page.goto('/subscribe');
    // Nothing of it is missing on the console's first page any more.
    await page.goto('/admin');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('نظرة عامة');
    await expect(page.getByRole('heading', { level: 3 }).filter({ hasText: /^(كيف يصلون إليك|حسابك البنكي|باقة بسعر)$/ })).toHaveCount(0);

    // The locked shop's page: the owner chooses the plan, priced for the two points of sale it has open.
    await owner.page.reload();
    const steps = owner.page.getByRole('region', { name: 'طريقة الاشتراك' });
    await steps.getByRole('link', { name: planName }).click();
    await expect(owner.page).toHaveURL(/\/subscribe\?plan=[0-9a-f-]{36}$/);
    await expect(steps.getByRole('link', { name: planName })).toContainText('السعر يشمل ما لديك مفتوحاً: نقطتي بيع.');
    await expect(steps.getByRole('link', { name: planName })).toContainText('الأقسام: المخزون');
    await expect(steps.getByText('188 ر.س', { exact: true })).toBeVisible();
    await expect(steps.getByText('1,880 ر.س', { exact: true })).toBeVisible();
    await expect(steps.getByText('وفّر 376 ر.س')).toBeVisible();
    // The account to copy, and where the receipt goes, with the shop and the plan in the message.
    await expect(steps.getByText('مصرف الراجحي')).toBeVisible();
    await expect(steps.getByText('شركة خيط')).toBeVisible();
    await expect(steps.getByText('SA03 8000 0000 6080 1016 7519')).toBeVisible();
    await steps.getByRole('button', { name: 'نسخ' }).click();
    await expect(steps.getByRole('button', { name: 'نُسخ' })).toBeVisible();
    expect(await owner.page.evaluate(() => navigator.clipboard.readText())).toBe('SA0380000000608010167519');
    const mail = steps.getByRole('link', { name: 'أرسل الإيصال بالبريد' });
    await expect(mail).toHaveAttribute('href', /^mailto:billing@example\.com\?subject=/);
    expect(decodeURIComponent((await mail.getAttribute('href')) ?? '')).toContain(`لمحل ${owner.shopName}، باقة ${planName}.`);
    const whatsapp = steps.getByRole('link', { name: 'أرسله عبر واتساب' });
    await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/966509000001\?text=/);
    expect(decodeURIComponent((await whatsapp.getAttribute('href')) ?? '')).toContain(`باقة ${planName}.`);
    await expect(owner.page.getByRole('link', { name: 'تواصل معنا' })).toHaveAttribute('href', /^mailto:billing@example\.com\?subject=/);
    await expectNoSidewaysScroll(owner.page);
    await owner.page.getByRole('button', { name: 'English' }).click();
    const english = owner.page.getByRole('region', { name: 'How to subscribe' });
    await expect(english.getByText('SAR 188', { exact: true })).toBeVisible();
    await expect(english.getByText('Save SAR 376')).toBeVisible();
    await expect(english.getByRole('link', { name: `e2e Flexible ${owner.account.email.slice(4, 16)}` })).toContainText('The price covers what you have open: 2 points of sale.');
    await expectNoSidewaysScroll(owner.page);
    await owner.page.getByRole('button', { name: 'العربية' }).click();
    await expect(steps.getByText('188 ر.س', { exact: true })).toBeVisible();

    // The shop uses the stock: a plan that doesn't have it says so, here and to Khayt's team.
    await asOwner((c) => c.query(`INSERT INTO tenant_modules (id, tenant_id, module, on_at) VALUES (gen_random_uuid(), $1, 'stock', now())`, [owner.shopId]));
    await page.goto(planPage);
    await page.getByRole('checkbox', { name: 'المخزون' }).uncheck();
    await page.getByRole('button', { name: 'احفظ الباقة' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'حُفظت الباقة.' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'المخزون' })).not.toBeChecked();
    await owner.page.reload();
    await expect(steps.getByRole('link', { name: planName })).toContainText('محلك يستخدم المخزون، وهذا ليس في هذه الباقة. يبقى كل ما سجلته محفوظاً.');
    await page.goto(`/admin/shops/${owner.shopId}`);
    const theirPlan = page.getByRole('region', { name: 'الاشتراك' });
    await expect(theirPlan.getByRole('definition').filter({ hasText: /^المخزون$/ })).toBeVisible();
    await theirPlan.getByRole('region', { name: 'تأكيد دفعة' }).getByRole('radio', { name: planName }).check();
    await expect(theirPlan.getByText('يستخدم المحل المخزون، وهذا ليس في هذه الباقة.')).toBeVisible();

    // The same page on the owner's phone: the steps under the ticket, nothing wider than the screen.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    csp.watch(phone);
    await phone.addCookies(await theirs.cookies());
    const small = await phone.newPage();
    await small.goto(owner.page.url());
    await expect(small.getByText('محلك مقفل')).toBeVisible();
    await small.getByRole('link', { name: 'طريقة الاشتراك' }).click();
    await expect(small.getByRole('heading', { level: 2, name: 'طريقة الاشتراك' })).toBeInViewport();
    await expect(small.getByText('1,880 ر.س', { exact: true })).toBeVisible();
    await expect(small.getByText('SA03 8000 0000 6080 1016 7519')).toBeVisible();
    await expectNoSidewaysScroll(small);

    await followTheGuide({ page, browser, baseURL, csp, info, shopId: owner.shopId, phone, small });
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

test('a flexible plan: Khayt’s team confirms the points of sale the shop pays for, and the shop opens no more than its plan covers', async ({
  page,
  browser,
  baseURL,
  csp,
}, info) => {
  const theirs = await browser.newContext();
  csp.watch(theirs);
  const owner = await newOwner(theirs, info);
  // One workshop, and points of sale as needed: one included, each other one SAR 39 a month or SAR 390 a year.
  const planName = `المرنة ${owner.account.email.slice(4, 16)}`;
  await newPlan(planName, { month: 14_900, year: 149_000, pointsOfSale: 1, workshops: 1, extraPointOfSale: { month: 3_900, year: 39_000 } });
  await openSecondShowroom(owner.shopId);
  await endFreeDays(owner.shopId);

  // The console counts from what the shop has open: two points of sale, one of them on top of the plan.
  await signInAsAdmin(page.context(), baseURL, info);
  await page.goto(`/admin/shops/${owner.shopId}`);
  const plan = page.getByRole('region', { name: 'الاشتراك' });
  const pay = plan.getByRole('region', { name: 'تأكيد دفعة' });
  await pay.getByRole('radio', { name: planName }).check();
  await expect(pay.getByLabel('نقاط البيع')).toHaveValue('2');
  await expect(pay.getByText('نقطة بيع واحدة ضمن الباقة، وكل واحدة إضافية بـ39 ر.س شهرياً أو 390 ر.س سنوياً.')).toBeVisible();
  await expect(pay.getByText('يدفع هذا المحل 188 ر.س شهرياً · 1,880 ر.س سنوياً.')).toBeVisible();
  await pay.getByLabel('نقاط البيع').fill('٣');
  await expect(pay.getByText('يدفع هذا المحل 227 ر.س شهرياً · 2,270 ر.س سنوياً.')).toBeVisible();
  // Fewer than the shop has open is refused: it would be over its plan from the first day.
  await pay.getByLabel('نقاط البيع').fill('1');
  await expect(pay.getByText('لدى هذا المحل مفتوح أكثر مما تشمله: نقطتي بيع.')).toBeVisible();
  await pay.getByRole('radio', { name: /^سنة/ }).check();
  await pay.getByRole('button', { name: 'أكّد الدفع' }).click();
  await expect(pay.getByText('لدى هذا المحل مفتوح أكثر مما تشمله الباقة: نقطتي بيع. اختر باقة أكبر أو عدداً أكبر.')).toBeVisible();
  await expect(pay.getByLabel('نقاط البيع')).toHaveValue('1');
  await pay.getByLabel('نقاط البيع').fill('2');
  await pay.getByRole('radio', { name: /^سنة/ }).check();
  await pay.getByRole('button', { name: 'أكّد الدفع' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'سُجّل الدفع: المحل على باقته، ومفتوح حتى نهاية المدة المدفوعة.' })).toBeVisible();
  await expect(plan.getByRole('link', { name: planName })).toBeVisible();
  await expect(plan.getByRole('definition').filter({ hasText: /^2 من 2$/ })).toBeVisible();
  await expect(plan.getByRole('definition').filter({ hasText: /^0 من 1$/ })).toBeVisible();
  const record = page.getByRole('list', { name: 'ما فعله فريق خيط بهذا المحل' }).getByRole('listitem');
  await expect(record.nth(0)).toContainText(`الباقة: ${planName}`);
  await expect(record.nth(0)).toContainText('السعر وقتها: 1,880 ر.س');
  await expectNoSidewaysScroll(page);

  // The shop opens on its plan. Setup says what is used of it, and the server holds the limits.
  await owner.page.goto('/settings/branches');
  await expect(owner.page).toHaveURL(/\/settings\/branches$/);
  const used = owner.page.getByRole('list', { name: 'باقتك' });
  await expect(used).toContainText('نقاط البيع: 2 من 2');
  await expect(used).toContainText('الورش: 0 من 1');
  await expectNoSidewaysScroll(owner.page);
  await owner.page.getByRole('link', { name: 'إضافة فرع' }).click();
  await owner.page.getByLabel('اسم الفرع بالعربية').fill('معرض الملز');
  await owner.page.getByRole('radio', { name: /^معرض/ }).check();
  await owner.page.getByRole('button', { name: 'حفظ' }).click();
  await expect(owner.page.getByText('باقتك تشمل نقطتي بيع مفتوحتين. لفتح نقطة أخرى غيّر الباقة.')).toBeVisible();
  // The workshop the plan covers.
  await owner.page.getByLabel('اسم الفرع بالعربية').fill('ورشة الملز');
  await owner.page.getByRole('radio', { name: /^ورشة/ }).check();
  await owner.page.getByRole('button', { name: 'حفظ' }).click();
  await expect(owner.page).toHaveURL(/\/settings\/branches\?added=1$/);
  await expect(used).toContainText('الورش: 1 من 1');
  // All of it used: the way to change the plan, in the place of the button that adds.
  await expect(owner.page.getByRole('link', { name: 'إضافة فرع' })).toHaveCount(0);
  await expectNoSidewaysScroll(owner.page);
  await owner.page.getByRole('link', { name: 'غيّر الباقة' }).click();
  await expect(owner.page).toHaveURL(/\/subscribe$/);
  await expect(owner.page.getByText(`باقتك: ${planName}`)).toBeVisible();
  const steps = owner.page.getByRole('region', { name: 'طريقة الاشتراك' });
  await expect(steps.getByRole('link', { name: planName })).toContainText('باقتك');
  await expect(steps.getByText('188 ر.س', { exact: true })).toBeVisible();
  await expect(steps.getByText('وفّر 376 ر.س')).toBeVisible();
  await expectNoSidewaysScroll(owner.page);
  await theirs.close();
});
