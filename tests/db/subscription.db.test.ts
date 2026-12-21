/**
 * The free trial and the subscription (decisions 293 to 303), through the server services on the
 * app's database role: a new shop's 3 free days, what a locked shop stops (the team's screens, the
 * workshop tablet, the messages) and what it keeps (its owner's place, the shop choice saying so),
 * a payment confirmed and free days added by Khayt's team (dates, the shop's activity, Khayt's
 * record, refusals), Khayt's subscription settings, and the console's figures and filters.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { REFERENCE_MAX, TRIAL_DAYS, type SubscriptionSettings } from '@/domain/subscription';
import { adminEvents } from '@/server/admin/activity';
import { allShops, listShops } from '@/server/admin/shops';
import { addFreeDays, confirmPayment, saveSubscriptionSettings } from '@/server/admin/subscription';
import type { Admin } from '@/server/admins';
import { newToken, tokenHash } from '@/server/auth/crypto';
import { confirmAddressByHand } from '@/server/auth/emails';
import { listMemberships } from '@/server/auth/memberships';
import { db } from '@/server/db';
import { dispatchMessage } from '@/server/sending';
import { subscriptionSettings } from '@/server/subscription';
import { withTenant } from '@/server/tenant';
import { currentSeat, getViewer } from '@/server/viewer';
import { deviceByToken, unlockWorker } from '@/server/workshop';
import { asAppRole, asOwner, createShop, dropShops, type TestShop } from './helpers';
import { testPeople, type EmailAccount } from './people';

// The session cookie of the request, given by the tests.
const jar = vi.hoisted(() => ({ session: null as string | null }));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (name === 'khayt_session' && jar.session ? { name, value: jar.session } : undefined),
    set: () => undefined,
    delete: () => undefined,
  }),
  headers: async () => new Headers(),
}));

const { signUp, newShop, cleanup } = testPeople();

/** An account whose address is confirmed: with emails on, only those have sessions that count. */
async function confirmedPerson(name?: string): Promise<EmailAccount> {
  const account = await signUp(name);
  await confirmAddressByHand(account.email);
  return account;
}
const helperShops: string[] = [];
const people: string[] = [];
const DAY = 86_400_000;
const HOUR = 3_600_000;

/** Khayt's settings as they were before these tests, put back after them. */
let savedSettings: SubscriptionSettings | null = null;
let hadSettings = false;

async function newAdmin(): Promise<Admin & EmailAccount> {
  const account = await signUp('فريق خيط');
  people.push(account.userId);
  await asOwner((c) => c.query('INSERT INTO admins (user_id) VALUES ($1)', [account.userId]));
  return account;
}

/** A shop with a row in every shop table (a tablet with a worker on it, a customer, an order...). */
async function fullShop(label: string): Promise<TestShop> {
  const shop = await createShop(label);
  helperShops.push(shop.tenantId);
  return shop;
}

/** A browser signed in to the account, working in the shop; the request carries its cookie. */
async function signedInBrowser(userId: string, activeTenantId: string | null): Promise<void> {
  const token = newToken();
  await db().session.create({ data: { userId, tokenHash: tokenHash(token), activeTenantId, expiresAt: new Date(Date.now() + DAY) } });
  jar.session = token;
}

/** Sets the shop's free days and paid time, relative to `now`, in milliseconds (paid: null for none). */
async function setPlan(tenantId: string, plan: { started: number; ends: number; paid?: number | null }, now: Date = new Date()) {
  const at = (ms: number) => new Date(now.getTime() + ms);
  await asOwner((c) =>
    c.query('UPDATE tenants SET trial_starts_at = $2, trial_ends_at = $3, paid_until = $4 WHERE id = $1', [
      tenantId,
      at(plan.started),
      at(plan.ends),
      plan.paid === undefined || plan.paid === null ? null : at(plan.paid),
    ]),
  );
}

const planOf = (tenantId: string) =>
  withTenant(tenantId, (tx) => tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { createdAt: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } }));
const shopAudit = (tenantId: string) => withTenant(tenantId, (tx) => tx.auditLog.findMany({ where: { action: { startsWith: 'shop.' } }, orderBy: { at: 'asc' } }));
const eventsOf = async (shopId: string) => (await adminEvents({ shopId })).rows;

beforeAll(async () => {
  const row = await db().subscriptionSettings.findUnique({ where: { id: 1 } });
  hadSettings = row !== null;
  savedSettings = await subscriptionSettings();
});

beforeEach(() => {
  jar.session = null;
});

afterAll(async () => {
  await asOwner(async (c) => {
    await c.query('DELETE FROM admin_events WHERE admin_id = ANY($1) OR shop_id = ANY($2)', [people, helperShops]);
    if (hadSettings && savedSettings) {
      const s = savedSettings;
      await c.query(
        `UPDATE subscription_settings SET month_price = $1, year_price = $2, bank_name = $3, account_name = $4, iban = $5, contact_email = $6, whatsapp = $7 WHERE id = 1`,
        [s.monthPrice, s.yearPrice, s.bankName, s.accountName, s.iban, s.contactEmail, s.whatsapp],
      );
    } else {
      await c.query('DELETE FROM subscription_settings');
    }
  });
  await dropShops(helperShops);
  await cleanup();
});

describe('a new shop', () => {
  it(`gets ${TRIAL_DAYS} free days from the moment it is made, and no paid time`, async () => {
    const owner = await signUp();
    const shopId = await newShop(owner, 'محل جديد');
    const plan = await planOf(shopId);
    expect(plan.trialStartsAt.getTime()).toBe(plan.createdAt.getTime());
    expect(plan.trialEndsAt.getTime() - plan.trialStartsAt.getTime()).toBe(TRIAL_DAYS * DAY);
    expect(plan.paidUntil).toBeNull();
  });

  it('can’t end its free days before they start: the database refuses it too', async () => {
    const owner = await signUp();
    const shopId = await newShop(owner);
    await expect(asOwner((c) => c.query('UPDATE tenants SET trial_ends_at = trial_starts_at WHERE id = $1', [shopId]))).rejects.toThrow(/tenants_trial_check/);
  });
});

describe('a locked shop', () => {
  it('closes the back office to its team, keeps their place, and opens again once paid', async () => {
    const admin = await newAdmin();
    const owner = await confirmedPerson('مالك المحل');
    const shopId = await newShop(owner, 'محل يقفل');
    await signedInBrowser(owner.userId, shopId);
    expect((await getViewer())?.tenantId).toBe(shopId);
    expect(await listMemberships({ userId: owner.userId })).toMatchObject([{ tenantId: shopId, locked: false, paused: false }]);

    await setPlan(shopId, { started: -3 * DAY - HOUR, ends: -HOUR });
    expect(await getViewer()).toBeNull();
    // The place is still there, for the subscription page; the shop choice says it is locked.
    expect(await currentSeat()).toMatchObject({ tenantId: shopId, role: 'owner', paused: false, plan: { isDemo: false, paidUntil: null } });
    expect(await listMemberships({ userId: owner.userId })).toMatchObject([{ tenantId: shopId, locked: true, paused: false }]);

    const paid = await confirmPayment(admin, shopId, 'month', '');
    expect(paid.ok).toBe(true);
    expect((await getViewer())?.tenantId).toBe(shopId);
    expect(await listMemberships({ userId: owner.userId })).toMatchObject([{ locked: false }]);
  });

  it('stops its workshop tablet and its messages as they come due; Khayt’s demo shop never locks', async () => {
    const shop = await fullShop('قفل');
    expect((await deviceByToken(shop.deviceToken))?.worker?.id).toBe(shop.staffId);
    const waiting = await withTenant(shop.tenantId, (tx) =>
      tx.outboundMessage.create({
        data: { kind: 'ready', customerId: shop.customerId, orderId: shop.orderId, channel: 'sms', to: '+966551234822', language: 'ar', body: 'جاهز', status: 'queued', sendAt: new Date(), createdById: shop.staffId },
      }),
    );

    await setPlan(shop.tenantId, { started: -4 * DAY, ends: -DAY });
    const device = await deviceByToken(shop.deviceToken);
    expect(device).toMatchObject({ paused: false, locked: true, worker: null });
    if (!device) throw new Error('The tablet should still be known');
    expect(await unlockWorker(device, shop.staffId, '2468')).toEqual({ ok: false, reason: 'notFound' });
    expect(await dispatchMessage(shop.tenantId, waiting.id)).toBe('cancelled');
    expect(await withTenant(shop.tenantId, (tx) => tx.outboundMessage.findUniqueOrThrow({ where: { id: waiting.id } }))).toMatchObject({ status: 'cancelled', note: 'shopLocked' });

    await asOwner((c) => c.query('UPDATE tenants SET is_demo = true WHERE id = $1', [shop.tenantId]));
    expect(await deviceByToken(shop.deviceToken)).toMatchObject({ locked: false });
  });
});

describe('a payment Khayt’s team confirms', () => {
  it('opens a locked shop for a month from today, with the price and the transfer’s reference in Khayt’s record', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner, 'محل يدفع');
    const now = new Date('2027-03-10T09:00:00Z');
    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY }, now);
    const price = (await subscriptionSettings()).monthPrice;

    expect(await confirmPayment(admin, shopId, 'month', '  تحويل   رقم 7781 ', now)).toEqual({ ok: true, until: new Date('2027-04-10T09:00:00Z') });
    expect((await planOf(shopId)).paidUntil).toEqual(new Date('2027-04-10T09:00:00Z'));
    // The shop's own activity says Khayt opened it until a date; Khayt's record says who, for what.
    expect((await shopAudit(shopId)).map((e) => [e.action, e.actorId, e.after])).toEqual([
      ['shop.created', expect.any(String), expect.anything()],
      ['shop.subscribed', null, { until: '2027-04-10T09:00:00.000Z' }],
    ]);
    expect(await eventsOf(shopId)).toMatchObject([
      {
        action: 'shop.payment',
        admin: { id: admin.userId },
        subscription: { period: 'month', amount: price, reference: 'تحويل رقم 7781', days: null, until: new Date('2027-04-10T09:00:00Z') },
      },
    ]);
    // The time it follows on from is in Khayt's record too.
    const [details] = await asOwner(async (c) => (await c.query("SELECT details FROM admin_events WHERE shop_id = $1 AND action = 'shop.payment'", [shopId])).rows);
    expect(details?.details).toMatchObject({ from: '2027-03-10T09:00:00.000Z', until: '2027-04-10T09:00:00.000Z' });
  });

  it('follows on from the free days left, or from the paid time left, so no day is lost', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner);
    const now = new Date('2027-01-30T21:00:00Z');
    // Free days until 31 January, 2 am in Riyadh: a month more is 28 February (it has no 31st), 2 am.
    await setPlan(shopId, { started: -DAY, ends: 2 * HOUR }, now);
    expect(await confirmPayment(admin, shopId, 'month', '', now)).toEqual({ ok: true, until: new Date('2027-02-27T23:00:00Z') });
    // Then a year more, from the end of that month.
    expect(await confirmPayment(admin, shopId, 'year', 'سنة', now)).toEqual({ ok: true, until: new Date('2028-02-27T23:00:00Z') });
    expect((await eventsOf(shopId)).map((e) => e.subscription)).toMatchObject([
      { period: 'year', until: new Date('2028-02-27T23:00:00Z'), reference: 'سنة' },
      { period: 'month', until: new Date('2027-02-27T23:00:00Z'), reference: null },
    ]);
  });

  it('is refused for an unknown shop, Khayt’s demo shop and a reference too long, changing nothing', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner);
    expect(await confirmPayment(admin, randomUUID(), 'month', '')).toEqual({ ok: false, reason: 'notFound' });
    expect(await confirmPayment(admin, 'not-an-id', 'month', '')).toEqual({ ok: false, reason: 'notFound' });
    expect(await confirmPayment(admin, shopId, 'month', 'x'.repeat(REFERENCE_MAX + 1))).toEqual({ ok: false, reason: 'reference' });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = true WHERE id = $1', [shopId]));
    expect(await confirmPayment(admin, shopId, 'year', '')).toEqual({ ok: false, reason: 'demo' });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = false WHERE id = $1', [shopId]));
    expect((await planOf(shopId)).paidUntil).toBeNull();
    expect(await eventsOf(shopId)).toEqual([]);
  });
});

describe('free days Khayt’s team adds', () => {
  it('follow on from the free days left, or start today once they have ended, and open a locked shop', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner, 'محل أيام');
    const now = new Date('2027-05-01T12:00:00Z');
    await setPlan(shopId, { started: -2 * DAY, ends: DAY }, now);
    expect(await addFreeDays(admin, shopId, 5, now)).toEqual({ ok: true, until: new Date('2027-05-07T12:00:00Z') });

    await setPlan(shopId, { started: -10 * DAY, ends: -3 * DAY }, now);
    expect(await addFreeDays(admin, shopId, 2, now)).toEqual({ ok: true, until: new Date('2027-05-03T12:00:00Z') });
    expect((await planOf(shopId)).trialEndsAt).toEqual(new Date('2027-05-03T12:00:00Z'));
    expect((await shopAudit(shopId)).map((e) => [e.action, e.actorId, e.after])).toEqual([
      ['shop.created', expect.any(String), expect.anything()],
      ['shop.trial_extended', null, { until: '2027-05-07T12:00:00.000Z' }],
      ['shop.trial_extended', null, { until: '2027-05-03T12:00:00.000Z' }],
    ]);
    expect((await eventsOf(shopId)).map((e) => [e.action, e.subscription])).toEqual([
      ['shop.add_days', { days: 2, until: new Date('2027-05-03T12:00:00Z'), period: null, amount: null, reference: null }],
      ['shop.add_days', { days: 5, until: new Date('2027-05-07T12:00:00Z'), period: null, amount: null, reference: null }],
    ]);
  });

  it('are a whole number from 1 to 30, never for the demo shop nor while a paid time runs', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner);
    for (const days of [0, 31, 2.5, -1, Number.NaN]) expect(await addFreeDays(admin, shopId, days)).toEqual({ ok: false, reason: 'days' });
    expect(await addFreeDays(admin, randomUUID(), 3)).toEqual({ ok: false, reason: 'notFound' });
    await setPlan(shopId, { started: -20 * DAY, ends: -17 * DAY, paid: 10 * DAY });
    expect(await addFreeDays(admin, shopId, 3)).toEqual({ ok: false, reason: 'paid' });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = true WHERE id = $1', [shopId]));
    expect(await addFreeDays(admin, shopId, 3)).toEqual({ ok: false, reason: 'demo' });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = false WHERE id = $1', [shopId]));
    expect(await eventsOf(shopId)).toEqual([]);
  });
});

describe('Khayt’s subscription settings', () => {
  it('are one row, saved as typed, with Khayt’s record of the change', async () => {
    const admin = await newAdmin();
    const settings: SubscriptionSettings = {
      monthPrice: 14_900,
      yearPrice: 149_000,
      bankName: 'مصرف الإنماء',
      accountName: 'شركة خيط',
      iban: 'SA0380000000608010167519',
      contactEmail: 'billing@example.com',
      whatsapp: '+966509000002',
    };
    await saveSubscriptionSettings(admin, settings);
    expect(await subscriptionSettings()).toEqual(settings);
    await saveSubscriptionSettings(admin, { ...settings, yearPrice: null, whatsapp: null });
    expect(await subscriptionSettings()).toEqual({ ...settings, yearPrice: null, whatsapp: null });
    const events = (await adminEvents({})).rows.filter((e) => e.action === 'settings.subscription' && e.admin?.id === admin.userId);
    expect(events).toHaveLength(2);
  });

  it('keep to their forms in the database, and the app can’t delete them', async () => {
    await asAppRole(async (c) => {
      await expect(c.query('INSERT INTO subscription_settings (id) VALUES (2)')).rejects.toThrow(/subscription_settings_one_row|duplicate key|permission denied/);
      await expect(c.query("UPDATE subscription_settings SET iban = 'SA03' WHERE id = 1")).rejects.toThrow(/subscription_settings_iban_check/);
      await expect(c.query("UPDATE subscription_settings SET whatsapp = '0509000002' WHERE id = 1")).rejects.toThrow(/subscription_settings_whatsapp_check/);
      await expect(c.query('UPDATE subscription_settings SET month_price = 0 WHERE id = 1')).rejects.toThrow(/subscription_settings_prices_check/);
      await expect(c.query('DELETE FROM subscription_settings')).rejects.toThrow(/permission denied/);
    });
  });
});

describe('the console’s figures', () => {
  it('say each shop’s free days and paid time, and filter shops in their trial, subscribed or locked', async () => {
    const admin = await newAdmin();
    const trial = await newShop(await signUp(), 'محل التجربة');
    const locked = await newShop(await signUp(), 'محل مقفل');
    const subscribed = await newShop(await signUp(), 'محل مشترك');
    await setPlan(locked, { started: -5 * DAY, ends: -2 * DAY });
    await setPlan(subscribed, { started: -5 * DAY, ends: -2 * DAY });
    expect((await confirmPayment(admin, subscribed, 'month', '')).ok).toBe(true);

    const rows = (await allShops()).filter((s) => [trial, locked, subscribed].includes(s.id));
    expect(rows.find((r) => r.id === trial)).toMatchObject({ paidUntil: null });
    expect(rows.find((r) => r.id === subscribed)?.paidUntil).toBeInstanceOf(Date);
    for (const row of rows) {
      expect(row.trialStartsAt).toBeInstanceOf(Date);
      expect(row.trialEndsAt).toBeInstanceOf(Date);
    }
    const ids = async (filter: 'trial' | 'subscribed' | 'locked') => (await listShops({ filter, search: 'محل', page: 1 })).rows.map((s) => s.id);
    expect(await ids('trial')).toContain(trial);
    expect(await ids('trial')).not.toContain(locked);
    expect(await ids('locked')).toContain(locked);
    expect(await ids('locked')).not.toContain(subscribed);
    expect(await ids('subscribed')).toContain(subscribed);
    expect(await ids('subscribed')).not.toContain(trial);
    // Confirming a payment isn't the shop's own action: its last action stays the shop's.
    const [row] = (await allShops()).filter((s) => s.id === subscribed);
    const made = (await shopAudit(subscribed)).find((e) => e.action === 'shop.created');
    expect(row?.lastActionAt?.getTime()).toBe(made?.at.getTime());
  });
});
