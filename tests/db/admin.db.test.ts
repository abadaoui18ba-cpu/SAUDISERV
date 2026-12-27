/**
 * Khayt's admin console (decisions 278 to 291) through the server services on the app's database
 * role: the shops' figures (counts only), pausing and resuming a shop and what a pause stops (the
 * team's screens, the shop choice, the workshop tablet, the messages), notes, turning an account
 * off and on, signing it out, confirming its address and emailing it a password link, and Khayt's
 * own record of all of it.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { needsHelp, NOTE_MAX, REASON_MAX } from '@/domain/admin';
import { adminEvents } from '@/server/admin/activity';
import { accountDetail, confirmAccountAddress, disableAccount, emailPasswordLink, enableAccount, listAccounts, signOutEverywhere } from '@/server/admin/accounts';
import { adminOverview } from '@/server/admin/overview';
import { addShopNote, allShops, exportShops, listShops, pauseShop, resumeShop, shopDetail } from '@/server/admin/shops';
import { listAdmins, type Admin } from '@/server/admins';
import { accountIsOff, resetAccount } from '@/server/auth/accounts';
import { newToken, tokenHash } from '@/server/auth/crypto';
import { confirmAddressByHand, requestPasswordEmail } from '@/server/auth/emails';
import { listMemberships } from '@/server/auth/memberships';
import { currentSession } from '@/server/auth/session';
import { db } from '@/server/db';
import { dispatchMessage } from '@/server/sending';
import { listTeam, saveStaff, type StaffInput } from '@/server/team';
import { withTenant } from '@/server/tenant';
import { getViewer } from '@/server/viewer';
import { deviceByToken, unlockWorker } from '@/server/workshop';
import { asAppRole, asOwner, createShop, dropShops, pnpm, type TestShop } from './helpers';
import { testPeople, type EmailAccount } from './people';

// Emails on, whatever the .env says: the settings are read when a service first needs them.
vi.hoisted(() => {
  process.env.EMAIL_DRIVER = 'dev';
});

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

const { newMobile, newEmail, lastEmail, signIn, signUp, viewerOf, newShop, cleanup } = testPeople();
const helperShops: string[] = [];
const people: string[] = [];

/** A shop with a row in every shop table (a customer, an order, an invoice, a tablet with a worker on it...). */
async function fullShop(label: string): Promise<TestShop> {
  const shop = await createShop(label);
  helperShops.push(shop.tenantId);
  return shop;
}

/** An account on Khayt's admins list, as `pnpm admin add` puts it there. */
async function newAdmin(): Promise<Admin & EmailAccount> {
  const account = await signUp('فريق خيط');
  people.push(account.userId);
  await asOwner((c) => c.query('INSERT INTO admins (user_id) VALUES ($1)', [account.userId]));
  return account;
}

/** An account whose address is confirmed: with emails on, only those have sessions that count. */
async function confirmedPerson(): Promise<EmailAccount> {
  const account = await signUp();
  await confirmAddressByHand(account.email);
  return account;
}

/** A browser signed in to the account; the request carries its cookie. */
async function signedInBrowser(userId: string, activeTenantId: string | null = null): Promise<string> {
  const token = newToken();
  await db().session.create({ data: { userId, tokenHash: tokenHash(token), activeTenantId, expiresAt: new Date(Date.now() + 86_400_000) } });
  jar.session = token;
  return token;
}

const eventsOf = async (filter: { shopId?: string; userId?: string }) => (await adminEvents(filter)).rows;
const shopAudit = (tenantId: string) => withTenant(tenantId, (tx) => tx.auditLog.findMany({ where: { action: { startsWith: 'shop.' } }, orderBy: { at: 'asc' } }));

beforeEach(() => {
  jar.session = null;
});

afterAll(async () => {
  const shops = [...helperShops];
  await asOwner(async (c) => {
    await c.query('DELETE FROM admin_events WHERE admin_id = ANY($1) OR user_id = ANY($1) OR shop_id = ANY($2)', [people, shops]);
  });
  await dropShops(shops);
  await cleanup();
});

describe('the shops’ figures', () => {
  // A shop's plan is an id and the numbers it paid for (decision 319): no price, no amount.
  it('are names, dates and counts, never a customer or money', async () => {
    const columns = await asAppRole(async (c) => (await c.query('SELECT * FROM app_admin_shops(NULL) LIMIT 0')).fields.map((f) => f.name));
    expect(columns.sort()).toEqual(
      [
        'shop_id',
        'name_ar',
        'name_en',
        'is_demo',
        'created_at',
        'suspended_at',
        'trial_starts_at',
        'trial_ends_at',
        'paid_until',
        'pack_id',
        'pack_points_of_sale',
        'pack_workshops',
        'pack_team',
        'pack_tablets',
        'owner_id',
        'owner_name',
        'branches',
        'points_of_sale',
        'workshops',
        'team',
        'tablets',
        'joined',
        'customers',
        'designs',
        'orders',
        'orders_30',
        'invoices',
        'messages_30',
        'last_action',
        'last_seen',
      ].sort(),
    );
  });

  it('count every shop’s rows, though the app’s role sees one shop at a time', async () => {
    const shop = await fullShop('أرقام');
    const outside = await asAppRole(async (c) => (await c.query('SELECT count(*)::int AS n FROM customers')).rows[0].n);
    expect(outside).toBe(0);
    const [row] = (await allShops()).filter((s) => s.id === shop.tenantId);
    expect(row).toMatchObject({ nameAr: 'محل أرقام', branches: 1, team: 1, joined: 0, customers: 1, designs: 1, orders: 1, orders30: 1, invoices: 1, suspendedAt: null });
    expect(row?.lastActionAt).toBeInstanceOf(Date);
  });

  it('name the owner, with their account and the number they gave at sign-up', async () => {
    const owner = await signUp('مالك المحل');
    const mobile = newMobile();
    const shopId = await newShop(owner, 'محل المالك', mobile);
    const [row] = (await allShops()).filter((s) => s.id === shopId);
    expect(row).toMatchObject({ ownerId: owner.userId, ownerName: 'المالك', ownerEmail: owner.email, ownerMobile: mobile, team: 1, joined: 1 });
  });

  it('are filtered, searched by the owner’s address, and paged', async () => {
    const owner = await signUp();
    const shopId = await newShop(owner, 'محل البحث');
    const list = await listShops({ filter: 'starting', search: owner.email.slice(0, 12).toUpperCase(), page: 1 });
    expect(list.rows.map((s) => s.id)).toEqual([shopId]);
    expect(list.counts.starting).toBeGreaterThanOrEqual(1);
    expect((await listShops({ filter: 'paused', search: owner.email, page: 1 })).rows).toEqual([]);
    // The spreadsheet file holds the same shops, all of them, unpaged.
    expect((await exportShops({ filter: 'starting', search: owner.email })).map((s) => s.id)).toEqual([shopId]);
    expect((await exportShops({ filter: 'all', search: undefined })).length).toBe((await allShops()).length);
  });
});

describe('the owners’ numbers (decision 377)', () => {
  const ofShop = (shopId: string) => asAppRole(async (c) => (await c.query('SELECT * FROM app_owner_mobiles($1)', [shopId])).rows);
  const person = (branchId: string, over: Partial<StaffInput>): StaffInput => ({ nameAr: 'ليلى', nameEn: null, mobile: null, role: 'reception', branchId, dailyCapacity: null, active: true, ...over });

  it('are the owner’s only, and only the app may ask for them', async () => {
    const owner = await signUp();
    const mobile = newMobile();
    const shopId = await newShop(owner, 'محل الأرقام', mobile);
    const viewer = await viewerOf(owner, shopId);
    // The team's numbers stay the shop's, a second owner's too.
    for (const role of ['reception', 'tailor', 'owner'] as const) {
      expect(await saveStaff(viewer, null, person(viewer.branchId, { role, mobile: newMobile(), dailyCapacity: role === 'tailor' ? 3 : null }))).toMatchObject({ ok: true });
    }
    expect(await ofShop(shopId)).toEqual([{ shop_id: shopId, user_id: owner.userId, mobile }]);
    // A shop whose owner never gave one has none.
    expect(await ofShop((await fullShop('بلا رقم')).tenantId)).toEqual([]);
    const forAnyone = await asOwner(async (c) => (await c.query(`SELECT has_function_privilege('public', 'app_owner_mobiles(uuid)', 'EXECUTE') AS ok`)).rows[0]?.ok);
    expect(forAnyone).toBe(false);
  });

  it('follow what the owner writes under Team: changed, then removed', async () => {
    const owner = await signUp();
    const shopId = await newShop(owner, 'محل التغيير');
    const viewer = await viewerOf(owner, shopId);
    const [seat] = await listTeam(viewer);
    if (!seat) throw new Error('the owner has no place');
    const ownerMobile = async () => (await shopDetail(shopId))?.shop.ownerMobile;

    const changed = newMobile();
    const kept = person(seat.branchId, { nameAr: seat.nameAr, role: 'owner' });
    expect(await saveStaff(viewer, seat.id, { ...kept, mobile: changed })).toMatchObject({ ok: true });
    expect(await ownerMobile()).toBe(changed);
    expect((await accountDetail(owner.userId))?.account).toMatchObject({ mobile: null, shopMobile: changed });
    expect(await saveStaff(viewer, seat.id, kept)).toMatchObject({ ok: true });
    expect(await ownerMobile()).toBeNull();
    expect((await accountDetail(owner.userId))?.account).toMatchObject({ mobile: null, shopMobile: null });
  });

  it('are the number an account signs in with when the shop has none', async () => {
    const owner = await signIn(newMobile());
    const shopId = await newShop(owner, 'محل الرمز');
    const viewer = await viewerOf(owner, shopId);
    const [seat] = await listTeam(viewer);
    if (!seat) throw new Error('the owner has no place');
    expect(await saveStaff(viewer, seat.id, person(seat.branchId, { nameAr: seat.nameAr, role: 'owner' }))).toMatchObject({ ok: true });
    expect((await shopDetail(shopId))?.shop.ownerMobile).toBe(owner.mobile);
  });

  it('are of the owner the figures name: the one still there, once the first has left', async () => {
    const [first, second] = [await signUp('الأول'), await signUp('الثاني')];
    const shopId = await newShop(first, 'محل المالكين');
    const viewer = await viewerOf(first, shopId);
    const mobile = newMobile();
    const added = await saveStaff(viewer, null, person(viewer.branchId, { nameAr: 'الثاني', role: 'owner', mobile }));
    if (!added.ok) throw new Error('not added');
    await withTenant(shopId, (tx) => tx.staff.update({ where: { id: added.id }, data: { userId: second.userId } }));
    await withTenant(shopId, (tx) => tx.staff.update({ where: { id: viewer.staffId }, data: { active: false } }));
    const [row] = (await allShops()).filter((s) => s.id === shopId);
    expect(row).toMatchObject({ ownerId: second.userId, ownerName: 'الثاني', ownerEmail: second.email, ownerMobile: mobile });
  });

  it('find the shop and the account, however they are typed', async () => {
    const owner = await signUp();
    const mobile = newMobile();
    const shopId = await newShop(owner, 'محل الرقم', mobile);
    const local = `0${mobile.slice(4, 6)} ${mobile.slice(6, 9)} ${mobile.slice(9)}`;
    for (const search of [local, mobile, mobile.slice(4)]) {
      expect((await listShops({ filter: 'all', search, page: 1 })).rows.map((s) => s.id), search).toEqual([shopId]);
      expect((await listAccounts({ filter: 'all', search, page: 1 })).rows.map((a) => a.id), search).toEqual([owner.userId]);
    }
    expect((await exportShops({ filter: 'all', search: local })).map((s) => s.ownerMobile)).toEqual([mobile]);
  });
});

describe('pausing a shop', () => {
  it('needs a reason, and never pauses Khayt’s demo shop', async () => {
    const admin = await newAdmin();
    const shop = await fullShop('تجربة');
    expect(await pauseShop(admin, shop.tenantId, '   ')).toEqual({ ok: false, reason: 'text', problem: 'empty' });
    expect(await pauseShop(admin, shop.tenantId, 'x'.repeat(REASON_MAX + 1))).toEqual({ ok: false, reason: 'text', problem: 'long' });
    expect(await pauseShop(admin, randomUUID(), 'سبب')).toEqual({ ok: false, reason: 'notFound' });
    expect(await pauseShop(admin, 'not-an-id', 'سبب')).toEqual({ ok: false, reason: 'notFound' });
    await asOwner((c) => c.query('UPDATE tenants SET is_demo = true WHERE id = $1', [shop.tenantId]));
    expect(await pauseShop(admin, shop.tenantId, 'سبب')).toEqual({ ok: false, reason: 'demo' });
  });

  it('closes the shop to its team, its tablet and its messages, and keeps its customers’ links and data', async () => {
    const admin = await newAdmin();
    const owner = await confirmedPerson();
    const shopId = await newShop(owner, 'محل يوقف');
    await signedInBrowser(owner.userId, shopId);
    expect((await getViewer())?.tenantId).toBe(shopId);

    expect(await pauseShop(admin, shopId, '  لم يدفع الاشتراك  ')).toEqual({ ok: true });
    expect(await pauseShop(admin, shopId, 'مرة ثانية')).toEqual({ ok: false, reason: 'paused' });

    // The team: no screen opens, and the shop choice shows it paused.
    expect(await getViewer()).toBeNull();
    expect(await listMemberships({ userId: owner.userId })).toMatchObject([{ tenantId: shopId, paused: true }]);
    // The shop's own activity says Khayt paused it (no person, no reason); Khayt's record says who and why.
    expect(await shopAudit(shopId)).toMatchObject([{ action: 'shop.created' }, { action: 'shop.paused', actorId: null, entity: 'tenant', entityId: shopId, after: null }]);
    expect(await eventsOf({ shopId })).toMatchObject([{ action: 'shop.pause', admin: { id: admin.userId, email: admin.email }, shop: { id: shopId, nameAr: 'محل يوقف' }, reason: 'لم يدفع الاشتراك' }]);
    const detail = await shopDetail(shopId);
    expect(detail).toMatchObject({ pausedReason: 'لم يدفع الاشتراك', shop: { id: shopId } });
    expect(detail?.shop.suspendedAt).toBeInstanceOf(Date);
    expect((await listShops({ filter: 'paused', search: undefined, page: 1 })).rows.map((s) => s.id)).toContain(shopId);

    expect(await resumeShop(admin, shopId)).toEqual({ ok: true });
    expect(await resumeShop(admin, shopId)).toEqual({ ok: false, reason: 'running' });
    expect((await getViewer())?.tenantId).toBe(shopId);
    expect(await listMemberships({ userId: owner.userId })).toMatchObject([{ paused: false }]);
    expect((await shopAudit(shopId)).map((e) => e.action)).toEqual(['shop.created', 'shop.paused', 'shop.resumed']);
    expect((await eventsOf({ shopId })).map((e) => e.action)).toEqual(['shop.resume', 'shop.pause']);
    expect((await shopDetail(shopId))?.pausedReason).toBeNull();
  });

  it('stops its workshop tablet, and its messages as they come due', async () => {
    const admin = await newAdmin();
    const shop = await fullShop('جهاز');
    expect((await deviceByToken(shop.deviceToken))?.worker?.id).toBe(shop.staffId);
    const waiting = await withTenant(shop.tenantId, (tx) =>
      tx.outboundMessage.create({
        data: { kind: 'ready', customerId: shop.customerId, orderId: shop.orderId, channel: 'sms', to: '+966551234821', language: 'ar', body: 'جاهز', status: 'queued', sendAt: new Date(), createdById: shop.staffId },
      }),
    );

    expect(await pauseShop(admin, shop.tenantId, 'سبب')).toEqual({ ok: true });
    const device = await deviceByToken(shop.deviceToken);
    expect(device).toMatchObject({ paused: true, worker: null });
    if (!device) throw new Error('The tablet should still be known');
    expect(await unlockWorker(device, shop.staffId, '2468')).toEqual({ ok: false, reason: 'notFound' });
    expect(await dispatchMessage(shop.tenantId, waiting.id)).toBe('cancelled');
    expect(await withTenant(shop.tenantId, (tx) => tx.outboundMessage.findUniqueOrThrow({ where: { id: waiting.id } }))).toMatchObject({ status: 'cancelled', note: 'shopPaused' });

    // Resumed: the tablet works again; the message stopped while paused stays stopped.
    expect(await resumeShop(admin, shop.tenantId)).toEqual({ ok: true });
    expect(await deviceByToken(shop.deviceToken)).toMatchObject({ paused: false });
    expect(await withTenant(shop.tenantId, (tx) => tx.outboundMessage.findUniqueOrThrow({ where: { id: waiting.id } }))).toMatchObject({ status: 'cancelled' });
  });
});

describe('notes on a shop', () => {
  it('are kept as written, for Khayt’s team only, and never changed', async () => {
    const admin = await newAdmin();
    const shop = await fullShop('ملاحظات');
    expect(await addShopNote(admin, shop.tenantId, ' ')).toEqual({ ok: false, reason: 'text', problem: 'empty' });
    expect(await addShopNote(admin, shop.tenantId, 'x'.repeat(NOTE_MAX + 1))).toEqual({ ok: false, reason: 'text', problem: 'long' });
    expect(await addShopNote(admin, randomUUID(), 'ملاحظة')).toEqual({ ok: false, reason: 'notFound' });
    expect(await addShopNote(admin, shop.tenantId, ' اتصلت بالمالك\r\nيريد تدريباً ')).toEqual({ ok: true });

    const detail = await shopDetail(shop.tenantId);
    expect(detail?.notes).toMatchObject([{ body: 'اتصلت بالمالك\nيريد تدريباً', author: { email: admin.email } }]);
    expect(await eventsOf({ shopId: shop.tenantId })).toMatchObject([{ action: 'shop.note', admin: { id: admin.userId } }]);
    await asAppRole(async (c) => {
      await expect(c.query('UPDATE admin_notes SET body = $1', ['تغيير'])).rejects.toThrow(/permission denied/);
      await expect(c.query('DELETE FROM admin_notes')).rejects.toThrow(/permission denied/);
      await expect(c.query('UPDATE admin_events SET action = $1', ['shop.note'])).rejects.toThrow(/permission denied/);
      await expect(c.query('DELETE FROM admin_events')).rejects.toThrow(/permission denied/);
    });
  });
});

describe('turning an account off', () => {
  it('signs it out everywhere, and nothing lets it in until it is turned on again', async () => {
    const admin = await newAdmin();
    const person = await confirmedPerson();
    const shopId = await newShop(person, 'محل الحساب');
    await signedInBrowser(person.userId, shopId);
    await signedInBrowser(person.userId, shopId);
    expect(await currentSession()).not.toBeNull();

    expect(await disableAccount(admin, person.userId)).toEqual({ ok: true, sessions: 2 });
    expect(await disableAccount(admin, person.userId)).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await db().session.count({ where: { userId: person.userId } })).toBe(0);
    expect(await accountIsOff(person.userId)).toBe(true);

    // A session left over somehow is no session.
    await signedInBrowser(person.userId, shopId);
    expect(await currentSession()).toBeNull();
    expect(await getViewer()).toBeNull();

    // No password email for it from the forgot page either (the answer stays the same).
    const before = await db().devOutboxMessage.count({ where: { to: person.email } });
    expect(await requestPasswordEmail({ email: person.email, address: null, locale: 'ar' })).toEqual({ ok: true });
    expect(await db().devOutboxMessage.count({ where: { to: person.email } })).toBe(before);

    expect((await accountDetail(person.userId))?.actions).toEqual(['enable']);
    expect((await listAccounts({ filter: 'off', search: person.email, page: 1 })).rows.map((a) => a.id)).toEqual([person.userId]);

    expect(await enableAccount(admin, person.userId)).toEqual({ ok: true });
    expect(await enableAccount(admin, person.userId)).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await accountIsOff(person.userId)).toBe(false);
    expect(await currentSession()).not.toBeNull();
    expect((await eventsOf({ userId: person.userId })).map((e) => [e.action, e.sessions])).toEqual([
      ['account.enable', null],
      ['account.disable', 2],
    ]);
  });

  it('is never done to an admin’s account, nor by an admin to their own', async () => {
    const admin = await newAdmin();
    const other = await newAdmin();
    expect(await disableAccount(admin, admin.userId)).toEqual({ ok: false, reason: 'self' });
    expect(await disableAccount(admin, other.userId)).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await signOutEverywhere(admin, other.userId)).toEqual({ ok: false, reason: 'notAllowed' });
    expect(await disableAccount(admin, randomUUID())).toEqual({ ok: false, reason: 'notFound' });
    expect((await accountDetail(other.userId))?.actions).toEqual([]);
    const admins = await listAdmins();
    expect(admins.map((a) => a.userId)).toEqual(expect.arrayContaining([admin.userId, other.userId]));
    expect(admins.find((a) => a.userId === other.userId)).toMatchObject({ accountId: other.userId, email: other.email });
  });
});

describe('the command that adds an admin', () => {
  const passwordOf = async (userId: string) => (await db().user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } })).passwordHash;
  const linkIn = (out: string) => /\/password\/([\w-]+)/.exec(out)?.[1] ?? '';

  it('gives an account whose address nobody confirmed back to the owner of the address', async () => {
    const someone = await signUp();
    people.push(someone.userId);
    await signedInBrowser(someone.userId);
    const run = await pnpm(['admin', 'add', someone.email]);
    expect(run).toMatchObject({ code: 0 });
    expect(run.out).toContain('nobody has confirmed that the address is theirs');
    // The password it was made with opens nothing any more, here or on another device.
    expect(await passwordOf(someone.userId)).toBeNull();
    expect(await db().session.count({ where: { userId: someone.userId } })).toBe(0);
    expect((await resetAccount(linkIn(run.out)))?.userId).toBe(someone.userId);
    expect((await listAdmins()).some((a) => a.userId === someone.userId)).toBe(true);
    // Run again, it changes nothing more, and gives a new link while there is no password.
    const again = await pnpm(['admin', 'add', someone.email]);
    expect(again.out).toContain('is already an admin');
    expect((await resetAccount(linkIn(again.out)))?.userId).toBe(someone.userId);
  });

  it('leaves an account with a confirmed address as it is', async () => {
    const person = await confirmedPerson();
    people.push(person.userId);
    await signedInBrowser(person.userId);
    const run = await pnpm(['admin', 'add', person.email]);
    expect(run).toMatchObject({ code: 0 });
    expect(linkIn(run.out)).toBe('');
    expect(await passwordOf(person.userId)).not.toBeNull();
    expect(await db().session.count({ where: { userId: person.userId } })).toBe(1);
  });
});

describe('helping an account', () => {
  it('signs it out everywhere, only when it is signed in somewhere', async () => {
    const admin = await newAdmin();
    const person = await confirmedPerson();
    expect(await signOutEverywhere(admin, person.userId)).toEqual({ ok: false, reason: 'notAllowed' });
    await signedInBrowser(person.userId);
    expect((await accountDetail(person.userId))?.sessions).toHaveLength(1);
    expect(await signOutEverywhere(admin, person.userId)).toEqual({ ok: true, sessions: 1 });
    expect(await currentSession()).toBeNull();
    expect(await accountIsOff(person.userId)).toBe(false);
  });

  it('confirms an address by hand, once', async () => {
    const admin = await newAdmin();
    const person = await signUp();
    expect((await listAccounts({ filter: 'unconfirmed', search: person.email, page: 1 })).rows.map((a) => a.id)).toEqual([person.userId]);
    expect(await confirmAccountAddress(admin, person.userId)).toEqual({ ok: true });
    expect(await confirmAccountAddress(admin, person.userId)).toEqual({ ok: false, reason: 'notAllowed' });
    expect((await db().user.findUniqueOrThrow({ where: { id: person.userId } })).emailVerifiedAt).toBeInstanceOf(Date);
    expect((await eventsOf({ userId: person.userId })).map((e) => e.action)).toEqual(['account.confirm']);
  });

  it('emails a link to choose a new password, and never shows it', async () => {
    const admin = await newAdmin();
    const person = await signUp();
    expect(await emailPasswordLink(admin, person.userId)).toEqual({ ok: true });
    expect((await lastEmail(person.email)).body).toMatch(/\/password\//);
    expect((await eventsOf({ userId: person.userId })).map((e) => e.action)).toEqual(['account.password_email']);
  });

  it('finds an account by its shop’s name, and lists its places', async () => {
    const person = await signUp();
    const shopId = await newShop(person, 'محل الفردوس');
    const list = await listAccounts({ filter: 'all', search: 'الفردوس', page: 1 });
    expect(list.rows.map((a) => a.id)).toContain(person.userId);
    expect((await accountDetail(person.userId))?.account.places).toMatchObject([{ shopId, nameAr: 'محل الفردوس', role: 'owner', active: true }]);
    expect(await accountDetail(newEmail())).toBeNull();
  });
});

describe('the overview', () => {
  it('counts the shops and accounts, and names the new shops to help', async () => {
    const person = await signUp();
    const shopId = await newShop(person, 'محل جديد');
    await asOwner((c) => c.query("UPDATE tenants SET created_at = now() - interval '5 days' WHERE id = $1", [shopId]));
    const now = new Date();
    const [row] = (await allShops()).filter((s) => s.id === shopId);
    expect(row && needsHelp(row, now)).toBe(true);
    const overview = await adminOverview(now);
    expect(overview.shops).toBeGreaterThanOrEqual(1);
    expect(overview.accounts).toBeGreaterThanOrEqual(1);
    expect(overview.activation.shops).toBeGreaterThanOrEqual(1);
    expect(overview.toHelp.length).toBeGreaterThan(0);
    expect(overview.toHelp.every((s) => needsHelp(s, now))).toBe(true);
    expect(overview.newest.every((s) => !s.isDemo)).toBe(true);
  });
});
