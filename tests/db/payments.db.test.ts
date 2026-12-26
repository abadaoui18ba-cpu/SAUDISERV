/**
 * Money at the counter through the real services, as the app's database role (brief section 5,
 * rules 9 and 10): payments after the deposit, handing an order over with its pickup code and
 * the balance paid or owed, the open balances, each showroom's daily cash close, and who may do
 * what.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import { drawerDay } from '@/domain/payment';
import type { Role } from '@/domain/roles';
import { saveDirectGarment } from '@/server/catalog';
import { cashDrawer, closeDay, drawersToPayFrom, payFromDrawer, PAYMENTS_SHOWN, putBackInDrawer } from '@/server/drawer';
import { bookFitting, cancelOrder, createOrder, fittingsWeek, getOrder, openBalances, type NewOrderInput } from '@/server/orders';
import { correctPayment, handOver, recordPayment, type HandOverInput } from '@/server/payments';
import { linkToken } from '@/server/link-tokens';
import { openReceipt } from '@/server/receipts';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { asOwner, createShop, dropShops, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;
let reception: Viewer;
let driver: Viewer;
let tailor: Viewer;
let foreign: Viewer;
/** A showroom of its own for the cash close: the test shop's first one closed its drawer today. */
let room: string;
let abaya: string;

const today = () => riyadhDay(new Date());
/** The day a drawer is closed for: until 5 am, the evening before (decision 353). */
const drawerToday = () => drawerDay(new Date());
const ABAYA = 36_000;
const MM = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };

async function viewerAs(s: TestShop, role: Role): Promise<Viewer> {
  const staff = await withTenant(s.tenantId, (tx) => tx.staff.create({ data: { branchId: s.branchId, nameAr: `موظف ${role}`, role } }));
  return {
    userId: randomUUID(),
    sessionId: 'test',
    mobile: '+966500000000',
    email: null,
    tenantId: s.tenantId,
    staffId: staff.id,
    role,
    branchId: s.branchId,
    nameAr: staff.nameAr,
    nameEn: null,
    shopNameAr: 'محل',
    shopNameEn: null,
    isDemo: false,
  };
}

/** An abaya for a new customer at a showroom, with a deposit. */
async function abayaOrder(branchId: string, deposit: { amount: number; method: string } | null = { amount: 10_000, method: 'cash' }) {
  const person = await withTenant(shop.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: { name: 'سعد الدوسري', nameKey: 'سعد الدوسري', mobile: `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, homeBranchId: branchId },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name: 'سعد الدوسري', relation: 'self' } });
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: shop.staffId, source: 'body', ...MM } });
    return { customerId: customer.id, profileId: profile.id };
  });
  const input: NewOrderInput = {
    ...person,
    branchId,
    source: { kind: 'garment', garmentTypeId: abaya, addOnIds: [] },
    quantity: 1,
    rush: false,
    note: null,
    promisedOn: addDays(today(), 7),
    shownTotal: ABAYA,
    deposit,
    fitting: null,
    delivery: null,
  };
  const result = await createOrder(reception, input);
  if (!result.ok) throw new Error(`order not taken: ${JSON.stringify(result)}`);
  const view = await getOrder(owner, String(result.number));
  if (!view) throw new Error('order not found');
  return { id: result.id, number: result.number, pickupCode: view.pickupCode };
}

const ready = (orderId: string) =>
  withTenant(shop.tenantId, async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { stage: 'ready' } });
    await tx.orderItem.updateMany({ where: { orderId }, data: { stage: 'ready' } });
  });

const hand = (code: string, over: Partial<HandOverInput> = {}): HandOverInput => ({ code, paid: null, method: null, owe: false, ...over });

const eventsOf = (orderId: string) =>
  withTenant(shop.tenantId, (tx) => tx.orderEvent.findMany({ where: { orderId }, orderBy: [{ at: 'asc' }, { id: 'asc' }], select: { kind: true, data: true, staffId: true } }));

const auditOf = (entityId: string) =>
  withTenant(shop.tenantId, (tx) => tx.auditLog.findMany({ where: { entityId }, orderBy: { at: 'asc' }, select: { action: true, actorId: true, after: true } }));

beforeAll(async () => {
  [shop, other] = [await createShop('P1'), await createShop('P2')];
  [owner, reception, driver, tailor] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(shop, 'driver'), await viewerAs(shop, 'tailor')];
  foreign = await viewerAs(other, 'owner');
  room = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض الاختبار', kind: 'showroom' } }))).id;
  const garment = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!garment.ok) throw new Error(JSON.stringify(garment));
  abaya = garment.id;
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('payments after the deposit', () => {
  it('takes any amount up to the balance, on the timeline and in the audit log', async () => {
    const o = await abayaOrder(shop.branchId);
    expect(await recordPayment(reception, o.id, 6_000, 'mada')).toEqual({ ok: true, number: o.number, balance: ABAYA - 16_000 });
    expect(await recordPayment(driver, o.id, 5_000, 'bank_transfer')).toEqual({ ok: true, number: o.number, balance: ABAYA - 21_000 });

    const view = await getOrder(owner, String(o.number));
    expect(view).toMatchObject({ paid: 21_000, balance: ABAYA - 21_000 });
    expect(view?.payments.map((p) => [p.kind, p.method, p.amount])).toEqual([
      ['deposit', 'cash', 10_000],
      ['payment', 'mada', 6_000],
      ['payment', 'bank_transfer', 5_000],
    ]);
    const events = await eventsOf(o.id);
    expect(events.filter((e) => e.kind === 'paid').map((e) => e.data)).toEqual([
      { amount: 6_000, method: 'mada' },
      { amount: 5_000, method: 'bank_transfer' },
    ]);
    const log = (await auditOf(o.id)).filter((a) => a.action === 'payment.created');
    expect(log.map((a) => (a.after as { kind: string }).kind)).toEqual(['deposit', 'payment', 'payment']);
    expect(log[1]).toMatchObject({ actorId: reception.staffId, after: { number: o.number, kind: 'payment', method: 'mada', amount: 6_000 } });
    expect(log[2]).toMatchObject({ actorId: driver.staffId, after: { number: o.number, kind: 'payment', method: 'bank_transfer', amount: 5_000 } });
  });

  it('refuses more than the balance, nothing, an unknown method, and a paid or cancelled order', async () => {
    const o = await abayaOrder(shop.branchId);
    expect(await recordPayment(reception, o.id, ABAYA, 'cash')).toEqual({ ok: false, reason: 'tooMuch' });
    expect(await recordPayment(reception, o.id, 0, 'cash')).toEqual({ ok: false, reason: 'amount' });
    expect(await recordPayment(reception, o.id, null, 'cash')).toEqual({ ok: false, reason: 'amount' });
    expect(await recordPayment(reception, o.id, 10.5, 'cash')).toEqual({ ok: false, reason: 'amount' });
    expect(await recordPayment(reception, o.id, 1_000, 'cheque')).toEqual({ ok: false, reason: 'method' });
    expect(await recordPayment(reception, o.id, ABAYA - 10_000, 'cash')).toMatchObject({ ok: true, balance: 0 });
    expect(await recordPayment(reception, o.id, 100, 'cash')).toEqual({ ok: false, reason: 'nothingDue' });

    const cancelled = await abayaOrder(shop.branchId, null);
    expect(await cancelOrder(owner, cancelled.id, { reason: 'غيّر رأيه', refund: null })).toMatchObject({ ok: true });
    expect(await recordPayment(reception, cancelled.id, 1_000, 'cash')).toEqual({ ok: false, reason: 'cancelled' });
    expect(await recordPayment(reception, randomUUID(), 1_000, 'cash')).toEqual({ ok: false, reason: 'notFound' });
    expect(await recordPayment(reception, 'not-an-id', 1_000, 'cash')).toEqual({ ok: false, reason: 'notFound' });
  });

  it('is for those who take payments, in their own shop', async () => {
    const o = await abayaOrder(shop.branchId);
    await expect(recordPayment(tailor, o.id, 1_000, 'cash')).rejects.toBeInstanceOf(PermissionError);
    expect(await recordPayment(foreign, o.id, 1_000, 'cash')).toEqual({ ok: false, reason: 'notFound' });
    expect((await getOrder(owner, String(o.number)))?.paid).toBe(10_000);
  });
});


describe('correcting a payment (decision 348)', () => {
  const paymentsOf = async (viewer: Viewer, number: number) => (await getOrder(viewer, String(number)))?.payments ?? [];
  const fix = (amount: number | null, method = 'cash', reason = 'صفر زائد') => ({ amount, method, reason });

  it('takes the wrong one back, records what was received, and keeps the whole story', async () => {
    const o = await abayaOrder(shop.branchId, { amount: 30_000, method: 'cash' });
    const [wrong] = await paymentsOf(reception, o.number);
    expect(wrong).toMatchObject({ corrected: false, note: null, correction: { limit: ABAYA, closedOn: null } });
    // Whoever recorded it corrects it the same day.
    expect(await correctPayment(reception, o.id, wrong!.id, fix(3_000, 'mada', '  صفر   زائد '))).toEqual({ ok: true, number: o.number, balance: ABAYA - 3_000 });

    const view = await getOrder(owner, String(o.number));
    expect(view).toMatchObject({ paid: 3_000, balance: ABAYA - 3_000 });
    expect(view?.payments.map((p) => [p.kind, p.method, p.amount, p.corrected, p.note, p.correction !== null])).toEqual([
      ['deposit', 'cash', 30_000, true, null, false],
      ['correction', 'cash', -30_000, false, 'صفر زائد', false],
      ['deposit', 'mada', 3_000, false, null, true],
    ]);
    const said = { from: { amount: 30_000, method: 'cash' }, to: { amount: 3_000, method: 'mada' } };
    expect((await eventsOf(o.id)).find((e) => e.kind === 'payment_corrected')).toMatchObject({ staffId: reception.staffId, data: said });
    expect(view?.events.find((e) => e.detail.kind === 'payment_corrected')?.detail).toEqual({ kind: 'payment_corrected', ...said, reason: 'صفر زائد' });
    expect((await auditOf(o.id)).find((a) => a.action === 'payment.corrected')).toMatchObject({
      actorId: reception.staffId,
      after: { number: o.number, amount: 3_000, method: 'mada', reason: 'صفر زائد' },
    });
  });

  it('records nothing in its place when nothing was received, and the customer reads only what came in', async () => {
    const o = await abayaOrder(shop.branchId, { amount: 10_000, method: 'cash' });
    expect(await recordPayment(reception, o.id, 5_000, 'mada')).toMatchObject({ ok: true });
    const [deposit, second] = await paymentsOf(owner, o.number);
    expect(await correctPayment(owner, o.id, second!.id, fix(0, 'mada', 'على طلب آخر'))).toEqual({ ok: true, number: o.number, balance: ABAYA - 10_000 });
    expect((await paymentsOf(owner, o.number)).map((p) => p.amount)).toEqual([10_000, 5_000, -5_000]);
    expect(await correctPayment(owner, o.id, deposit!.id, fix(9_000))).toMatchObject({ ok: true, balance: ABAYA - 9_000 });

    const link = await withTenant(shop.tenantId, (tx) => tx.orderLink.findFirstOrThrow({ where: { orderId: o.id, revokedAt: null }, select: { id: true } }));
    const receipt = await openReceipt(linkToken('order', link.id));
    expect(receipt?.order).toMatchObject({ paid: 9_000, balance: ABAYA - 9_000, payments: [{ kind: 'deposit', method: 'cash', amount: 9_000, at: deposit!.at }] });
    expect(JSON.stringify(receipt)).not.toContain('على طلب آخر');
  });

  it('is up to what the order still costs, must change something, and says why', async () => {
    const o = await abayaOrder(shop.branchId, { amount: 10_000, method: 'cash' });
    expect(await recordPayment(reception, o.id, 20_000, 'cash')).toMatchObject({ ok: true });
    const [deposit, second] = await paymentsOf(owner, o.number);
    expect(second!.correction?.limit).toBe(ABAYA - 10_000);
    expect(await correctPayment(owner, o.id, second!.id, fix(ABAYA - 10_000 + 1))).toEqual({ ok: false, reason: 'tooMuch', limit: ABAYA - 10_000 });
    expect(await correctPayment(owner, o.id, second!.id, fix(20_000, 'cash'))).toEqual({ ok: false, reason: 'same' });
    expect(await correctPayment(owner, o.id, second!.id, fix(null))).toEqual({ ok: false, reason: 'amount' });
    expect(await correctPayment(owner, o.id, second!.id, fix(-1))).toEqual({ ok: false, reason: 'amount' });
    expect(await correctPayment(owner, o.id, second!.id, fix(2_000, 'cheque'))).toEqual({ ok: false, reason: 'method' });
    expect(await correctPayment(owner, o.id, second!.id, fix(2_000, 'cash', '   '))).toEqual({ ok: false, reason: 'reason' });
    expect(await correctPayment(owner, o.id, second!.id, fix(2_000, 'cash', 'x'.repeat(201)))).toEqual({ ok: false, reason: 'reason' });
    expect((await paymentsOf(owner, o.number)).length).toBe(2);

    // Once: neither the corrected payment, nor its correction, nor a payment of another order.
    expect(await correctPayment(owner, o.id, second!.id, fix(2_000))).toMatchObject({ ok: true, balance: ABAYA - 12_000 });
    expect(await correctPayment(owner, o.id, second!.id, fix(3_000))).toEqual({ ok: false, reason: 'gone' });
    const back = (await paymentsOf(owner, o.number)).find((p) => p.kind === 'correction');
    expect(await correctPayment(owner, o.id, back!.id, fix(3_000))).toEqual({ ok: false, reason: 'gone' });
    const another = await abayaOrder(shop.branchId);
    expect(await correctPayment(owner, another.id, deposit!.id, fix(3_000))).toEqual({ ok: false, reason: 'gone' });
    expect(await correctPayment(owner, o.id, 'not-an-id', fix(3_000))).toEqual({ ok: false, reason: 'notFound' });
    expect(await cancelOrder(owner, another.id, { reason: 'غيّر رأيه', refund: { amount: 10_000, method: 'cash' } })).toMatchObject({ ok: true });
    const [paid, refund] = await paymentsOf(owner, another.number);
    expect(paid?.correction).toBeNull();
    for (const p of [paid, refund]) expect(await correctPayment(owner, another.id, p!.id, fix(3_000))).toEqual({ ok: false, reason: 'gone' });
  });

  it('is for whoever recorded it, that day and before the drawer is closed; for the owner always', async () => {
    const branch = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض التصحيح', kind: 'showroom' } }))).id;
    const o = await abayaOrder(branch, { amount: 20_000, method: 'cash' });
    const [deposit] = await paymentsOf(driver, o.number);
    expect(deposit!.correction).toBeNull();
    expect(await correctPayment(driver, o.id, deposit!.id, fix(2_000))).toEqual({ ok: false, reason: 'notYours' });
    await expect(correctPayment(tailor, o.id, deposit!.id, fix(2_000))).rejects.toBeInstanceOf(PermissionError);
    expect(await correctPayment(foreign, o.id, deposit!.id, fix(2_000))).toEqual({ ok: false, reason: 'notFound' });

    // Recorded yesterday: no longer the front desk's to change.
    const yesterday = await withTenant(shop.tenantId, (tx) =>
      tx.payment.create({ data: { orderId: o.id, branchId: branch, at: new Date(Date.now() - 86_400_000), kind: 'payment', method: 'cash', amount: 1_000, staffId: reception.staffId } }),
    );
    expect((await paymentsOf(reception, o.number)).map((p) => p.correction !== null)).toEqual([false, true]);
    expect(await correctPayment(reception, o.id, yesterday.id, fix(2_000))).toEqual({ ok: false, reason: 'notYours' });

    // Once the drawer is closed over them, only the owner; the next close shows the difference the other way.
    expect(await closeDay(owner, branch, { opening: 0, counted: 3_000, kept: 3_000, reason: 'ناقص 180', cash: 21_000 })).toEqual({ ok: true, difference: -18_000 });
    expect((await paymentsOf(owner, o.number)).map((p) => p.correction?.closedOn)).toEqual([drawerToday(), drawerToday()]);
    expect(await correctPayment(reception, o.id, deposit!.id, fix(2_000))).toEqual({ ok: false, reason: 'notYours' });
    expect(await correctPayment(owner, o.id, deposit!.id, fix(2_000))).toMatchObject({ ok: true });
    const next = await cashDrawer(owner, branch);
    expect(next).toMatchObject({ openingFloat: 3_000, totals: { cashIn: 2_000, cashOut: 20_000 }, cash: -18_000, expected: -15_000 });
    expect(next.payments.map((p) => [p.kind, p.amount, p.corrected, p.note])).toEqual([
      ['correction', -20_000, false, 'صفر زائد'],
      ['deposit', 2_000, false, null],
    ]);
  });

  it('leaves the drawer as the money is, when it is corrected before the close, and what a customer owes after the handover', async () => {
    const branch = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض رابع', kind: 'showroom' } }))).id;
    const o = await abayaOrder(branch, { amount: 30_000, method: 'cash' });
    await ready(o.id);
    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: 6_000, method: 'mada' }))).toMatchObject({ ok: true, owed: 0 });
    const [deposit] = await paymentsOf(reception, o.number);
    expect(await correctPayment(reception, o.id, deposit!.id, fix(3_000))).toMatchObject({ ok: true, balance: 27_000 });
    expect((await cashDrawer(owner, branch)).totals).toEqual({ cashIn: 3_000, cashOut: 0, paidOut: 0, mada: 6_000, bank: 0 });
    expect((await openBalances(owner, branch)).items.map((i) => [i.number, i.balance])).toEqual([[o.number, 27_000]]);
  });

  it('the database keeps the pair whole: a correction names its payment and says why, once', async () => {
    const o = await abayaOrder(shop.branchId, { amount: 10_000, method: 'cash' });
    const [deposit] = await paymentsOf(owner, o.number);
    const entry = { orderId: o.id, branchId: shop.branchId, method: 'cash' as const, staffId: owner.staffId };
    const write = (data: { kind: 'correction' | 'payment'; amount: number; correctsId?: string; note?: string }) =>
      withTenant(shop.tenantId, (tx) => tx.payment.create({ data: { ...entry, ...data } }));
    await expect(write({ kind: 'correction', amount: -10_000 })).rejects.toThrow();
    await expect(write({ kind: 'correction', amount: -10_000, correctsId: deposit!.id })).rejects.toThrow();
    await expect(write({ kind: 'correction', amount: 10_000, correctsId: deposit!.id, note: 'سبب' })).rejects.toThrow();
    await expect(write({ kind: 'payment', amount: 10_000, correctsId: deposit!.id, note: 'سبب' })).rejects.toThrow();
    await expect(write({ kind: 'payment', amount: -10_000 })).rejects.toThrow();
    await write({ kind: 'correction', amount: -10_000, correctsId: deposit!.id, note: 'سبب' });
    await expect(write({ kind: 'correction', amount: -10_000, correctsId: deposit!.id, note: 'سبب' })).rejects.toThrow();
    // What was recorded is never changed.
    await expect(withTenant(shop.tenantId, (tx) => tx.payment.update({ where: { id: deposit!.id }, data: { amount: 1 } }))).rejects.toThrow();
  });
});

describe('handing an order over (rule 9)', () => {
  it('calls off a fitting still to come: the customer has the clothes', async () => {
    const o = await abayaOrder(shop.branchId);
    const day = addDays(today(), 2);
    expect(await bookFitting(reception, o.id, day, '17:00')).toEqual({ ok: true });
    await ready(o.id);
    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: ABAYA - 10_000, method: 'cash' }))).toMatchObject({ ok: true });
    const view = await getOrder(owner, String(o.number));
    expect(view?.fitting).toBeNull();
    const events = await eventsOf(o.id);
    expect(events.map((e) => e.kind).filter((k) => k.startsWith('fitting'))).toEqual(['fitting_booked', 'fitting_cancelled']);
    expect(events.at(-1)?.kind).toBe('handed_over');
    const week = await fittingsWeek(owner, null);
    expect(week.days.flatMap((d) => d.fittings).map((f) => f.number)).not.toContain(o.number);
  });

  it('needs every piece ready and the pickup code; then the balance is paid and every piece delivered', async () => {
    const o = await abayaOrder(shop.branchId);
    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: ABAYA - 10_000, method: 'cash' }))).toEqual({ ok: false, reason: 'notReady' });
    await ready(o.id);
    const wrong = o.pickupCode === '1111' ? '2222' : '1111';
    expect(await handOver(reception, o.id, hand(wrong, { paid: ABAYA - 10_000, method: 'cash' }))).toEqual({ ok: false, reason: 'code' });
    expect(await handOver(reception, o.id, hand('', { paid: ABAYA - 10_000, method: 'cash' }))).toEqual({ ok: false, reason: 'code' });

    // The code as an Arabic keyboard types it.
    const arabic = o.pickupCode.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)] ?? d);
    expect(await handOver(reception, o.id, hand(arabic, { paid: ABAYA - 10_000, method: 'mada' }))).toEqual({ ok: true, number: o.number, owed: 0, receipt: 'queued' });

    const view = await getOrder(owner, String(o.number));
    expect(view).toMatchObject({ state: 'delivered', stage: 'done', balance: 0, paid: ABAYA });
    expect(view?.deliveredAt).toBeInstanceOf(Date);
    expect(view?.items.every((i) => i.stage === 'done')).toBe(true);
    const events = await eventsOf(o.id);
    expect(events.slice(-2)).toEqual([
      { kind: 'paid', data: { amount: ABAYA - 10_000, method: 'mada' }, staffId: reception.staffId },
      { kind: 'handed_over', data: { owed: 0, delivery: false }, staffId: reception.staffId },
    ]);
    // The thank-you with the receipt link waits in the outbox for the worker; what was still
    // waiting from before the handover no longer applies.
    expect(view?.messages.map((m) => [m.kind, m.status, m.note])).toEqual([
      ['delivered', 'queued', null],
      ['confirmed', 'cancelled', 'outdated'],
    ]);
    expect((await auditOf(o.id)).at(-1)).toMatchObject({ action: 'order.handed_over', actorId: reception.staffId, after: { number: o.number, owed: 0, delivery: false } });

    expect(await handOver(reception, o.id, hand(o.pickupCode))).toEqual({ ok: false, reason: 'delivered' });
  });

  it('leaves a balance owed only when the counter says so, with their name (decision 1)', async () => {
    const o = await abayaOrder(shop.branchId);
    await ready(o.id);
    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: 6_000, method: 'cash' }))).toEqual({ ok: false, reason: 'owe' });
    expect(await handOver(reception, o.id, hand(o.pickupCode))).toEqual({ ok: false, reason: 'owe' });
    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: ABAYA, method: 'cash' }))).toEqual({ ok: false, reason: 'tooMuch' });
    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: 6_000, method: 'cheque', owe: true }))).toEqual({ ok: false, reason: 'method' });
    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: 6_000, method: 'cash', owe: true }))).toEqual({ ok: true, number: o.number, owed: ABAYA - 16_000, receipt: 'queued' });

    const view = await getOrder(owner, String(o.number));
    expect(view).toMatchObject({ state: 'delivered', paid: 16_000, balance: ABAYA - 16_000 });
    expect((await eventsOf(o.id)).filter((e) => e.kind === 'handed_over')).toEqual([{ kind: 'handed_over', data: { owed: ABAYA - 16_000, delivery: false }, staffId: reception.staffId }]);

    // What is owed is paid later, at the counter.
    expect(await recordPayment(reception, o.id, ABAYA - 16_000, 'cash')).toMatchObject({ ok: true, balance: 0 });
  });

  it('the driver confirms a delivery and may record what the customer paid them', async () => {
    const o = await abayaOrder(shop.branchId);
    await withTenant(shop.tenantId, (tx) => tx.order.update({ where: { id: o.id }, data: { delivery: true } }));
    await ready(o.id);
    expect(await handOver(driver, o.id, hand(o.pickupCode, { paid: ABAYA - 10_000, method: 'cash' }))).toMatchObject({ ok: true, owed: 0 });
    expect((await eventsOf(o.id)).filter((e) => e.kind === 'handed_over')).toEqual([{ kind: 'handed_over', data: { owed: 0, delivery: true }, staffId: driver.staffId }]);
  });

  it('refuses a cancelled order, and those who don’t hand orders over', async () => {
    const o = await abayaOrder(shop.branchId, null);
    await expect(handOver(tailor, o.id, hand(o.pickupCode, { paid: ABAYA, method: 'cash' }))).rejects.toBeInstanceOf(PermissionError);
    expect(await handOver(foreign, o.id, hand(o.pickupCode, { paid: ABAYA, method: 'cash' }))).toEqual({ ok: false, reason: 'notFound' });
    expect(await cancelOrder(owner, o.id, { reason: 'لم يحضر', refund: null })).toMatchObject({ ok: true });
    await ready(o.id);
    expect(await handOver(reception, o.id, hand(o.pickupCode, { paid: ABAYA, method: 'cash' }))).toEqual({ ok: false, reason: 'cancelled' });
  });

  it('the database refuses an order both delivered and cancelled', async () => {
    const o = await abayaOrder(shop.branchId, null);
    await expect(
      withTenant(shop.tenantId, (tx) => tx.order.update({ where: { id: o.id }, data: { deliveredAt: new Date(), cancelledAt: new Date(), cancelReason: 'x' } })),
    ).rejects.toThrow();
  });
});

describe('open balances', () => {
  it('lists what is owed after handover first, then what is due at pickup, with the sums; only the owner sees it', async () => {
    const branch = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض الأرصدة', kind: 'showroom' } }))).id;
    const due = await abayaOrder(branch);
    const owed = await abayaOrder(branch);
    await ready(owed.id);
    expect(await handOver(reception, owed.id, hand(owed.pickupCode, { owe: true }))).toMatchObject({ ok: true, owed: ABAYA - 10_000 });
    const paid = await abayaOrder(branch, { amount: ABAYA, method: 'mada' });

    const list = await openBalances(owner, branch);
    expect(list.items.map((o) => o.number)).toEqual([owed.number, due.number]);
    expect(list.items.map((o) => o.balance)).toEqual([ABAYA - 10_000, ABAYA - 10_000]);
    expect(list.items.some((o) => o.number === paid.number)).toBe(false);
    expect(list.owed).toEqual({ count: 1, amount: ABAYA - 10_000 });
    expect(list.due).toEqual({ count: 1, amount: ABAYA - 10_000 });
    expect((await openBalances(owner, null)).items.length).toBeGreaterThanOrEqual(2);

    await expect(openBalances(reception, branch)).rejects.toBeInstanceOf(PermissionError);
    expect((await openBalances(foreign, branch)).items).toEqual([]);
  });
});

describe('the daily cash close', () => {
  it('starts from the float the first close says, counts the payments since by method, and keeps the difference with a reason', async () => {
    const first = await cashDrawer(owner, room);
    expect(first).toMatchObject({ branch: { id: room }, last: null, closedToday: false, openingFloat: 0, cash: 0, expected: 0, payments: [], history: [] });

    const a = await abayaOrder(room, { amount: 10_000, method: 'cash' });
    const b = await abayaOrder(room, { amount: 20_000, method: 'mada' });
    expect(await recordPayment(reception, a.id, 5_000, 'bank_transfer')).toMatchObject({ ok: true });
    expect(await recordPayment(reception, b.id, 4_000, 'cash')).toMatchObject({ ok: true });

    const drawer = await cashDrawer(owner, room);
    expect(drawer.totals).toEqual({ cashIn: 14_000, cashOut: 0, paidOut: 0, mada: 20_000, bank: 5_000 });
    expect(drawer).toMatchObject({ cash: 14_000, expected: 14_000 });
    expect(drawer.payments.map((p) => [p.orderNumber, p.kind, p.method, p.amount])).toEqual([
      [a.number, 'deposit', 'cash', 10_000],
      [b.number, 'deposit', 'mada', 20_000],
      [a.number, 'payment', 'bank_transfer', 5_000],
      [b.number, 'payment', 'cash', 4_000],
    ]);
    // Another showroom's payments are not in this drawer.
    expect((await cashDrawer(owner, shop.branchId)).payments.some((p) => p.orderNumber === a.number)).toBe(false);

    const input = { opening: 50_000, counted: 63_000, kept: 50_000, reason: null, cash: 14_000 };
    expect(await closeDay(owner, room, input)).toEqual({ ok: false, reason: 'invalid', problems: { reason: 'required' } });
    expect(await closeDay(owner, room, { ...input, kept: 70_000 })).toMatchObject({ ok: false, reason: 'invalid', problems: { kept: 'keptTooMuch' } });
    expect(await closeDay(owner, room, { ...input, counted: null })).toMatchObject({ ok: false, reason: 'invalid', problems: { counted: 'amount' } });
    expect(await closeDay(owner, room, { ...input, opening: -1 })).toMatchObject({ ok: false, reason: 'invalid', problems: { opening: 'amount' } });
    // A payment taken since the page showed its figures.
    expect(await closeDay(owner, room, { ...input, cash: 10_000, reason: 'فكة' })).toEqual({ ok: false, reason: 'changed' });

    expect(await closeDay(owner, room, { ...input, reason: '  فكة أعطيت مرتين  ' })).toEqual({ ok: true, difference: -1_000 });
    const closed = await cashDrawer(owner, room);
    expect(closed).toMatchObject({ closedToday: true, openingFloat: 50_000, cash: 0, expected: 50_000, payments: [] });
    expect(closed.last).toMatchObject({
      day: drawerToday(),
      openingFloat: 50_000,
      cashIn: 14_000,
      cashOut: 0,
      mada: 20_000,
      bank: 5_000,
      expected: 64_000,
      counted: 63_000,
      difference: -1_000,
      kept: 50_000,
      reason: 'فكة أعطيت مرتين',
      staffNameAr: owner.nameAr,
    });
    const covered = await withTenant(shop.tenantId, (tx) => tx.cashClosePayment.count({ where: { closeId: closed.last?.id } }));
    expect(covered).toBe(4);
    const log = await withTenant(shop.tenantId, (tx) => tx.auditLog.findFirst({ where: { action: 'cash.closed', entityId: room }, select: { actorId: true, after: true } }));
    expect(log).toMatchObject({ actorId: owner.staffId, after: { day: drawerToday(), payments: 4, opening: 50_000, expected: 64_000, counted: 63_000, difference: -1_000, kept: 50_000 } });

    // Once a day; what is paid afterwards waits for the next close, from the float left.
    expect(await closeDay(owner, room, { ...input, opening: null, counted: 50_000, cash: 0 })).toEqual({ ok: false, reason: 'closed' });
    expect(await recordPayment(reception, a.id, 1_000, 'cash')).toMatchObject({ ok: true });
    const next = await cashDrawer(owner, room);
    expect(next).toMatchObject({ closedToday: true, openingFloat: 50_000, cash: 1_000, expected: 51_000 });
    expect(next.payments.map((p) => p.amount)).toEqual([1_000]);
  });

  it('counts every payment of a drawer that is never closed, and lists the latest of them', async () => {
    const branch = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض لا يُقفل', kind: 'showroom' } }))).id, extra = PAYMENTS_SHOWN + 5;
    const o = await abayaOrder(branch, { amount: 100, method: 'cash' });
    await asOwner((c) => c.query(`INSERT INTO payments SELECT (jsonb_populate_record(p, jsonb_build_object('id', gen_random_uuid(), 'at', p.at + n * interval '1 minute'))).* FROM payments p, generate_series(1, $2) n WHERE p.order_id = $1`, [o.id, extra]));
    const drawer = await cashDrawer(owner, branch), times = drawer.payments.map((p) => p.at.getTime());
    expect([drawer.taken, drawer.payments.length, drawer.cash]).toEqual([extra + 1, PAYMENTS_SHOWN, 100 * (extra + 1)]);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.at(-1)! - times[0]!).toBe((PAYMENTS_SHOWN - 1) * 60_000);
    expect(await closeDay(owner, branch, { opening: 0, counted: drawer.cash, kept: 0, reason: null, cash: drawer.cash })).toEqual({ ok: true, difference: 0 });
    expect(await cashDrawer(owner, branch)).toMatchObject({ taken: 0, payments: [], cash: 0 });
  });

  it('a close without a difference needs no reason, and a later close takes its float from the last one', async () => {
    const branch = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض ثالث', kind: 'showroom' } }))).id;
    // Yesterday's close left SAR 20 in the drawer.
    await withTenant(shop.tenantId, (tx) =>
      tx.cashClose.create({
        data: {
          branchId: branch,
          day: new Date(`${addDays(drawerToday(), -1)}T00:00:00.000Z`),
          at: new Date(Date.now() - 86_400_000),
          openingFloat: 0,
          cashIn: 2_000,
          cashOut: 0,
          mada: 0,
          bank: 0,
          expected: 2_000,
          counted: 2_000,
          difference: 0,
          kept: 2_000,
          staffId: owner.staffId,
        },
      }),
    );
    await abayaOrder(branch, { amount: 10_000, method: 'cash' });
    expect(await cashDrawer(owner, branch)).toMatchObject({ closedToday: false, openingFloat: 2_000, cash: 10_000, expected: 12_000 });
    // The float a first close would say is not asked again.
    expect(await closeDay(owner, branch, { opening: 99_000, counted: 12_000, kept: 2_000, reason: null, cash: 10_000 })).toEqual({ ok: true, difference: 0 });
    const close = await withTenant(shop.tenantId, (tx) => tx.cashClose.findFirstOrThrow({ where: { branchId: branch, day: new Date(`${drawerToday()}T00:00:00.000Z`) } }));
    expect(close).toMatchObject({ openingFloat: 2_000, cashIn: 10_000, expected: 12_000, counted: 12_000, difference: 0, kept: 2_000, reason: null });
  });

  it('counts what a showroom took before it was closed for good (decision 353)', async () => {
    const branch = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض أُغلق', kind: 'showroom' } }))).id;
    await abayaOrder(branch, { amount: 10_000, method: 'cash' });
    await withTenant(shop.tenantId, (tx) => tx.branch.update({ where: { id: branch }, data: { active: false } }));
    const drawer = await cashDrawer(owner, branch);
    expect(drawer).toMatchObject({ branch: { id: branch }, cash: 10_000 });
    expect(drawer.branches.map((b) => b.id)).toContain(branch);
    expect(await closeDay(owner, branch, { opening: null, counted: 10_000, kept: null, reason: null, cash: 10_000 })).toEqual({ ok: true, difference: 0 });
    // Nothing is left to count there: it is no longer offered.
    expect((await cashDrawer(owner, branch)).branches.map((b) => b.id)).not.toContain(branch);
    expect(await closeDay(owner, branch, { opening: null, counted: 0, kept: null, reason: null, cash: 0 })).toEqual({ ok: false, reason: 'notFound' });
  });

  it('counts what a supplier was paid from the drawer, and what was put back (decision 441)', async () => {
    const branch = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'معرض يدفع', kind: 'showroom' } }))).id;
    const by = { branchId: branch, kind: 'supplier' as const, nameAr: 'مؤسسة النجد', nameEn: null, staffId: owner.staffId };
    const pay = (amount: number, entityId = randomUUID()) => withTenant(shop.tenantId, (tx) => payFromDrawer(tx, { ...by, amount, entityId, at: new Date() }));
    const held = () => withTenant(shop.tenantId, async (tx) => (await drawersToPayFrom(tx)).find((d) => d.id === branch)?.held);
    // Before its first close nobody said what the drawer started with: nothing is refused.
    await abayaOrder(branch, { amount: 10_000, method: 'cash' });
    expect(await held()).toBeNull();
    const first = randomUUID();
    expect(await pay(12_000, first)).toEqual({ ok: true });
    const drawer = await cashDrawer(owner, branch);
    expect(drawer).toMatchObject({ cash: -2_000, totals: { cashIn: 10_000, cashOut: 0, paidOut: 12_000 }, moves: [{ kind: 'supplier', amount: -12_000, nameAr: 'مؤسسة النجد', corrected: false, correction: false, staffNameAr: owner.nameAr }] });
    // The close asks for the figures as they are now, and covers it.
    const input = { opening: 5_000, counted: 3_000, kept: 3_000, reason: null, cash: 10_000 };
    expect(await closeDay(owner, branch, input)).toEqual({ ok: false, reason: 'changed' });
    expect(await closeDay(owner, branch, { ...input, cash: -2_000 })).toEqual({ ok: true, difference: 0 });
    expect(await cashDrawer(owner, branch)).toMatchObject({ cash: 0, moves: [], last: { cashIn: 10_000, paidOut: 12_000, expected: 3_000 } });

    // From then on, no more leaves it than it should hold.
    expect(await held()).toBe(3_000);
    expect(await pay(3_001)).toEqual({ ok: false, reason: 'notEnough', held: 3_000 });
    const second = randomUUID();
    expect(await pay(1_000, second)).toEqual({ ok: true });
    // Neither was paid after all: the cash is back, and the next close counts it.
    const back = (entityId: string) => withTenant(shop.tenantId, (tx) => putBackInDrawer(tx, { entityId, correctedBy: randomUUID(), staffId: owner.staffId, at: new Date() }));
    await back(second);
    await back(first);
    expect(await cashDrawer(owner, branch)).toMatchObject({ cash: 12_000, totals: { cashIn: 12_000, paidOut: 0 } });
    expect((await cashDrawer(owner, branch)).moves.map((m) => [m.amount, m.corrected, m.correction])).toEqual([[-1_000, true, false], [1_000, false, true], [12_000, false, true]]);
    // Once is enough: asked again, nothing more goes in.
    await back(first);
    expect((await cashDrawer(owner, branch)).moves).toHaveLength(3);
    // A workshop has no drawer, nor has another shop's showroom.
    const workshop = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'ورشة', kind: 'workshop' } }))).id;
    expect(await withTenant(shop.tenantId, (tx) => payFromDrawer(tx, { ...by, branchId: workshop, amount: 100, entityId: randomUUID(), at: new Date() }))).toEqual({ ok: false, reason: 'noDrawer' });
    expect(await withTenant(other.tenantId, (tx) => payFromDrawer(tx, { ...by, amount: 100, entityId: randomUUID(), at: new Date() }))).toEqual({ ok: false, reason: 'noDrawer' });
  });

  it('is for the owner, at a showroom of their own shop', async () => {
    await expect(cashDrawer(reception, room)).rejects.toBeInstanceOf(PermissionError);
    await expect(closeDay(reception, room, { opening: null, counted: 0, kept: null, reason: null, cash: 0 })).rejects.toBeInstanceOf(PermissionError);
    const workshop = (await withTenant(shop.tenantId, (tx) => tx.branch.create({ data: { nameAr: 'الورشة', kind: 'workshop' } }))).id;
    expect(await closeDay(owner, workshop, { opening: null, counted: 0, kept: null, reason: null, cash: 0 })).toEqual({ ok: false, reason: 'notFound' });
    expect(await closeDay(foreign, room, { opening: null, counted: 0, kept: null, reason: null, cash: 0 })).toEqual({ ok: false, reason: 'notFound' });
    expect(await closeDay(owner, 'not-an-id', { opening: null, counted: 0, kept: null, reason: null, cash: 0 })).toEqual({ ok: false, reason: 'notFound' });
    // Another shop's owner sees its own showrooms, never this one's.
    expect((await cashDrawer(foreign, room)).branch?.id).not.toBe(room);
  });

  it('the database keeps closes as they were made, and their figures consistent', async () => {
    const id = (await cashDrawer(owner, room)).last?.id ?? '';
    await expect(withTenant(shop.tenantId, (tx) => tx.cashClose.update({ where: { id }, data: { counted: 1 } }))).rejects.toThrow();
    await expect(withTenant(shop.tenantId, (tx) => tx.cashClose.delete({ where: { id } }))).rejects.toThrow();
    await expect(
      withTenant(shop.tenantId, (tx) =>
        tx.cashClose.create({
          data: { branchId: room, day: new Date('2026-01-01'), openingFloat: 0, cashIn: 100, cashOut: 0, mada: 0, bank: 0, expected: 100, counted: 90, difference: -10, kept: 0, staffId: owner.staffId },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(shop.tenantId, (tx) =>
        tx.cashClose.create({
          data: { branchId: room, day: new Date('2026-01-02'), openingFloat: 0, cashIn: 100, cashOut: 0, mada: 0, bank: 0, expected: 90, counted: 90, difference: 0, kept: 0, staffId: owner.staffId },
        }),
      ),
    ).rejects.toThrow();
    // A payment is covered by one close only.
    const close = await withTenant(shop.tenantId, (tx) => tx.cashClosePayment.findFirstOrThrow({ where: { closeId: id } }));
    const another = await withTenant(shop.tenantId, (tx) =>
      tx.cashClose.create({
        data: { branchId: room, day: new Date('2026-01-03'), openingFloat: 0, cashIn: 0, cashOut: 0, mada: 0, bank: 0, expected: 0, counted: 0, difference: 0, kept: 0, staffId: owner.staffId },
      }),
    );
    await expect(withTenant(shop.tenantId, (tx) => tx.cashClosePayment.create({ data: { closeId: another.id, paymentId: close.paymentId } }))).rejects.toThrow();
    // Nor does what left the drawer change, or go.
    const move = await withTenant(shop.tenantId, (tx) => tx.drawerMove.findFirstOrThrow({ select: { id: true } }));
    await expect(withTenant(shop.tenantId, (tx) => tx.drawerMove.update({ where: { id: move.id }, data: { amount: -1 } }))).rejects.toThrow();
    await expect(withTenant(shop.tenantId, (tx) => tx.drawerMove.delete({ where: { id: move.id } }))).rejects.toThrow();
  });
});
