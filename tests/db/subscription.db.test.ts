/**
 * The free trial and the subscription (decisions 293 to 303 and 312 to 324), through the server
 * services on the app's database role: a new shop's 7 free days, what a locked shop stops (the
 * team's screens, the workshop tablet, the messages) and what it keeps (its owner's place, the shop
 * choice saying so), a payment confirmed on a plan and free days added by Khayt's team (dates, the
 * shop's activity, Khayt's record, refusals), plans made, retired and changed, what a plan covers
 * enforced while paid time runs, Khayt's subscription settings, and the console's figures and filters.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_LIMITS, type PackInput } from '@/domain/packs';
import { NO_SETTINGS, REFERENCE_MAX, TRIAL_DAYS, type SubscriptionSettings } from '@/domain/subscription';
import { adminEvents } from '@/server/admin/activity';
import { missingNeeds } from '@/server/admin/needs';
import { allShops, listShops, shopDetail, shopsPerPack } from '@/server/admin/shops';
import { addFreeDays, changePlan, confirmPayment, retirePack, saveContact, savePack, saveSubscriptionSettings, type PlanChoice } from '@/server/admin/subscription';
import type { Admin } from '@/server/admins';
import { newToken, tokenHash } from '@/server/auth/crypto';
import { confirmAddressByHand } from '@/server/auth/emails';
import { listMemberships } from '@/server/auth/memberships';
import { saveBranch } from '@/server/branches';
import { db } from '@/server/db';
import { planUse } from '@/server/limits';
import { switchModule } from '@/server/modules/gate';
import { PORTS } from '@/server/modules/registry';
import { dispatchMessage } from '@/server/sending';
import { listPacks, packById, subscriptionSettings } from '@/server/subscription';
import { saveStaff } from '@/server/team';
import { withTenant } from '@/server/tenant';
import { currentSeat, getViewer, requireModule } from '@/server/viewer';
import { createDevice, deviceByToken, unlockWorker } from '@/server/workshop';
import { asAppRole, asOwner, createShop, dropShops, notBuilt, type TestShop } from './helpers';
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

const { signUp, newShop, viewerOf, cleanup } = testPeople();

/** An account whose address is confirmed: with emails on, only those have sessions that count. */
async function confirmedPerson(name?: string): Promise<EmailAccount> {
  const account = await signUp(name);
  await confirmAddressByHand(account.email);
  return account;
}
const helperShops: string[] = [];
const people: string[] = [];
/** The plans these tests make: the app can't delete plans, the owner removes them after the shops on them. */
const plans: string[] = [];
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

/** A plan as Khayt's team would make it in the console; its numbers and prices as asked. */
function packInput(over: Partial<PackInput> = {}): PackInput {
  return {
    nameAr: `باقة ${randomUUID().slice(0, 6)}`,
    nameEn: 'Test plan',
    lineAr: null,
    lineEn: null,
    prices: { month: 19_900, year: 199_000 },
    limits: NO_LIMITS,
    extras: { pointsOfSale: { month: null, year: null }, workshops: { month: null, year: null } },
    modules: [],
    shown: true,
    ...over,
  };
}

async function newPack(admin: Admin, over: Partial<PackInput> = {}): Promise<string> {
  const saved = await savePack(admin, null, packInput(over));
  if (!saved.ok) throw new Error(saved.reason);
  plans.push(saved.id);
  return saved.id;
}

/** "One workshop, several points of sale": 1 point of sale and 1 workshop included, each extra point of sale SAR 49 a month, SAR 490 a year. */
const FLEXIBLE: Partial<PackInput> = {
  prices: { month: 19_900, year: 199_000 },
  limits: { pointsOfSale: 1, workshops: 1, team: 5, tablets: 1 },
  extras: { pointsOfSale: { month: 4_900, year: 49_000 }, workshops: { month: null, year: null } },
};

/** A plan without limits, for the payments whose plan doesn't matter. */
let anyPlan: PlanChoice;

const planOf = (tenantId: string) =>
  withTenant(tenantId, (tx) => tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { createdAt: true, trialStartsAt: true, trialEndsAt: true, paidUntil: true } }));
const shopAudit = (tenantId: string) => withTenant(tenantId, (tx) => tx.auditLog.findMany({ where: { action: { startsWith: 'shop.' } }, orderBy: { at: 'asc' } }));
const eventsOf = async (shopId: string) => (await adminEvents({ shopId })).rows;

beforeAll(async () => {
  const row = await db().subscriptionSettings.findUnique({ where: { id: 1 } });
  hadSettings = row !== null;
  savedSettings = await subscriptionSettings();
  anyPlan = { packId: await newPack(await newAdmin()), numbers: {} };
});

beforeEach(() => {
  jar.session = null;
});

afterAll(async () => {
  await asOwner(async (c) => {
    await c.query('DELETE FROM admin_events WHERE admin_id = ANY($1) OR shop_id = ANY($2)', [people, helperShops]);
    if (hadSettings && savedSettings) {
      const s = savedSettings;
      await c.query(`UPDATE subscription_settings SET bank_name = $1, account_name = $2, iban = $3, contact_email = $4, whatsapp = $5 WHERE id = 1`, [
        s.bankName,
        s.accountName,
        s.iban,
        s.contactEmail,
        s.whatsapp,
      ]);
    } else {
      await c.query('DELETE FROM subscription_settings');
    }
  });
  await dropShops(helperShops);
  await cleanup();
  await asOwner((c) => c.query('DELETE FROM packs WHERE id = ANY($1)', [plans]));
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

  it('gets the same from the database, when nothing says how many', async () => {
    const shopId = randomUUID();
    helperShops.push(shopId);
    await asOwner((c) => c.query(`INSERT INTO tenants (id, name_ar, updated_at) VALUES ($1, 'بلا مدة', now())`, [shopId]));
    const plan = await planOf(shopId);
    expect(plan.trialEndsAt.getTime() - plan.trialStartsAt.getTime()).toBe(TRIAL_DAYS * DAY);
  });

  it('can’t end its free days before they start: the database refuses it too', async () => {
    const owner = await signUp();
    const shopId = await newShop(owner);
    await expect(asOwner((c) => c.query('UPDATE tenants SET trial_ends_at = trial_starts_at WHERE id = $1', [shopId]))).rejects.toThrow(/tenants_trial_check/);
  });
});

describe('the update that made 3 free days 7 (decision 380)', () => {
  it('gives the shops that haven’t paid 7 days from their start, and changes nothing for the others', async () => {
    const update = readFileSync(path.resolve(import.meta.dirname, '../../prisma/migrations/20261224124000_seven_free_days/migration.sql'), 'utf8');
    const now = Date.now();
    // When the free days started and ended, and until when the shop has paid, in days from now; then their end after the update.
    const shops: { name: string; started: number; ended: number; paid?: number; demo?: boolean; after: number }[] = [
      { name: 'in its free days', started: -1, ended: 2, after: 6 },
      { name: 'locked, its seventh day still to come', started: -5, ended: -2, after: 2 },
      { name: 'locked for longer', started: -20, ended: -17, after: -13 },
      { name: 'given more days by Khayt’s team', started: -2, ended: 9, after: 9 },
      { name: 'given a few days by Khayt’s team', started: -4, ended: 1, after: 3 },
      { name: 'paid', started: -2, ended: 1, paid: 32, after: 1 },
      { name: 'paid once', started: -60, ended: -57, paid: -20, after: -57 },
      { name: 'the demo shop', started: -30, ended: -27, demo: true, after: -27 },
    ];
    const at = (days: number) => new Date(now + days * DAY);
    const after = await asOwner(async (c) => {
      await c.query('BEGIN');
      try {
        for (const s of shops) {
          await c.query('INSERT INTO tenants (id, name_ar, name_en, is_demo, trial_starts_at, trial_ends_at, paid_until, updated_at) VALUES ($1, $2, $2, $3, $4, $5, $6, now())', [
            randomUUID(),
            s.name,
            s.demo ?? false,
            at(s.started),
            at(s.ended),
            s.paid === undefined ? null : at(s.paid),
          ]);
        }
        await c.query(update);
        return (await c.query<{ name: string; ends: Date }>('SELECT name_en AS name, trial_ends_at AS ends FROM tenants WHERE name_en = ANY($1)', [shops.map((s) => s.name)])).rows;
      } finally {
        await c.query('ROLLBACK');
      }
    });
    expect(Object.fromEntries(after.map((s) => [s.name, s.ends]))).toEqual(Object.fromEntries(shops.map((s) => [s.name, at(s.after)])));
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

    const paid = await confirmPayment(admin, shopId, 'month', anyPlan, '');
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
  it('gives the shop the modules of its plan, and a module’s pages open only while it works', async () => {
    const admin = await newAdmin();
    const owner = await confirmedPerson();
    const shopId = await newShop(owner, 'محل بأقسام');
    const viewer = await viewerOf(owner, shopId);
    await signedInBrowser(owner.userId, shopId);
    const pack = await newPack(admin, {});
    await notBuilt('reach', async () => {
      await db().pack.update({ where: { id: pack }, data: { modules: ['reach', 'later'] } });
      // Its form doesn't show a section that isn't built, so saving it leaves that one as it is.
      const { id: _id, retired: _retired, ...form } = (await packById(pack))!;
      expect(await savePack(admin, pack, { ...form, modules: [] })).toMatchObject({ ok: true });
      expect(await confirmPayment(admin, shopId, 'month', { packId: pack, numbers: {} }, '')).toMatchObject({ ok: true });
      expect(await withTenant(shopId, (tx) => tx.tenant.findUniqueOrThrow({ where: { id: shopId }, select: { packModules: true } }))).toEqual({ packModules: ['reach'] });

      // Not built: not found, whatever the plan says.
      await expect(requireModule('reach')).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
      PORTS.reach = {};
      await expect(requireModule('reach')).rejects.toThrow('404');
      expect(await switchModule(viewer, 'reach', true)).toEqual({ ok: true });
      expect(await requireModule('reach')).toMatchObject({ tenantId: shopId });
      expect(await switchModule(viewer, 'reach', false)).toEqual({ ok: true });
      await expect(requireModule('reach')).rejects.toThrow('404');
      delete PORTS.reach;
    });
  });

  it('gives the stock with the plans that have it; on one without it, it stops and keeps what it holds', async () => {
    const admin = await newAdmin();
    const owner = await confirmedPerson();
    const shopId = await newShop(owner, 'محل بمخزون');
    const viewer = await viewerOf(owner, shopId);
    await signedInBrowser(owner.userId, shopId);
    // What the form sends is what the plan has, but for a section that isn't built: no plan can be given it.
    const withStock = await notBuilt('reach', () => newPack(admin, { modules: ['stock', 'reach'] }));
    const without = await newPack(admin, {});
    expect((await packById(withStock))?.modules).toEqual(['stock']);
    expect((await db().adminEvent.findFirstOrThrow({ where: { action: 'plan.create' }, orderBy: [{ at: 'desc' }, { id: 'desc' }], skip: 1 })).details).toMatchObject({ id: withStock, modules: ['stock'] });

    // During the free days the shop has it whatever it chooses later, and Khayt's team sees who uses it.
    expect(await switchModule(viewer, 'stock', true)).toEqual({ ok: true });
    expect(await requireModule('stock')).toMatchObject({ tenantId: shopId });
    expect((await planUse(viewer)).sections).toEqual({ paid: [], using: ['stock'] });
    expect((await shopDetail(shopId))?.sections).toEqual({ paid: [], using: ['stock'] });

    expect(await confirmPayment(admin, shopId, 'month', { packId: withStock, numbers: {} }, '')).toMatchObject({ ok: true });
    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY, paid: 20 * DAY });
    expect(await requireModule('stock')).toMatchObject({ tenantId: shopId });
    expect((await planUse(viewer)).sections).toEqual({ paid: ['stock'], using: ['stock'] });

    // The plan loses it: this shop has what it paid for, until its next payment.
    const { id: _id, retired: _retired, ...form } = (await packById(withStock))!;
    expect(await savePack(admin, withStock, { ...form, modules: [] })).toMatchObject({ ok: true });
    expect(await requireModule('stock')).toMatchObject({ tenantId: shopId });

    expect(await changePlan(admin, shopId, { packId: without, numbers: {} }, '')).toMatchObject({ ok: true });
    await expect(requireModule('stock')).rejects.toThrow('404');
    expect((await shopDetail(shopId))?.sections).toEqual({ paid: [], using: ['stock'] });
    // Its owner may switch it off, and not on again on this plan.
    expect(await switchModule(viewer, 'stock', false)).toEqual({ ok: true });
    expect(await switchModule(viewer, 'stock', true)).toEqual({ ok: false, reason: 'notInPlan' });
  });

  it('opens a locked shop for a month from today on its plan, with the price and the transfer’s reference in Khayt’s record', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner, 'محل يدفع');
    const now = new Date('2027-03-10T09:00:00Z');
    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY }, now);
    const plan = await packById(anyPlan.packId);

    expect(await confirmPayment(admin, shopId, 'month', anyPlan, '  تحويل   رقم 7781 ', now)).toEqual({ ok: true, until: new Date('2027-04-10T09:00:00Z') });
    expect((await planOf(shopId)).paidUntil).toEqual(new Date('2027-04-10T09:00:00Z'));
    expect(await planUse({ tenantId: shopId }, now)).toMatchObject({ packId: anyPlan.packId, limits: NO_LIMITS, paid: NO_LIMITS });
    // The shop's own activity says Khayt opened it until a date, on a plan; Khayt's record says who, for what.
    expect((await shopAudit(shopId)).map((e) => [e.action, e.actorId, e.after])).toEqual([
      ['shop.created', expect.any(String), expect.anything()],
      ['shop.subscribed', null, { until: '2027-04-10T09:00:00.000Z', plan: plan?.nameAr, planEn: plan?.nameEn }],
    ]);
    expect(await eventsOf(shopId)).toMatchObject([
      {
        action: 'shop.payment',
        admin: { id: admin.userId },
        subscription: { period: 'month', amount: 19_900, reference: 'تحويل رقم 7781', days: null, until: new Date('2027-04-10T09:00:00Z') },
        plan: { id: anyPlan.packId, nameAr: plan?.nameAr },
      },
    ]);
    // The time it follows on from is in Khayt's record too, and the numbers paid for.
    const [details] = await asOwner(async (c) => (await c.query("SELECT details FROM admin_events WHERE shop_id = $1 AND action = 'shop.payment'", [shopId])).rows);
    expect(details?.details).toMatchObject({ from: '2027-03-10T09:00:00.000Z', until: '2027-04-10T09:00:00.000Z', plan: { id: anyPlan.packId, limits: NO_LIMITS } });
  });

  it('on a flexible plan, pays for the points of sale chosen, and keeps those numbers whatever the plan becomes', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner, 'محل مرن');
    const flexible = await newPack(admin, FLEXIBLE);
    const now = new Date('2027-03-10T09:00:00Z');
    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY }, now);

    // Fewer than the plan includes is refused; three points of sale is the plan and two extras.
    expect(await confirmPayment(admin, shopId, 'year', { packId: flexible, numbers: { pointsOfSale: '0' } }, '', now)).toEqual({
      ok: false,
      reason: 'numbers',
      problems: { pointsOfSale: { min: 1 } },
    });
    expect(await confirmPayment(admin, shopId, 'year', { packId: flexible, numbers: { pointsOfSale: '٣' } }, 'سنة مرنة', now)).toMatchObject({ ok: true });
    const limits = { pointsOfSale: 3, workshops: 1, team: 5, tablets: 1 };
    expect(await planUse({ tenantId: shopId }, now)).toMatchObject({ packId: flexible, limits, paid: limits });
    expect((await eventsOf(shopId))[0]?.subscription).toMatchObject({ period: 'year', amount: 199_000 + 2 * 49_000 });

    // Khayt changes what the plan gives: the shop keeps what it paid for.
    const saved = await savePack(admin, flexible, packInput({ ...FLEXIBLE, limits: { pointsOfSale: 1, workshops: 0, team: 2, tablets: 0 } }));
    expect(saved).toEqual({ ok: true, id: flexible });
    expect((await planUse({ tenantId: shopId }, now)).paid).toEqual(limits);
  });

  it('is refused on a plan that covers less than the shop has open, and on a retired or unknown plan', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner);
    const viewer = await viewerOf(owner, shopId);
    // The shop opens a second showroom and a workshop during its free days: no limits then.
    expect(await saveBranch(viewer, null, { nameAr: 'المعرض الثاني', nameEn: null, kind: 'showroom', phone: null, address: null, active: true })).toMatchObject({ ok: true });
    expect(await saveBranch(viewer, null, { nameAr: 'الورشة', nameEn: null, kind: 'workshop', phone: null, address: null, active: true })).toMatchObject({ ok: true });
    const small = await newPack(admin, { limits: { pointsOfSale: 1, workshops: 0, team: 3, tablets: 0 } });
    expect(await confirmPayment(admin, shopId, 'month', { packId: small, numbers: {} }, '')).toEqual({ ok: false, reason: 'over', items: ['pointsOfSale', 'workshops'] });
    // Taking enough extras fits it: the plan sells points of sale, not workshops.
    const flexible = await newPack(admin, FLEXIBLE);
    expect(await confirmPayment(admin, shopId, 'month', { packId: flexible, numbers: { pointsOfSale: '1' } }, '')).toEqual({ ok: false, reason: 'over', items: ['pointsOfSale'] });
    expect(await confirmPayment(admin, shopId, 'month', { packId: flexible, numbers: { pointsOfSale: '2' } }, '')).toMatchObject({ ok: true });

    expect(await retirePack(admin, small, true)).toBe(true);
    expect(await confirmPayment(admin, shopId, 'month', { packId: small, numbers: {} }, '')).toEqual({ ok: false, reason: 'pack' });
    expect(await confirmPayment(admin, shopId, 'month', { packId: randomUUID(), numbers: {} }, '')).toEqual({ ok: false, reason: 'pack' });
    expect(await confirmPayment(admin, shopId, 'month', { packId: 'not-an-id', numbers: {} }, '')).toEqual({ ok: false, reason: 'pack' });
    expect((await eventsOf(shopId)).filter((e) => e.action === 'shop.payment')).toHaveLength(1);
  });

  it('follows on from the free days left, or from the paid time left, so no day is lost', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner);
    const now = new Date('2027-01-30T21:00:00Z');
    // Free days until 31 January, 2 am in Riyadh: a month more is 28 February (it has no 31st), 2 am.
    await setPlan(shopId, { started: -DAY, ends: 2 * HOUR }, now);
    expect(await confirmPayment(admin, shopId, 'month', anyPlan, '', now)).toEqual({ ok: true, until: new Date('2027-02-27T23:00:00Z') });
    // Then a year more, from the end of that month.
    expect(await confirmPayment(admin, shopId, 'year', anyPlan, 'سنة', now)).toEqual({ ok: true, until: new Date('2028-02-27T23:00:00Z') });
    expect((await eventsOf(shopId)).map((e) => e.subscription)).toMatchObject([
      { period: 'year', until: new Date('2028-02-27T23:00:00Z'), reference: 'سنة' },
      { period: 'month', until: new Date('2027-02-27T23:00:00Z'), reference: null },
    ]);
  });

  it('is refused for an unknown shop, Khayt’s demo shop and a reference too long, changing nothing', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner);
    expect(await confirmPayment(admin, randomUUID(), 'month', anyPlan, '')).toEqual({ ok: false, reason: 'notFound' });
    expect(await confirmPayment(admin, 'not-an-id', 'month', anyPlan, '')).toEqual({ ok: false, reason: 'notFound' });
    expect(await confirmPayment(admin, shopId, 'month', anyPlan, 'x'.repeat(REFERENCE_MAX + 1))).toEqual({ ok: false, reason: 'reference' });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = true WHERE id = $1', [shopId]));
    expect(await confirmPayment(admin, shopId, 'year', anyPlan, '')).toEqual({ ok: false, reason: 'demo' });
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

describe('a transfer’s reference', () => {
  /** A reference no other test used, as a bank writes one. */
  const newReference = () => `FT${Date.now()}${Math.floor(Math.random() * 1000)}`;

  it('used before, for this shop or another, is asked about; it is recorded once Khayt’s admin says it is another transfer', async () => {
    const admin = await newAdmin();
    const [first, second] = [await newShop(await signUp(), 'محل أول'), await newShop(await signUp(), 'محل ثان')];
    const reference = newReference();
    const now = new Date('2027-03-10T09:00:00Z');
    expect(await confirmPayment(admin, first, 'month', anyPlan, reference, now)).toMatchObject({ ok: true });
    const { paidUntil } = await planOf(first);

    // Typed otherwise, for the same shop, then for another: nothing is saved.
    const again = await confirmPayment(admin, first, 'month', anyPlan, `${reference.slice(0, 5).toLowerCase()} ${reference.slice(5)}`, now);
    expect(again).toMatchObject({ ok: false, reason: 'referenceUsed', key: reference, used: { sameShop: true, amount: 19_900, shop: { nameAr: 'محل أول' } } });
    const elsewhere = await confirmPayment(admin, second, 'month', anyPlan, reference, now);
    expect(elsewhere).toMatchObject({ ok: false, reason: 'referenceUsed', used: { sameShop: false, shop: { nameAr: 'محل أول' } } });
    expect((await planOf(first)).paidUntil).toEqual(paidUntil);
    expect((await planOf(second)).paidUntil).toBeNull();
    expect(await eventsOf(second)).toEqual([]);

    // The answer is about that reference alone; then the second shop's change of plan is asked about too.
    expect(await confirmPayment(admin, second, 'month', anyPlan, reference, now, { otherTransfer: 'FT0000' })).toMatchObject({ reason: 'referenceUsed' });
    expect(await confirmPayment(admin, second, 'month', anyPlan, reference, now, { otherTransfer: reference })).toMatchObject({ ok: true });
    expect(await changePlan(admin, second, anyPlan, reference, now)).toMatchObject({ ok: false, reason: 'referenceUsed', used: { sameShop: true } });
    expect(await changePlan(admin, second, anyPlan, reference, now, { otherTransfer: reference })).toEqual({ ok: true });
  });

  it('is asked about when it was a plan change’s, and never for a note that names no transfer', async () => {
    const admin = await newAdmin();
    const shopId = await newShop(await signUp());
    const reference = newReference();
    expect(await confirmPayment(admin, shopId, 'month', anyPlan, 'نقداً')).toMatchObject({ ok: true });
    expect(await confirmPayment(admin, shopId, 'month', anyPlan, 'نقداً')).toMatchObject({ ok: true });
    expect(await changePlan(admin, shopId, anyPlan, reference)).toEqual({ ok: true });
    expect(await confirmPayment(admin, shopId, 'month', anyPlan, reference)).toMatchObject({ ok: false, reason: 'referenceUsed', used: { amount: null, sameShop: true } });
  });
});

describe('a form of the console sent again because no answer came', () => {
  it('gives the shop one month and one record, and says so when the form was changed since', async () => {
    const admin = await newAdmin();
    const shopId = await newShop(await signUp());
    const now = new Date('2027-03-10T09:00:00Z');
    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY }, now);
    const send = { key: randomUUID(), print: 'as typed' };
    const paid = { ok: true, until: new Date('2027-04-10T09:00:00Z') };
    expect(await Promise.all([1, 2].map(() => confirmPayment(admin, shopId, 'month', anyPlan, 'FT 5566', now, { send, otherTransfer: 'FT5566' })))).toEqual([paid, paid]);
    expect((await planOf(shopId)).paidUntil).toEqual(paid.until);
    expect(await confirmPayment(admin, shopId, 'year', anyPlan, 'FT 5566', now, { send: { ...send, print: 'changed' } })).toMatchObject({ ok: false, reason: 'savedBefore' });
    expect(await eventsOf(shopId)).toHaveLength(1);
  });

  it('adds the free days once', async () => {
    const admin = await newAdmin();
    const shopId = await newShop(await signUp());
    const before = (await planOf(shopId)).trialEndsAt;
    const send = { key: randomUUID(), print: 'as typed' };
    const until = new Date(before.getTime() + 5 * DAY);
    expect(await addFreeDays(admin, shopId, 5, new Date(), send)).toEqual({ ok: true, until });
    expect(await addFreeDays(admin, shopId, 5, new Date(), send)).toEqual({ ok: true, until });
    expect((await planOf(shopId)).trialEndsAt).toEqual(until);
    expect(await eventsOf(shopId)).toHaveLength(1);
  });
});

describe('changing a shop’s plan', () => {
  it('applies at once while paid time runs, keeps its end, and is in the shop’s activity and Khayt’s record', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner, 'محل يغير باقته');
    const now = new Date('2027-06-01T09:00:00Z');
    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY }, now);
    const flexible = await newPack(admin, { ...FLEXIBLE, nameAr: 'المرنة', nameEn: 'Flexible' });

    // Not before a paid time runs: that is a payment.
    expect(await changePlan(admin, shopId, { packId: flexible, numbers: { pointsOfSale: '1' } }, '', now)).toEqual({ ok: false, reason: 'notPaid' });
    expect(await confirmPayment(admin, shopId, 'month', anyPlan, '', now)).toMatchObject({ ok: true });
    const until = (await planOf(shopId)).paidUntil;

    // A second point of sale in the middle of the month, agreed and transferred outside the app.
    expect(await changePlan(admin, shopId, { packId: flexible, numbers: { pointsOfSale: '2' } }, 'تحويل 55', now)).toEqual({ ok: true });
    expect((await planOf(shopId)).paidUntil).toEqual(until);
    expect(await planUse({ tenantId: shopId }, now)).toMatchObject({ packId: flexible, limits: { pointsOfSale: 2, workshops: 1, team: 5, tablets: 1 } });
    const before = await packById(anyPlan.packId);
    expect((await shopAudit(shopId)).at(-1)).toMatchObject({
      action: 'shop.plan_changed',
      actorId: null,
      before: { plan: before?.nameAr, planEn: before?.nameEn },
      after: { plan: 'المرنة', planEn: 'Flexible' },
    });
    expect((await eventsOf(shopId))[0]).toMatchObject({ action: 'shop.plan', planReference: 'تحويل 55', plan: { id: flexible, nameAr: 'المرنة' } });
  });

  it('is refused for the demo shop, an unknown shop and a plan that covers less than the shop has open', async () => {
    const admin = await newAdmin();
    const owner = await signUp();
    const shopId = await newShop(owner);
    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY, paid: 20 * DAY });
    const tiny = await newPack(admin, { limits: { pointsOfSale: 1, workshops: 0, team: 1, tablets: 0 } });
    const viewer = await viewerOf(owner, shopId);
    expect(await saveStaff(viewer, null, { nameAr: 'خياط', nameEn: null, mobile: null, role: 'tailor', branchId: viewer.branchId, dailyCapacity: 4, active: true })).toMatchObject({ ok: true });
    expect(await changePlan(admin, shopId, { packId: tiny, numbers: {} }, '')).toEqual({ ok: false, reason: 'over', items: ['team'] });
    expect(await changePlan(admin, randomUUID(), { packId: tiny, numbers: {} }, '')).toEqual({ ok: false, reason: 'notFound' });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = true WHERE id = $1', [shopId]));
    expect(await changePlan(admin, shopId, anyPlan, '')).toEqual({ ok: false, reason: 'demo' });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = false WHERE id = $1', [shopId]));
    expect(await eventsOf(shopId)).toEqual([]);
  });
});

describe('what a plan covers', () => {
  /** A shop paid on a plan of 1 point of sale, no workshop, 2 people and 1 tablet; its owner's viewer. */
  async function paidShop(admin: Admin, paid = true) {
    const owner = await signUp();
    const shopId = await newShop(owner);
    const packId = await newPack(admin, { limits: { pointsOfSale: 1, workshops: 0, team: 2, tablets: 1 } });
    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY });
    expect(await confirmPayment(admin, shopId, 'month', { packId, numbers: {} }, '')).toMatchObject({ ok: true });
    if (!paid) await setPlan(shopId, { started: -DAY, ends: 2 * DAY });
    return { shopId, viewer: await viewerOf(owner, shopId) };
  }
  const branch = (kind: 'showroom' | 'workshop', active = true) => ({ nameAr: kind === 'showroom' ? 'معرض' : 'ورشة', nameEn: null, kind, phone: null, address: null, active });

  it('stops a branch, a person or a tablet past its numbers while paid time runs, and never what the shop has', async () => {
    const admin = await newAdmin();
    const { shopId, viewer } = await paidShop(admin);
    expect(await saveBranch(viewer, null, branch('showroom'))).toEqual({ ok: false, reason: 'planLimit', item: 'pointsOfSale', limit: 1 });
    expect(await saveBranch(viewer, null, branch('workshop'))).toEqual({ ok: false, reason: 'planLimit', item: 'workshops', limit: 0 });
    // A closed branch can be added, but not opened, nor its kind changed to one that is full.
    const closed = await saveBranch(viewer, null, branch('showroom', false));
    if (!closed.ok) throw new Error(closed.reason);
    expect(await saveBranch(viewer, closed.id, branch('showroom'))).toEqual({ ok: false, reason: 'planLimit', item: 'pointsOfSale', limit: 1 });
    expect(await saveBranch(viewer, closed.id, branch('workshop'))).toEqual({ ok: false, reason: 'planLimit', item: 'workshops', limit: 0 });
    // The open showroom can still be edited.
    const open = await withTenant(shopId, (tx) => tx.branch.findFirstOrThrow({ where: { active: true } }));
    expect(await saveBranch(viewer, open.id, { ...branch('showroom'), nameAr: 'المعرض الرئيسي' })).toEqual({ ok: true, id: open.id });

    const person = { nameAr: 'خياط', nameEn: null, mobile: null, role: 'tailor' as const, branchId: viewer.branchId, dailyCapacity: 4, active: true };
    const second = await saveStaff(viewer, null, person);
    expect(second).toMatchObject({ ok: true });
    expect(await saveStaff(viewer, null, person)).toEqual({ ok: false, reason: 'planLimit', item: 'team', limit: 2 });
    // Someone who left can be added as such, and comes back only with room.
    const left = await saveStaff(viewer, null, { ...person, active: false });
    if (!left.ok) throw new Error(left.reason);
    expect(await saveStaff(viewer, left.id, person)).toEqual({ ok: false, reason: 'planLimit', item: 'team', limit: 2 });

    expect(await createDevice(viewer, 'الجهاز الأول')).toMatchObject({ ok: true });
    expect(await createDevice(viewer, 'الجهاز الثاني')).toEqual({ ok: false, reason: 'planLimit', item: 'tablets', limit: 1 });
    expect(await planUse(viewer)).toMatchObject({ counts: { pointsOfSale: 1, workshops: 0, team: 2, tablets: 1 } });
  });

  it('stops nothing during the free days, nor for Khayt’s demo shop', async () => {
    const admin = await newAdmin();
    const { shopId, viewer } = await paidShop(admin, false);
    expect((await planUse(viewer)).limits).toBeNull();
    expect(await saveBranch(viewer, null, branch('workshop'))).toMatchObject({ ok: true });
    expect(await createDevice(viewer, 'جهاز 1')).toMatchObject({ ok: true });
    expect(await createDevice(viewer, 'جهاز 2')).toMatchObject({ ok: true });

    await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY, paid: 20 * DAY });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = true WHERE id = $1', [shopId]));
    expect(await saveBranch(viewer, null, branch('showroom'))).toMatchObject({ ok: true });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = false WHERE id = $1', [shopId]));
  });

  it('lets only one of three tablets set up at once take the last place', async () => {
    const admin = await newAdmin();
    const { viewer } = await paidShop(admin);
    const results = await Promise.all([createDevice(viewer, 'أ'), createDevice(viewer, 'ب'), createDevice(viewer, 'ج')]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
});

describe('plans Khayt’s team makes', () => {
  it('are listed cheapest first, shown or kept for one shop, retired and brought back, with Khayt’s record', async () => {
    const admin = await newAdmin();
    const dear = await newPack(admin, { prices: { month: 999_900, year: null } });
    const kept = await newPack(admin, { prices: { month: 1, year: 1 }, shown: false });
    const onRequest = await newPack(admin, { prices: { month: null, year: null } });
    const ids = (await listPacks('all')).map((p) => p.id);
    expect(ids.indexOf(kept)).toBeLessThan(ids.indexOf(dear));
    expect(ids.indexOf(dear)).toBeLessThan(ids.indexOf(onRequest));
    expect((await listPacks('shown')).map((p) => p.id)).not.toContain(kept);

    expect(await retirePack(admin, dear, true)).toBe(true);
    expect((await listPacks('shown')).map((p) => p.id)).not.toContain(dear);
    // Retired plans come after every plan still given.
    const after = (await listPacks('all')).map((p) => p.id);
    expect(after.indexOf(dear)).toBeGreaterThan(after.indexOf(onRequest));
    expect(await packById(dear)).toMatchObject({ retired: true });
    expect(await retirePack(admin, dear, false)).toBe(true);
    expect(await packById(dear)).toMatchObject({ retired: false });
    expect(await retirePack(admin, randomUUID(), true)).toBe(false);
    expect(await savePack(admin, randomUUID(), packInput())).toEqual({ ok: false, reason: 'notFound' });

    const events = (await adminEvents({})).rows.filter((e) => e.admin?.id === admin.userId).map((e) => [e.action, e.plan?.id]);
    expect(events).toEqual([
      ['plan.restore', dear],
      ['plan.retire', dear],
      ['plan.create', onRequest],
      ['plan.create', kept],
      ['plan.create', dear],
    ]);
  });

  it('count the shops on them, and those paying now', async () => {
    const admin = await newAdmin();
    const packId = await newPack(admin);
    const paying = await newShop(await signUp());
    const over = await newShop(await signUp());
    for (const shopId of [paying, over]) {
      await setPlan(shopId, { started: -10 * DAY, ends: -7 * DAY });
      expect(await confirmPayment(admin, shopId, 'month', { packId, numbers: {} }, '')).toMatchObject({ ok: true });
    }
    await setPlan(over, { started: -60 * DAY, ends: -57 * DAY, paid: -DAY });
    expect((await shopsPerPack()).get(packId)).toEqual({ all: 2, paying: 1 });
    expect((await listShops({ filter: 'all', search: '', page: 1, pack: packId })).rows.map((r) => r.id).sort()).toEqual([paying, over].sort());
  });

  it('keep to their forms in the database, and the app can’t delete them', async () => {
    const admin = await newAdmin();
    const packId = await newPack(admin);
    await asAppRole(async (c) => {
      await expect(c.query("UPDATE packs SET name_ar = '' WHERE id = $1", [packId])).rejects.toThrow(/packs_names_check/);
      await expect(c.query('UPDATE packs SET month_price = 0 WHERE id = $1', [packId])).rejects.toThrow(/packs_prices_check/);
      await expect(c.query('UPDATE packs SET team = 0 WHERE id = $1', [packId])).rejects.toThrow(/packs_numbers_check/);
      // An extra's price only for an item the plan has a number for.
      await expect(c.query('UPDATE packs SET points_of_sale = NULL, extra_point_of_sale_month = 4900 WHERE id = $1', [packId])).rejects.toThrow(/packs_extras_check/);
      await expect(c.query('DELETE FROM packs WHERE id = $1', [packId])).rejects.toThrow(/permission denied/);
    });
  });
});

describe('Khayt’s subscription settings', () => {
  it('are one row, saved as typed, with Khayt’s record of the change', async () => {
    const admin = await newAdmin();
    const settings: SubscriptionSettings = {
      bankName: 'مصرف الإنماء',
      accountName: 'شركة خيط',
      iban: 'SA0380000000608010167519',
      contactEmail: 'billing@example.com',
      whatsapp: '+966509000002',
      guideVideo: 'dQw4w9WgXcQ',
    };
    await saveSubscriptionSettings(admin, settings);
    expect(await subscriptionSettings()).toEqual(settings);
    await saveSubscriptionSettings(admin, { ...settings, accountName: null, whatsapp: null });
    expect(await subscriptionSettings()).toEqual({ ...settings, accountName: null, whatsapp: null });
    const events = (await adminEvents({})).rows.filter((e) => e.action === 'settings.subscription' && e.admin?.id === admin.userId);
    expect(events).toHaveLength(2);
    // The guide's film is kept by its id alone: no other address gets into a page's frame.
    await asOwner(async (c) => {
      for (const film of ['https://youtu.be/dQw4w9WgXcQ', 'dQw4w9WgXc', 'dQw4w9WgXc"', ''])
        await expect(c.query('UPDATE subscription_settings SET guide_video = $1 WHERE id = 1', [film]), film).rejects.toThrow(/guide_video_check/);
    });
  });

  it('take the contact alone from the command on the server, and keep the rest', async () => {
    const admin = await newAdmin();
    const typed: SubscriptionSettings = { ...NO_SETTINGS, bankName: 'مصرف الإنماء', iban: 'SA0380000000608010167519', contactEmail: 'billing@example.com' };
    await saveSubscriptionSettings(admin, typed);
    await saveContact({ whatsapp: '+966509000003' });
    expect(await subscriptionSettings()).toEqual({ ...typed, whatsapp: '+966509000003' });
    await saveContact({ contactEmail: 'contact@example.com' });
    expect(await subscriptionSettings()).toEqual({ ...typed, whatsapp: '+966509000003', contactEmail: 'contact@example.com' });
    // On a new server nothing was typed yet: there is no row.
    await asOwner((c) => c.query('DELETE FROM subscription_settings'));
    await saveContact({ whatsapp: '+966509000004', contactEmail: 'contact@example.com' });
    expect(await subscriptionSettings()).toEqual({ ...NO_SETTINGS, whatsapp: '+966509000004', contactEmail: 'contact@example.com' });
  });

  it('say what Khayt still needs before shops can pay, until it is typed', async () => {
    const admin = await newAdmin();
    await saveSubscriptionSettings(admin, NO_SETTINGS);
    // A plan with a price is there (anyPlan), whatever else this database has.
    expect(await missingNeeds({})).toEqual(expect.arrayContaining(['bank']));
    expect(await missingNeeds({})).not.toContain('plan');
    await saveSubscriptionSettings(admin, { ...NO_SETTINGS, iban: 'SA0380000000608010167519', whatsapp: '+966509000002' });
    const left = await missingNeeds({});
    expect(left).not.toContain('bank');
    expect(left).not.toContain('contact');
  });

  it('keep to their forms in the database, and the app can’t delete them', async () => {
    await asAppRole(async (c) => {
      await expect(c.query('INSERT INTO subscription_settings (id) VALUES (2)')).rejects.toThrow(/subscription_settings_one_row|duplicate key|permission denied/);
      await expect(c.query("UPDATE subscription_settings SET iban = 'SA03' WHERE id = 1")).rejects.toThrow(/subscription_settings_iban_check/);
      await expect(c.query("UPDATE subscription_settings SET whatsapp = '0509000002' WHERE id = 1")).rejects.toThrow(/subscription_settings_whatsapp_check/);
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
    expect((await confirmPayment(admin, subscribed, 'month', anyPlan, '')).ok).toBe(true);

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
