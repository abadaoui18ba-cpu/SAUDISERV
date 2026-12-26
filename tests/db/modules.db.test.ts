/**
 * The foundation of the business modules, as the app's database role (decisions 385 to 392): who
 * may have one, switching it on and off, what the base says happened, and handing it over once
 * each, whatever is on. The modules here are the test's own.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import { MODULES, TAKES, type ModuleName } from '@/domain/modules';
import { itemPrice } from '@/domain/order';
import type { Role } from '@/domain/roles';
import { audit } from '@/server/audit';
import { saveDirectGarment } from '@/server/catalog';
import { catchUp, catchUpAll, deliverEvent } from '@/server/modules/delivery';
import { emit } from '@/server/modules/events';
import { assertModule, ModuleOffError, moduleStates, portOf, switchModule } from '@/server/modules/gate';
import { PORTS, type Ports } from '@/server/modules/registry';
import { cancelOrder, createOrder } from '@/server/orders';
import { correctPayment, handOver, recordPayment } from '@/server/payments';
import { advancePiece, movePieceBack } from '@/server/production';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/permissions';
import { asOwner, createShop, dropShops, notBuilt, type TestShop } from './helpers';

const shops: string[] = [];
afterAll(() => dropShops(shops));

interface Shop extends TestShop {
  owner: Viewer;
  reception: Viewer;
  abaya: string;
}

/** A shop in its free days, registered for VAT, that makes abayas. Its first rows' events are cleared away by date: they carry the time it was made. */
async function newShop(label: string): Promise<Shop> {
  const shop = await createShop(label);
  shops.push(shop.tenantId);
  const viewer = async (role: Role): Promise<Viewer> => {
    const staff = await withTenant(shop.tenantId, (tx) => tx.staff.create({ data: { branchId: shop.branchId, nameAr: `موظف ${role}`, role } }));
    return {
      userId: randomUUID(), sessionId: 'test', mobile: null, email: null, tenantId: shop.tenantId, staffId: staff.id, role,
      branchId: shop.branchId, nameAr: staff.nameAr, nameEn: null, shopNameAr: 'محل', shopNameEn: null, isDemo: false,
    };
  };
  const owner = await viewer('owner');
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error('garment');
  await withTenant(shop.tenantId, (tx) => tx.tenant.update({ where: { id: shop.tenantId }, data: { vatNumber: '300000000000003' } }));
  await withTenant(shop.tenantId, (tx) => tx.branch.update({ where: { id: shop.branchId }, data: { address: 'حي العليا، الرياض' } }));
  return { ...shop, owner, reception: await viewer('reception'), abaya: garment.id };
}

/** Takes an abaya order with a deposit. */
async function takeOrder(shop: Shop): Promise<{ id: string; itemId: string }> {
  const total = itemPrice({ base: 36_000, addOns: [], quantity: 1, rush: false, rushPercent: 30, free: false }).total;
  const taken = await createOrder(shop.reception, {
    customerId: shop.customerId, profileId: shop.profileId, branchId: shop.branchId, source: { kind: 'garment', garmentTypeId: shop.abaya, addOnIds: [] },
    quantity: 1, rush: false, note: null, promisedOn: addDays(riyadhDay(new Date()), 10), shownTotal: total, deposit: { amount: 10_000, method: 'cash' }, fitting: null, delivery: null,
  });
  if (!taken.ok) throw new Error(JSON.stringify(taken));
  const item = await withTenant(shop.tenantId, (tx) => tx.orderItem.findFirstOrThrow({ where: { orderId: taken.id }, select: { id: true } }));
  return { id: taken.id, itemId: item.id };
}

/** An abaya taken and cut: the row of its timeline that the event "the cutting is done" names. */
async function cutOrder(shop: Shop): Promise<string> {
  const o = await takeOrder(shop);
  for (const stage of ['new', 'cut'] as const) expect(await advancePiece(shop.owner, o.itemId, stage)).toMatchObject({ ok: true });
  return (await withTenant(shop.tenantId, (tx) => tx.orderEvent.findFirstOrThrow({ where: { itemId: o.itemId, kind: 'stage_done', stage: 'cut' }, select: { id: true } }))).id;
}

const STAGES = ['new', 'cut', 'sew', 'fin', 'qc'] as const;

/** An order from the counter to the customer's hands: taken, paid, made (one stage twice), handed over. */
async function journey(shop: Shop): Promise<string> {
  const o = await takeOrder(shop);
  expect(await recordPayment(shop.reception, o.id, 6_000, 'mada')).toMatchObject({ ok: true });
  for (const stage of STAGES) {
    expect(await advancePiece(shop.owner, o.itemId, stage)).toMatchObject({ ok: true });
    if (stage === 'cut') {
      expect(await movePieceBack(shop.owner, o.itemId, 'sew')).toMatchObject({ ok: true });
      expect(await advancePiece(shop.owner, o.itemId, 'cut')).toMatchObject({ ok: true });
    }
  }
  const { pickupCode } = await withTenant(shop.tenantId, (tx) => tx.order.findUniqueOrThrow({ where: { id: o.id }, select: { pickupCode: true } }));
  expect(await handOver(shop.reception, o.id, { code: pickupCode, paid: 20_000, method: 'cash', owe: false })).toMatchObject({ ok: true });
  return o.id;
}

type Said = { id: string; kind: string; entityId: string };
/** The events the services wrote, without the one createShop() makes. */
const said = async (shop: Shop): Promise<Said[]> =>
  withTenant(shop.tenantId, (tx) => tx.shopEvent.findMany({ where: { takes: { none: { module: 'test' } } }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { id: true, kind: true, entityId: true } }));
const takesOf = (shop: Shop) => withTenant(shop.tenantId, (tx) => tx.eventTake.findMany({ where: { module: { not: 'test' } }, select: { module: true, eventId: true } }));
const count = (kinds: string[]) => Object.fromEntries([...new Set(kinds)].sort().map((k) => [k, kinds.filter((x) => x === k).length]));

/** Every module built: each writes a line in the shop's own record when it takes an event. */
const ALL: Ports = Object.fromEntries(
  MODULES.map((m) => [m, { take: (tx, event) => audit(tx, { actorId: null, action: `test.${m}`, entity: event.kind, entityId: event.entityId }) } satisfies Ports[ModuleName]]),
);
const didOf = (shop: Shop, module: ModuleName) => withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { action: `test.${module}` }, select: { entity: true, entityId: true } }));

const switchOn = async (shop: Shop, module: ModuleName, at = new Date()) => expect(await switchModule(shop.owner, module, true, at, ALL)).toEqual({ ok: true });
const later = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Khayt today', () => {
  it('has e-invoicing, once it is set up, the stock, purchasing, the accounts and people: no other can be switched on, and a service of one refuses', async () => {
    expect(Object.keys(PORTS)).toEqual(['einv', 'stock', 'buy', 'books', 'team', 'reach']);
    const shop = await newShop('بلا أقسام');
    await withTenant(shop.tenantId, async (tx) => {
      for (const m of MODULES) {
        expect((await moduleStates(tx))[m]).toEqual({ built: ['stock', 'buy', 'books', 'team', 'reach'].includes(m), inPlan: true, on: false, running: false });
        await expect(assertModule(tx, m)).rejects.toThrow(ModuleOffError);
        expect(await portOf(tx, m)).toBeNull();
      }
    });
    expect(await notBuilt('reach', () => switchModule(shop.owner, 'reach', true))).toEqual({ ok: false, reason: 'notBuilt' });
    expect(await catchUpAll()).toEqual({ taken: 0, failed: 0 });
  });
});

describe('switching a module', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await newShop('مفاتيح');
  });
  const states = (now = new Date()) => withTenant(shop.tenantId, (tx) => moduleStates(tx, now, ALL));

  it('is the owner’s, and written in the shop’s record', async () => {
    await expect(switchModule(shop.reception, 'stock', true, new Date(), ALL)).rejects.toThrow(PermissionError);
    await switchOn(shop, 'stock');
    expect((await states()).stock).toEqual({ built: true, inPlan: true, on: true, running: true });
    expect((await states()).books.running).toBe(false);
    await withTenant(shop.tenantId, async (tx) => {
      await assertModule(tx, 'stock', new Date(), ALL);
      expect(await portOf(tx, 'stock', new Date(), ALL)).toBe(ALL.stock);
      expect(await portOf(tx, 'books', new Date(), ALL)).toBeNull();
    });
    expect(await switchModule(shop.owner, 'stock', false, new Date(), ALL)).toEqual({ ok: true });
    expect((await states()).stock.running).toBe(false);
    const log = await withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { action: { startsWith: 'module.' } }, orderBy: { at: 'asc' }, select: { action: true, actorId: true, after: true } }));
    expect(log).toEqual(['module.on', 'module.off'].map((action) => ({ action, actorId: shop.owner.staffId, after: { module: 'stock' } })));
  });

  it('happens once when pressed twice at once', async () => {
    await Promise.all([switchOn(shop, 'reach'), switchOn(shop, 'reach')]);
    expect(await withTenant(shop.tenantId, (tx) => tx.tenantModule.count({ where: { module: 'reach' } }))).toBe(1);
  });

  it('needs the plan: what is paid for while the paid time runs, none once locked', async () => {
    const now = new Date();
    const plan = (days: number, packModules: string[]) =>
      withTenant(shop.tenantId, (tx) => tx.tenant.update({ where: { id: shop.tenantId }, data: { trialStartsAt: new Date(now.getTime() - 9 * 86_400_000), trialEndsAt: new Date(now.getTime() - 2 * 86_400_000), paidUntil: new Date(now.getTime() + days * 86_400_000), packModules } }));
    await plan(30, ['team']);
    expect(await switchModule(shop.owner, 'books', true, now, ALL)).toEqual({ ok: false, reason: 'notInPlan' });
    expect(await switchModule(shop.owner, 'team', true, now, ALL)).toEqual({ ok: true });
    // Switched on in the free days, and not in the plan bought: it stops, and can still be switched off.
    expect((await states()).reach).toEqual({ built: true, inPlan: false, on: true, running: false });
    expect(await switchModule(shop.owner, 'reach', false, now, ALL)).toEqual({ ok: true });
    await plan(-1, ['team']);
    expect((await states()).team.running).toBe(false);
  });
});

describe('what the base says happened', () => {
  it('is every step of an order, once, by the row that holds the rest', async () => {
    const shop = await newShop('أحداث');
    const orderId = await journey(shop);
    const events = await said(shop);
    expect(count(events.map((e) => e.kind))).toEqual({ 'invoice.issued': 1, 'order.handed_over': 1, 'order.taken': 1, 'payment.recorded': 3, 'piece.stage_done': 4 });
    const ids = (kind: string) => events.filter((e) => e.kind === kind).map((e) => e.entityId).sort();
    expect(ids('order.taken')).toEqual([orderId]);
    await withTenant(shop.tenantId, async (tx) => {
      const rows = await tx.payment.findMany({ where: { orderId }, select: { id: true, amount: true } });
      expect(rows.reduce((sum, r) => sum + r.amount, 0)).toBe(36_000);
      expect(ids('payment.recorded')).toEqual(rows.map((r) => r.id).sort());
      expect(ids('invoice.issued')).toEqual((await tx.invoice.findMany({ where: { orderId }, select: { id: true } })).map((r) => r.id));
      const done = await tx.orderEvent.findMany({ where: { id: { in: ids('piece.stage_done') } }, select: { stage: true } });
      expect(done.map((d) => d.stage).sort()).toEqual(['cut', 'fin', 'qc', 'sew']);
    });
  });

  it('is a correction, a refund and a credit note too', async () => {
    const shop = await newShop('تصحيح');
    const o = await takeOrder(shop);
    const deposit = await withTenant(shop.tenantId, (tx) => tx.payment.findFirstOrThrow({ where: { orderId: o.id }, select: { id: true } }));
    expect(await correctPayment(shop.owner, o.id, deposit.id, { amount: 9_000, method: 'mada', reason: 'مبلغ خطأ' })).toMatchObject({ ok: true });
    expect(await cancelOrder(shop.owner, o.id, { reason: 'ألغى العميل', refund: { amount: 9_000, method: 'mada' } })).toMatchObject({ ok: true });
    const events = await said(shop);
    expect(count(events.map((e) => e.kind))).toEqual({ 'invoice.issued': 2, 'order.cancelled': 1, 'order.taken': 1, 'payment.recorded': 4 });
    // The accounts, from the events alone, come to what the drawer holds.
    const ids = events.filter((e) => e.kind === 'payment.recorded').map((e) => e.entityId);
    const sum = await withTenant(shop.tenantId, (tx) => tx.payment.aggregate({ where: { id: { in: ids } }, _sum: { amount: true } }));
    expect(sum._sum.amount).toBe(0);
  });

  it('is said only if it happened', async () => {
    const shop = await newShop('تراجع');
    await expect(
      withTenant(shop.tenantId, async (tx) => {
        await emit(tx, 'order.taken', shop.orderId, new Date());
        throw new Error('undone');
      }),
    ).rejects.toThrow('undone');
    expect(await said(shop)).toEqual([]);
  });

  it('goes to the queue only for a module that is on and takes it, with ids only', async () => {
    const shop = await newShop('طابور');
    const jobs = () =>
      asOwner(async (c) => (await c.query<{ name: string; data: object }>("SELECT name, data FROM pgboss.job WHERE name LIKE 'modules.%' AND data->>'tenantId' = $1 ORDER BY created_on", [shop.tenantId])).rows);
    await takeOrder(shop);
    expect(await jobs()).toEqual([]);
    await switchOn(shop, 'books');
    await takeOrder(shop);
    const last = (await said(shop)).filter((e) => e.kind === 'payment.recorded').at(-1);
    expect(await jobs()).toEqual([
      { name: 'modules.catch-up', data: { tenantId: shop.tenantId, module: 'books' } },
      { name: 'modules.event', data: { tenantId: shop.tenantId, eventId: last?.id } },
    ]);
  });
});

describe('an order from the counter to the customer', () => {
  const combinations: [string, ModuleName[]][] = [['with every module', [...MODULES]], ['with none', []], ...MODULES.map((m): [string, ModuleName[]] => [`with ${m} alone`, [m]])];
  it.each(combinations)('goes the same way %s, and each that is on takes its own events', async (_, on) => {
    const shop = await newShop('رحلة');
    for (const m of on) await switchOn(shop, m);
    await later();
    await journey(shop);
    const events = await said(shop);
    expect(count(events.map((e) => e.kind))).toEqual({ 'invoice.issued': 1, 'order.handed_over': 1, 'order.taken': 1, 'payment.recorded': 3, 'piece.stage_done': 4 });
    for (const e of events) await deliverEvent(shop.tenantId, e.id, new Date(), ALL);
    // A second time, and the night's round after it, change nothing.
    for (const e of events) expect(await deliverEvent(shop.tenantId, e.id, new Date(), ALL)).toEqual([]);
    const takes = await takesOf(shop);
    for (const m of MODULES) {
      const own = on.includes(m) ? events.filter((e) => (TAKES[m].kinds as readonly string[]).includes(e.kind)) : [];
      expect(takes.filter((t) => t.module === m).map((t) => t.eventId).sort(), m).toEqual(own.map((e) => e.id).sort());
      expect((await didOf(shop, m)).map((d) => d.entityId).sort(), m).toEqual(own.map((e) => e.entityId).sort());
    }
  });
});

describe('handing over', () => {
  it('counts once when two jobs carry the same event at once', async () => {
    const shop = await newShop('مرتان');
    await switchOn(shop, 'books');
    await takeOrder(shop);
    const event = (await said(shop)).find((e) => e.kind === 'payment.recorded');
    const slow: Ports = { books: { take: async (tx, e) => { await later(150); await ALL.books?.take?.(tx, e); } } };
    const both = await Promise.all([1, 2].map(() => deliverEvent(shop.tenantId, event?.id ?? '', new Date(), slow)));
    expect(both.flat()).toEqual(['books']);
    expect(await didOf(shop, 'books')).toHaveLength(1);
  });

  it('undoes the part of a module that fails, leaves the others theirs, and tries again', async () => {
    const shop = await newShop('عطل'), kinds = TAKES.team.kinds;
    // No two modules take the same event today: here another takes the stage too.
    TAKES.team.kinds = ['piece.stage_done'];
    onTestFinished(() => { TAKES.team.kinds = kinds; });
    await switchOn(shop, 'stock');
    await switchOn(shop, 'team');
    await later();
    await cutOrder(shop);
    const event = (await said(shop)).find((e) => e.kind === 'piece.stage_done');
    const broken: Ports = { ...ALL, stock: { take: async (tx, e) => { await ALL.stock?.take?.(tx, e); throw new Error('no cloth'); } } };
    await expect(deliverEvent(shop.tenantId, event?.id ?? '', new Date(), broken)).rejects.toThrow(AggregateError);
    expect((await takesOf(shop)).map((t) => t.module)).toEqual(['team']);
    expect(await didOf(shop, 'stock')).toEqual([]);
    expect(await deliverEvent(shop.tenantId, event?.id ?? '', new Date(), ALL)).toEqual(['stock']);

    // Catching up goes on past an event that fails, and leaves it for the next time.
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    await later();
    const [first, second] = [await cutOrder(shop), await cutOrder(shop)];
    const picky: Ports = { stock: { take: async (tx, e) => { if (e.entityId === first) throw new Error('this one'); await ALL.stock?.take?.(tx, e); } } };
    expect(await catchUp(shop.tenantId, 'stock', new Date(), picky)).toEqual({ taken: 1, failed: 1 });
    quiet.mockRestore();
    expect((await didOf(shop, 'stock')).map((d) => d.entityId)).toContain(second);
    expect(await catchUp(shop.tenantId, 'stock', new Date(), ALL)).toEqual({ taken: 1, failed: 0 });
  });

  it('keeps every riyal for the accounts from before they were on, but starts the stock from its switch', async () => {
    const shop = await newShop('انتظار');
    await cutOrder(shop);
    await later();
    await switchOn(shop, 'books');
    await switchOn(shop, 'stock');
    expect(await catchUp(shop.tenantId, 'books', new Date(), ALL)).toEqual({ taken: 1, failed: 0 });
    expect(await catchUp(shop.tenantId, 'stock', new Date(), ALL)).toEqual({ taken: 0, failed: 0 });

    // While both are off, nothing is handed over; the accounts then get it, and the stock doesn't.
    await later();
    for (const m of ['books', 'stock'] as const) await switchModule(shop.owner, m, false, new Date(), ALL);
    await later();
    await cutOrder(shop);
    for (const e of await said(shop)) expect(await deliverEvent(shop.tenantId, e.id, new Date(), ALL)).toEqual([]);
    expect(await catchUp(shop.tenantId, 'books', new Date(), ALL)).toEqual({ taken: 0, failed: 0 });
    await later();
    for (const m of ['books', 'stock'] as const) await switchOn(shop, m);
    expect(await catchUp(shop.tenantId, 'books', new Date(), ALL)).toEqual({ taken: 1, failed: 0 });
    expect(await catchUp(shop.tenantId, 'stock', new Date(), ALL)).toEqual({ taken: 0, failed: 0 });
  });

  it('hands what a module missed while it was on: a lost job, or a time without its plan', async () => {
    const shop = await newShop('ضائع');
    await switchOn(shop, 'stock');
    await later();
    await cutOrder(shop);
    await switchModule(shop.owner, 'stock', false, new Date(), ALL);
    await later();
    await switchOn(shop, 'stock');
    const plan = (packModules: string[]) =>
      withTenant(shop.tenantId, (tx) => tx.tenant.update({ where: { id: shop.tenantId }, data: { paidUntil: new Date(Date.now() + 86_400_000), packModules } }));
    await plan([]);
    expect(await catchUp(shop.tenantId, 'stock', new Date(), ALL)).toEqual({ taken: 0, failed: 0 });
    await plan(['stock']);
    expect(await catchUp(shop.tenantId, 'stock', new Date(), ALL)).toEqual({ taken: 1, failed: 0 });
  });

  it('has all that waits taken at once, where it makes no difference which event it is', async () => {
    const shop = await newShop('دفعة واحدة');
    for (let i = 0; i < 3; i += 1) await takeOrder(shop);
    await switchOn(shop, 'books');
    const payments = (await said(shop)).filter((e) => e.kind === 'payment.recorded'), told: string[] = [];
    let broken = true;
    const ports: Ports = { books: { atOnce: ['payment.recorded'], take: async (_, e) => { if (broken) throw new Error('not now'); told.push(e.entityId); } } };
    // One that fails takes none of them, and none is handed over by itself meanwhile.
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await catchUp(shop.tenantId, 'books', new Date(), ports)).toEqual({ taken: 0, failed: 1 });
    quiet.mockRestore();
    expect(await takesOf(shop)).toEqual([]);
    broken = false;
    expect(await catchUp(shop.tenantId, 'books', new Date(), ports)).toEqual({ taken: 3, failed: 0 });
    expect(told).toEqual([payments.at(-1)?.entityId]);
    expect((await takesOf(shop)).map((t) => t.eventId).sort()).toEqual(payments.map((e) => e.id).sort());
    expect(await catchUp(shop.tenantId, 'books', new Date(), ports)).toEqual({ taken: 0, failed: 0 });
    expect(told).toHaveLength(1);
  });

  it('leaves an event with a module that has no use for it yet', async () => {
    const shop = await newShop('بلا عمل');
    await switchOn(shop, 'books');
    await takeOrder(shop);
    const event = (await said(shop)).find((e) => e.kind === 'payment.recorded');
    expect(await deliverEvent(shop.tenantId, event?.id ?? '', new Date(), { books: {} })).toEqual([]);
    expect(await catchUp(shop.tenantId, 'books', new Date(), { books: {} })).toEqual({ taken: 0, failed: 0 });
    expect(await deliverEvent(shop.tenantId, randomUUID(), new Date(), ALL)).toEqual([]);
  });
});
