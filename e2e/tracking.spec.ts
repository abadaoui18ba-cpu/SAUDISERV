/**
 * Visits (src/domain/tracking.ts): the pages a person's browser opens and how long each stays on
 * screen, linked to their account once they sign in, seen only by Khayt's admins, and a browser's
 * choice on the privacy notice to stop. The other tests' browsers say they are automated
 * (playwright.config.ts) and are never recorded; these are a person's.
 */
import { type BrowserContext, devices } from '@playwright/test';
import { formatSaudiMobile } from '../src/domain/phone';
import { asOwner, TEST_VISIT_SOURCE, testMobile } from './support/db';
import { expectNoSidewaysScroll, signInAsNewAccount } from './support/flows';
import { expect, test } from './support/test';

const PERSON = devices['Desktop Chrome'].userAgent;
const VISITS = 'زيارات صفحات «خيط»';

// The browser's own description too: what a page sends while it is being left goes out under it,
// not under the description a test gives its pages, and a headless browser's is a robot's.
test.use({ launchOptions: { args: [`--user-agent=${PERSON}`] } });

type Recorded = {
  visitor: { user_id: string | null; utm_source: string | null; utm_campaign: string | null; landing_page: string | null } | null;
  views: { page: string; seconds: number | null; scrolled: number | null; user_id: string | null; language: string | null }[];
};

/** What was recorded for a browser: the browser, and its pages in the order they were opened. */
async function recorded(visitor: string): Promise<Recorded> {
  return asOwner(async (c) => {
    const v = await c.query('SELECT user_id, utm_source, utm_campaign, landing_page FROM visitors WHERE id = $1', [visitor]);
    const views = await c.query('SELECT page, seconds, scrolled, user_id, language FROM page_views WHERE visitor_id = $1 ORDER BY started_at', [visitor]);
    return { visitor: v.rows[0] ?? null, views: views.rows };
  });
}

const pagesOf = async (visitor: string) => (await recorded(visitor)).views.map((v) => v.page);

/** The browser's visit cookie, if it has one. */
async function visitorOf(context: BrowserContext): Promise<string | undefined> {
  return (await context.cookies()).find((c) => c.name === 'khayt_visitor')?.value;
}

async function userIdOf(e164: string): Promise<string> {
  const { rows } = await asOwner((c) => c.query<{ id: string }>('SELECT id FROM users WHERE mobile = $1', [e164]));
  if (!rows[0]) throw new Error(`No account for ${e164}`);
  return rows[0].id;
}

/** Removes the browser this test recorded (a later run removes it too, by its campaign source). */
test.afterEach(async ({ context }) => {
  const visitor = await visitorOf(context);
  if (visitor) await asOwner((c) => c.query('DELETE FROM visitors WHERE id = $1', [visitor]));
});

test.describe('a person’s visits', () => {
  test.use({ userAgent: PERSON });

  test('are recorded page by page with their time on screen, and linked to the account once they sign in', async ({ page, context, baseURL }, testInfo) => {
    await page.goto(`/?utm_source=${TEST_VISIT_SOURCE}&utm_campaign=landing`);
    const visitor = await visitorOf(context);
    expect(visitor).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    if (!visitor) return;
    await expect.poll(() => pagesOf(visitor)).toEqual(['/']);

    // The person reads down to the foot of the landing page, then opens the privacy notice from it.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(1500);
    await page.getByRole('contentinfo').getByRole('link', { name: 'إشعار الخصوصية' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('إشعار الخصوصية');
    await expect.poll(() => pagesOf(visitor)).toEqual(['/', '/privacy']);
    await expect.poll(async () => (await recorded(visitor)).views[0]?.seconds ?? -1).toBeGreaterThanOrEqual(1);
    const landing = (await recorded(visitor)).views[0];
    expect(landing).toMatchObject({ language: 'ar', user_id: null });
    expect(landing?.scrolled).toBeGreaterThanOrEqual(90);
    expect((await recorded(visitor)).visitor).toMatchObject({ utm_source: TEST_VISIT_SOURCE, utm_campaign: 'landing', landing_page: '/', user_id: null });

    // Signed in: the browser is the account's from then on, and so are the pages it opens.
    const mobile = testMobile(testInfo.workerIndex);
    await signInAsNewAccount(context, baseURL, mobile);
    await page.goto('/sign-in/shop');
    const userId = await userIdOf(mobile.e164);
    await expect.poll(() => pagesOf(visitor)).toEqual(['/', '/privacy', '/sign-in/shop']);
    const after = await recorded(visitor);
    expect(after.visitor?.user_id).toBe(userId);
    expect(after.views.map((v) => v.user_id)).toEqual([null, null, userId]);
    // The privacy notice's time came when it was left.
    await expect.poll(async () => (await recorded(visitor)).views[1]?.seconds ?? -1).toBeGreaterThanOrEqual(0);
  });

  test('are seen only by Khayt’s admins, browser by browser, in both languages, with the export', async ({ page, context, baseURL }, testInfo) => {
    const mobile = testMobile(testInfo.workerIndex);
    const campaign = `e2e-${mobile.local.slice(-6)}`;
    await page.goto(`/?utm_source=${TEST_VISIT_SOURCE}&utm_campaign=${campaign}`);
    const visitor = await visitorOf(context);
    if (!visitor) throw new Error('no visit cookie');
    await expect.poll(() => pagesOf(visitor)).toEqual(['/']);

    // Nobody signed in, then an account that isn't an admin: there is no such page.
    expect((await page.goto('/admin/leads'))?.status()).toBe(404);
    await signInAsNewAccount(context, baseURL, mobile);
    await page.goto('/sign-in/shop');
    await expect(page.getByRole('link', { name: 'إدارة خيط' })).toHaveCount(0);
    expect((await page.goto('/admin/leads'))?.status()).toBe(404);
    expect((await page.request.get(`/admin/leads/${visitor}`)).status()).toBe(404);
    expect((await page.request.get('/admin/leads/export?days=7')).status()).toBe(404);
    await expect.poll(() => pagesOf(visitor)).toEqual(['/', '/sign-in/shop']);

    // `pnpm admin add` makes the account an admin; its way in is on the page for choosing a shop,
    // to the console, one of whose sections is the visits.
    await asOwner((c) => c.query('INSERT INTO admins (mobile) VALUES ($1)', [mobile.e164]));
    try {
      await page.goto('/sign-in/shop');
      await expect.poll(() => pagesOf(visitor)).toEqual(['/', '/sign-in/shop', '/sign-in/shop']);
      await page.getByRole('link', { name: 'إدارة خيط' }).click();
      await expect(page).toHaveURL(/\/admin$/);
      await page.getByRole('navigation', { name: 'أقسام الإدارة' }).getByRole('link', { name: 'الزيارات', exact: true }).click();
      await expect(page).toHaveURL(/\/admin\/leads$/);
      await expect(page).toHaveTitle(/الزيارات والعملاء المحتملون/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('الزيارات والعملاء المحتملون');
      const row = page.getByRole('region', { name: 'المتصفحات التي فتحت صفحة في هذه المدة' }).getByRole('row').filter({ hasText: campaign });
      await expect(row).toContainText(formatSaudiMobile(mobile.e164));
      await expect(row).toContainText('الصفحة الرئيسية');
      await expectNoSidewaysScroll(page);

      await row.getByRole('link').click();
      await expect(page).toHaveURL(new RegExp(`/admin/leads/${visitor}$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('زيارات متصفح');
      const visits = page.getByRole('region', { name: /^صفحات زيارة / });
      await expect(visits).toHaveCount(1);
      await expect(visits.getByRole('row')).toHaveCount(4);
      await expect(visits).toContainText('الصفحة الرئيسية');
      await expect(visits).toContainText('اختيار المحل');
      await expect(page.getByRole('main')).toContainText(formatSaudiMobile(mobile.e164));
      await expectNoSidewaysScroll(page);

      await page.getByRole('button', { name: 'English' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('A browser’s visits');
      await expect(page.getByRole('region', { name: /^Pages of the visit of / })).toContainText('Choose a shop');
      await expectNoSidewaysScroll(page);
      await page.getByRole('link', { name: 'Visits and leads' }).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Visits and leads');
      await expect(page.getByRole('region', { name: 'Browsers that opened a page in the period' }).getByRole('row').filter({ hasText: campaign })).toContainText('Landing page');
      await expectNoSidewaysScroll(page);

      const exported = await page.request.get('/admin/leads/export?days=7');
      expect(exported.status()).toBe(200);
      expect(exported.headers()['content-type']).toContain('text/csv');
      expect(exported.headers()['content-disposition']).toMatch(/^attachment; filename="khayt-visits-\d{4}-\d{2}-\d{2}-7d\.csv"$/);
      const lines = (await exported.text()).split('\r\n').filter((l) => l.includes(visitor));
      expect(lines).toHaveLength(3);
      expect(lines[0]).toContain(`${visitor},/,Landing page,`);
      expect(lines[2]).toContain(`${visitor},/sign-in/shop,Choose a shop,`);
      expect(lines[2]).toContain(formatSaudiMobile(mobile.e164));
    } finally {
      await asOwner((c) => c.query('DELETE FROM admins WHERE mobile = $1', [mobile.e164]));
    }
  });

  test('stop when the person says so on the privacy notice, with what was recorded, until they say otherwise', async ({ page, context }) => {
    await page.goto(`/privacy?utm_source=${TEST_VISIT_SOURCE}`);
    const first = await visitorOf(context);
    if (!first) throw new Error('no visit cookie');
    await expect.poll(() => pagesOf(first)).toEqual(['/privacy']);
    const section = page.getByRole('region', { name: VISITS });
    await expect(section.getByRole('status')).toHaveText('زيارات هذا المتصفح تُسجَّل.');

    await section.getByRole('button', { name: 'إيقاف تسجيل هذا المتصفح' }).click();
    await expect(section.getByRole('status')).toHaveText('زيارات هذا المتصفح لا تُسجَّل.');
    expect(await recorded(first)).toEqual({ visitor: null, views: [] });
    expect(await visitorOf(context)).toBeUndefined();

    // Nothing is recorded from then on, on any page.
    await page.goto('/');
    await page.goto(`/privacy?utm_source=${TEST_VISIT_SOURCE}`);
    expect(await visitorOf(context)).toBeUndefined();
    await expect(section.getByRole('status')).toHaveText('زيارات هذا المتصفح لا تُسجَّل.');
    await expectNoSidewaysScroll(page);

    await section.getByRole('button', { name: 'استئناف تسجيل هذا المتصفح' }).click();
    await expect(section.getByRole('status')).toHaveText('زيارات هذا المتصفح تُسجَّل.');
    const second = await visitorOf(context);
    if (!second) throw new Error('no visit cookie after saying yes again');
    expect(second).not.toBe(first);
    await expect.poll(() => pagesOf(second)).toEqual(['/privacy']);

    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.getByRole('region', { name: 'Visits to Khayt’s pages' }).getByRole('status')).toHaveText('This browser’s visits are recorded.');
    await expectNoSidewaysScroll(page);
  });
});

test.describe('a browser that asks sites not to follow it', () => {
  test.use({ userAgent: PERSON, extraHTTPHeaders: { 'Sec-GPC': '1' } });

  test('is never recorded, and the privacy notice says why', async ({ page, context }) => {
    await page.goto('/');
    await page.goto('/privacy');
    const section = page.getByRole('region', { name: VISITS });
    await expect(section.getByRole('status')).toHaveText('هذا المتصفح يطلب من المواقع عدم تتبّعه، فلا تُسجَّل زياراته.');
    await expect(section.getByRole('button')).toHaveCount(0);
    expect(await visitorOf(context)).toBeUndefined();
  });
});

test('the browser tests’ own browsers are never recorded', async ({ page, context }) => {
  await page.goto('/');
  await page.goto('/sign-in');
  expect(await visitorOf(context)).toBeUndefined();
});
