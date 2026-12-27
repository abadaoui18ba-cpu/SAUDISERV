/**
 * Visits (src/domain/tracking.ts) as the app's database role: what the endpoint records and
 * refuses, linking a browser to the account signed in on it, the time on a page, a browser's
 * choice to stop, the retention rule, Khayt's admins, and the leads screens' figures.
 */
import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Session from '@/server/auth/session';
import type * as Workshop from '@/server/workshop';
import { currentAdmin } from '@/server/admins';
import { db } from '@/server/db';
import { leadDetail, leadList, leadShops, leadSources, leadSummary, pageStats, periodStart, shopNames, visitExport } from '@/server/leads';
import { forgetOldVisits, forgetVisitor, MAX_EVENT_BYTES, recordTime, recordView, track, type ViewInput } from '@/server/tracking';
import { asAppRole, asOwner } from './helpers';
import { testPeople } from './people';

// The endpoint reads the session and the workshop tablet from the request's cookies; here they are given.
const given = vi.hoisted(() => ({ session: null as Session.CurrentSession | null, device: null as { tenantId: string } | null }));
vi.mock('@/server/auth/session', async (original) => ({ ...(await original<typeof Session>()), currentSession: async () => given.session }));
vi.mock('@/server/workshop', async (original) => ({ ...(await original<typeof Workshop>()), currentDevice: async () => given.device }));

const { newMobile, signIn, signUp, newShop, cleanup } = testPeople();
const visitors: string[] = [];

const PERSON = 'Mozilla/5.0 (Linux; Android 15; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

/** A new browser's id, removed after the tests with what was recorded for it. */
function newVisitor(): string {
  const id = randomUUID();
  visitors.push(id);
  return id;
}

function view(visitorId: string, extra: Partial<ViewInput> = {}): ViewInput {
  return { visitorId, viewId: randomUUID(), page: '/', language: 'ar', userId: null, shopId: null, referrer: null, campaign: {}, device: 'phone', ...extra };
}

/** A request to POST /api/track as a browser on the app's own page sends it. */
function event(body: unknown, { visitor, headers = {}, cookies = {} }: { visitor?: string; headers?: Record<string, string>; cookies?: Record<string, string> } = {}) {
  const jar = { ...(visitor ? { khayt_visitor: visitor } : {}), ...cookies };
  return new NextRequest('http://localhost:3000/api/track', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: {
      host: 'localhost:3000',
      'content-type': 'text/plain;charset=UTF-8',
      'user-agent': PERSON,
      'sec-fetch-site': 'same-origin',
      cookie: Object.entries(jar)
        .map(([k, v]) => `${k}=${v}`)
        .join('; '),
      ...headers,
    },
  });
}

const viewsOf = (visitorId: string) => db().pageView.findMany({ where: { visitorId }, orderBy: { startedAt: 'asc' } });
const visitorRow = (id: string) => db().visitor.findUnique({ where: { id } });

/** Moves a page back in time, as the owner would: the app can't change when a page was opened. */
async function age(viewId: string, interval: string) {
  await asOwner((c) => c.query(`UPDATE page_views SET started_at = started_at - $2::interval WHERE id = $1`, [viewId, interval]));
}

beforeEach(() => {
  given.session = null;
  given.device = null;
});

afterAll(async () => {
  await asOwner((c) => c.query('DELETE FROM visitors WHERE id = ANY($1)', [visitors]));
  await cleanup();
});

describe('the endpoint', () => {
  it('records a page opened on the app: its name, where it came from, the campaign, the language and the device', async () => {
    const visitor = newVisitor();
    const id = randomUUID();
    await track(
      event(
        {
          type: 'view',
          id,
          path: '/customers/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/edit',
          lang: 'en',
          referrer: 'https://www.google.com/search?q=khayt',
          campaign: { source: 'instagram', campaign: 'ramadan', medium: 7, other: 'x' },
          touch: true,
        },
        { visitor },
      ),
    );
    const [page] = await viewsOf(visitor);
    expect(page).toMatchObject({ id, page: '/customers/[id]/edit', language: 'en', referrer: 'google.com', utmSource: 'instagram', utmCampaign: 'ramadan', utmMedium: null, userId: null, shopId: null });
    // Its time is unknown until the browser says.
    expect(page?.seconds).toBeNull();
    expect(page?.scrolled).toBeNull();
    expect(await visitorRow(visitor)).toMatchObject({ landingPage: '/customers/[id]/edit', device: 'phone', referrer: 'google.com', utmSource: 'instagram', userId: null });
  });

  it('refuses another site, a browser without its id, one that asks not to be followed or said no, robots, untracked pages and anything malformed', async () => {
    const visitor = newVisitor();
    const ok = { type: 'view', id: randomUUID(), path: '/' };
    const refused = [
      event(ok, { visitor, headers: { 'sec-fetch-site': 'cross-site' } }),
      event(ok, {}),
      event(ok, { cookies: { khayt_visitor: 'not-an-id' } }),
      event(ok, { visitor, headers: { 'sec-gpc': '1' } }),
      event(ok, { visitor, headers: { dnt: '1' } }),
      event(ok, { visitor, cookies: { khayt_no_visits: '1' } }),
      event(ok, { visitor, headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' } }),
      event(ok, { visitor, headers: { 'user-agent': `${PERSON} Playwright` } }),
      event({ ...ok, path: '/l/a-customer-link-token' }, { visitor }),
      event({ ...ok, path: '/admin/leads' }, { visitor }),
      event({ ...ok, id: 'not-an-id' }, { visitor }),
      event({ ...ok, type: 'click' }, { visitor }),
      event('{"type":"view",', { visitor }),
      event({ ...ok, referrer: 'x'.repeat(MAX_EVENT_BYTES) }, { visitor }),
      // A browser too old to say where it was sent from: its origin must be the app's.
      event(ok, { visitor, headers: { 'sec-fetch-site': '', origin: 'https://evil.example' } }),
    ];
    for (const request of refused) await track(request);
    expect(await visitorRow(visitor)).toBeNull();

    await track(event(ok, { visitor, headers: { 'sec-fetch-site': '', origin: 'http://localhost:3000' } }));
    expect(await viewsOf(visitor)).toHaveLength(1);
  });

  it('links the browser to the first account signed in on it, and each page to whoever was signed in', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner);
    const other = await signIn(newMobile());
    const visitor = newVisitor();
    const send = (path: string) => track(event({ type: 'view', id: randomUUID(), path }, { visitor }));

    await send('/');
    expect((await visitorRow(visitor))?.userId).toBeNull();

    given.session = { id: 's', userId: owner.userId, mobile: owner.mobile, email: null, signedInAt: new Date(), activeTenantId: tenantId, locale: 'ar', theme: null };
    await send('/dashboard');
    const linked = await visitorRow(visitor);
    expect(linked?.userId).toBe(owner.userId);
    expect(linked?.linkedAt).not.toBeNull();

    // Someone else on the same browser later: the browser stays the first account's lead.
    given.session = { id: 't', userId: other.userId, mobile: other.mobile, email: null, signedInAt: new Date(), activeTenantId: null, locale: 'ar', theme: null };
    await send('/sign-in/shop');
    expect(await visitorRow(visitor)).toMatchObject({ userId: owner.userId, linkedAt: linked?.linkedAt });

    // A workshop tablet: nobody signed in, the tablet's shop.
    given.session = null;
    given.device = { tenantId };
    await send('/workshop');

    expect((await viewsOf(visitor)).map((v) => [v.page, v.userId, v.shopId])).toEqual([
      ['/', null, null],
      ['/dashboard', owner.userId, tenantId],
      ['/sign-in/shop', other.userId, null],
      ['/workshop', null, tenantId],
    ]);
  });

  it('takes a page’s time from its own browser only', async () => {
    const visitor = newVisitor();
    const id = randomUUID();
    await track(event({ type: 'view', id, path: '/' }, { visitor }));
    await age(id, '100 seconds');
    await track(event({ type: 'time', id, seconds: 40, scrolled: 35 }, { visitor: newVisitor() }));
    expect((await viewsOf(visitor))[0]).toMatchObject({ seconds: null, scrolled: null });
    await track(event({ type: 'time', id, seconds: 40, scrolled: 35 }, { visitor }));
    expect((await viewsOf(visitor))[0]).toMatchObject({ seconds: 40, scrolled: 35 });
  });
});

describe('a page’s time', () => {
  it('only grows, and never past the time since the page was opened', async () => {
    const visitor = newVisitor();
    const v = view(visitor);
    await recordView(v);
    await age(v.viewId, '100 seconds');
    await recordTime({ visitorId: visitor, viewId: v.viewId, seconds: 30, scrolled: 60 });
    await recordTime({ visitorId: visitor, viewId: v.viewId, seconds: 10, scrolled: 20 });
    expect((await viewsOf(visitor))[0]).toMatchObject({ seconds: 30, scrolled: 60 });

    await recordTime({ visitorId: visitor, viewId: v.viewId, seconds: 3600, scrolled: 100 });
    const capped = (await viewsOf(visitor))[0];
    expect(capped?.seconds).toBeGreaterThanOrEqual(100);
    expect(capped?.seconds).toBeLessThanOrEqual(106);
    expect(capped?.scrolled).toBe(100);
  });

  it('is closed a day after the page was opened', async () => {
    const visitor = newVisitor();
    const v = view(visitor);
    await recordView(v);
    await age(v.viewId, '2 days');
    await recordTime({ visitorId: visitor, viewId: v.viewId, seconds: 50, scrolled: 50 });
    expect((await viewsOf(visitor))[0]).toMatchObject({ seconds: null, scrolled: null });
  });

  it('keeps the first page sent with an id: another browser can’t take it over', async () => {
    const first = newVisitor();
    const second = newVisitor();
    const v = view(first, { page: '/orders' });
    await recordView(v);
    await recordView({ ...v, visitorId: second, page: '/finance' });
    expect((await viewsOf(first)).map((x) => x.page)).toEqual(['/orders']);
    expect(await viewsOf(second)).toEqual([]);
  });
});

describe('what is kept', () => {
  it('keeps where a browser first came from, whatever it comes from later', async () => {
    const visitor = newVisitor();
    await recordView(view(visitor, { referrer: 'google.com', campaign: { source: 'snapchat' }, page: '/' }));
    await recordView(view(visitor, { referrer: 'x.com', campaign: { source: 'tiktok' }, page: '/sign-in', device: 'computer' }));
    expect(await visitorRow(visitor)).toMatchObject({ referrer: 'google.com', utmSource: 'snapchat', landingPage: '/', device: 'phone' });
    expect((await viewsOf(visitor)).map((v) => v.utmSource)).toEqual(['snapchat', 'tiktok']);
  });

  it('deletes everything about a browser that says no', async () => {
    const visitor = newVisitor();
    await recordView(view(visitor));
    await recordView(view(visitor, { page: '/privacy' }));
    await forgetVisitor(visitor);
    expect(await visitorRow(visitor)).toBeNull();
    expect(await viewsOf(visitor)).toEqual([]);
  });

  it('deletes each page 13 months after it was opened, and a browser 13 months after its last', async () => {
    const gone = newVisitor();
    const stays = newVisitor();
    const old = view(gone);
    const alsoOld = view(stays);
    const recent = view(stays, { page: '/pricing' });
    for (const v of [old, alsoOld, recent]) await recordView(v);
    await age(old.viewId, '14 months');
    await age(alsoOld.viewId, '14 months');
    await asOwner((c) => c.query(`UPDATE visitors SET first_seen_at = first_seen_at - interval '14 months', last_seen_at = last_seen_at - interval '14 months' WHERE id = $1`, [gone]));

    const run = await forgetOldVisits();
    expect(run.pageViews).toBeGreaterThanOrEqual(2);
    expect(run.visitors).toBeGreaterThanOrEqual(1);
    expect(await visitorRow(gone)).toBeNull();
    expect(await visitorRow(stays)).not.toBeNull();
    expect((await viewsOf(stays)).map((v) => v.page)).toEqual(['/pricing']);
  });
});

describe('Khayt’s admins', () => {
  it('are only those `pnpm admin` adds: the app can read the list, never change it', async () => {
    const mobile = newMobile();
    await asAppRole(async (c) => {
      for (const sql of [`INSERT INTO admins (mobile) VALUES ('${mobile}')`, `UPDATE admins SET mobile = mobile`, `DELETE FROM admins`]) {
        await expect(c.query(sql), sql).rejects.toThrow(/permission denied/);
      }
      await expect(c.query('SELECT count(*) FROM admins')).resolves.toBeTruthy();
    });

    // An account signed in with a code is listed by its number; one with an email address, itself.
    const byNumber = await signIn(mobile);
    const byEmail = await signUp();
    const session = { id: 's', signedInAt: new Date(), activeTenantId: null, locale: 'ar', theme: null } as const;
    given.session = { ...session, userId: byNumber.userId, mobile, email: null };
    expect(await currentAdmin()).toBeNull();
    await asOwner(async (c) => {
      await c.query('INSERT INTO admins (mobile) VALUES ($1)', [mobile]);
      await c.query('INSERT INTO admins (user_id) VALUES ($1)', [byEmail.userId]);
    });
    try {
      expect(await currentAdmin()).toEqual({ userId: byNumber.userId });
      given.session = { ...session, userId: byEmail.userId, mobile: null, email: byEmail.email };
      expect(await currentAdmin()).toEqual({ userId: byEmail.userId });
      given.session = null;
      expect(await currentAdmin()).toBeNull();
      // A number or an account: never neither, never both.
      await asOwner(async (c) => {
        await expect(c.query('INSERT INTO admins (mobile, user_id) VALUES (NULL, NULL)')).rejects.toThrow(/admins_who_check/);
        await expect(c.query('INSERT INTO admins (mobile, user_id) VALUES ($1, $2)', [newMobile(), byNumber.userId])).rejects.toThrow(/admins_who_check/);
      });
    } finally {
      await asOwner((c) => c.query('DELETE FROM admins WHERE mobile = $1 OR user_id = $2', [mobile, byEmail.userId]));
    }
  });

  it('see the shops of the accounts they look at, and only their names, roles and dates', async () => {
    const owner = await signIn(newMobile());
    const tenantId = await newShop(owner, 'محل العميل المحتمل');
    // As the app's role, with no shop chosen, no shop's staff or name can be read...
    await asAppRole(async (c) => {
      expect((await c.query('SELECT count(*)::int AS n FROM staff WHERE tenant_id = $1', [tenantId])).rows[0]?.n).toBe(0);
      expect((await c.query('SELECT count(*)::int AS n FROM tenants WHERE id = $1', [tenantId])).rows[0]?.n).toBe(0);
    });
    // ...but the leads screens' two functions give these.
    expect(await leadShops([owner.userId])).toEqual([
      expect.objectContaining({ userId: owner.userId, shopId: tenantId, role: 'owner', active: true, nameAr: 'محل العميل المحتمل', isDemo: false }),
    ]);
    expect((await shopNames([tenantId, null])).get(tenantId)).toEqual({ nameAr: 'محل العميل المحتمل', nameEn: 'Test shop', isDemo: false });
    await asOwner(async (c) => {
      for (const fn of ['app_lead_shops(uuid[])', 'app_shop_names(uuid[])']) {
        expect((await c.query(`SELECT has_function_privilege('public', $1, 'EXECUTE') AS ok`, [fn])).rows[0]?.ok, fn).toBe(false);
      }
    });
  });
});

describe('the leads screens', () => {
  it('count the new browsers, those that made an account and a shop, and where they came from', async () => {
    const since = periodStart(1);
    const before = await leadSummary(since);
    const campaign = `test-${randomUUID().slice(0, 8)}`;

    // A browser from a campaign that only looks, in two visits.
    const looker = newVisitor();
    const first = view(looker, { campaign: { source: 'instagram', campaign }, referrer: 'l.instagram.com' });
    const second = view(looker, { page: '/privacy' });
    await recordView(first);
    await recordView(second);
    await recordTime({ visitorId: looker, viewId: first.viewId, seconds: 2, scrolled: 40 });
    await age(first.viewId, '2 hours');

    // A browser that signs up and makes a shop.
    const lead = newVisitor();
    await recordView(view(lead, { campaign: { source: 'instagram', campaign } }));
    const account = await signIn(newMobile());
    const tenantId = await newShop(account, 'محل جديد');
    const dashboard = view(lead, { page: '/dashboard', userId: account.userId, shopId: tenantId });
    await recordView(dashboard);

    const after = await leadSummary(since);
    expect(after.visitors - before.visitors).toBe(2);
    expect(after.newVisitors - before.newVisitors).toBe(2);
    expect(after.signedUp - before.signedUp).toBe(1);
    expect(after.madeShop - before.madeShop).toBe(1);
    // Only pages whose time came count for the median.
    expect(after.landingViews - before.landingViews).toBe(1);

    expect(await leadSources(since, 1000)).toContainEqual({ source: 'instagram', campaign, visitors: 2, signedUp: 1 });
    expect(await pageStats(since, 1000)).toContainEqual(expect.objectContaining({ page: '/dashboard' }));

    const withAccount = (await leadList(since, 'account', 1)).rows;
    const without = (await leadList(since, 'none', 1)).rows;
    const leadRow = withAccount.find((r) => r.id === lead);
    expect(leadRow).toMatchObject({ account: { id: account.userId, mobile: account.mobile }, pages: 2, visits: 1, utmSource: 'instagram', utmCampaign: campaign });
    expect(leadRow?.shops.map((s) => s.shopId)).toEqual([tenantId]);
    expect(without.find((r) => r.id === lead)).toBeUndefined();
    // Two hours apart: two visits.
    expect(without.find((r) => r.id === looker)).toMatchObject({ account: null, pages: 2, visits: 2, seconds: 2, referrer: 'l.instagram.com' });

    const detail = await leadDetail(lead);
    expect(detail).toMatchObject({ account: { id: account.userId, mobile: account.mobile }, totalViews: 2, landingPage: '/', linkedAt: expect.any(Date) });
    expect(detail?.shops.map((s) => [s.shopId, s.role])).toEqual([[tenantId, 'owner']]);
    expect(detail?.shopNames.get(tenantId)?.nameAr).toBe('محل جديد');
    expect([...(detail?.accounts.keys() ?? [])]).toEqual([account.userId]);
    expect(await leadDetail(randomUUID())).toBeNull();

    const exported = (await visitExport(since)).rows.filter((r) => r.visitorId === lead);
    expect(exported.map((r) => [r.page, r.mobile, r.shopId])).toEqual([
      ['/', null, null],
      ['/dashboard', account.mobile, tenantId],
    ]);
  });

  it('never count a browser seen before the period as new', async () => {
    const visitor = newVisitor();
    await recordView(view(visitor));
    await asOwner((c) => c.query(`UPDATE visitors SET first_seen_at = first_seen_at - interval '3 days' WHERE id = $1`, [visitor]));
    const since = periodStart(1);
    const before = await leadSummary(since);
    await recordView(view(visitor, { page: '/sign-in' }));
    const after = await leadSummary(since);
    expect(after.newVisitors).toBe(before.newVisitors);
    expect(after.visitors).toBe(before.visitors);
  });
});
