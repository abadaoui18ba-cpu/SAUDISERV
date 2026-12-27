/**
 * A person measured again after their order was taken (decision 354), through the real services as
 * the app's database role: who is asked, on the order and on the customer's page; using the new
 * measurements or keeping the earlier ones; what the workshop's screen then says; and when it is too
 * late, already answered, or not theirs to answer.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, riyadhDay } from '@/domain/calendar';
import type { Measurements } from '@/domain/measurements';
import type { Role } from '@/domain/roles';
import { saveDirectGarment } from '@/server/catalog';
import { saveMeasurements, saveQuickCheck } from '@/server/customers';
import { cancelOrder, createOrder, getOrder } from '@/server/orders';
import { advancePiece, takePiece, workerQueue } from '@/server/production';
import { answerMeasurements, openWithEarlier } from '@/server/remeasured';
import { withTenant } from '@/server/tenant';
import { PermissionError, type Viewer } from '@/server/viewer';
import { createShop, dropShops, type TestShop } from './helpers';

let shop: TestShop;
let other: TestShop;
let owner: Viewer;
let reception: Viewer;
let cutter: Viewer;
let driver: Viewer;
let foreign: Viewer;
let abaya: string;

const MM: Measurements = { length: 1480, shoulder: 470, sleeve: 620, chest: 1120, waist: 1040, hip: 1100, neck: 410, cuff: 240, hem: 620 };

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

interface Taken {
  customerId: string;
  profileId: string;
  orderId: string;
  number: number;
  itemId: string;
}

/** A person measured yesterday, with an order of two abayas taken today. */
async function orderTaken(): Promise<Taken> {
  const { customerId, profileId } = await withTenant(shop.tenantId, async (tx) => {
    const customer = await tx.customer.create({
      data: { name: 'خالد الحربي', nameKey: 'خالد الحربي', mobile: `+9665${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, homeBranchId: shop.branchId },
    });
    const profile = await tx.customerProfile.create({ data: { customerId: customer.id, name: 'خالد الحربي', relation: 'self' } });
    await tx.measurementSet.create({ data: { profileId: profile.id, takenById: shop.staffId, source: 'body', takenAt: new Date(Date.now() - 86_400_000), ...MM } });
    return { customerId: customer.id, profileId: profile.id };
  });
  const taken = await createOrder(reception, {
    customerId,
    profileId,
    branchId: shop.branchId,
    source: { kind: 'garment', garmentTypeId: abaya, addOnIds: [] },
    quantity: 2,
    rush: false,
    note: null,
    promisedOn: addDays(riyadhDay(new Date()), 10),
    shownTotal: 72_000,
    deposit: null,
    fitting: null,
    delivery: null,
  });
  if (!taken.ok) throw new Error(`order not taken: ${JSON.stringify(taken)}`);
  const item = await withTenant(shop.tenantId, (tx) => tx.orderItem.findFirstOrThrow({ where: { orderId: taken.id }, select: { id: true } }));
  return { customerId, profileId, orderId: taken.id, number: taken.number, itemId: item.id };
}

/** Measured again at the counter, in centimetres. */
async function measureAgain(o: Taken, change: Partial<Record<keyof Measurements, number>>, source: 'body' | 'sample' = 'body'): Promise<string> {
  const mm = { ...MM, ...change };
  const typed = Object.fromEntries(Object.entries(mm).map(([k, v]) => [k, String(v / 10)])) as Record<keyof Measurements, string>;
  const saved = await saveMeasurements(reception, o.customerId, o.profileId, { typed, unit: 'cm', source, basedOn: null });
  if (!saved.ok) throw new Error(`not saved: ${JSON.stringify(saved)}`);
  return saved.setId;
}

const order = async (o: Taken, viewer = reception) => {
  const view = await getOrder(viewer, String(o.number));
  if (!view) throw new Error('no order');
  return view;
};

beforeAll(async () => {
  [shop, other] = [await createShop('R1'), await createShop('R2')];
  [owner, reception, cutter, driver] = [await viewerAs(shop, 'owner'), await viewerAs(shop, 'reception'), await viewerAs(shop, 'cutter'), await viewerAs(shop, 'driver')];
  foreign = await viewerAs(other, 'owner');
  const saved = await saveDirectGarment(owner, null, { kind: 'other', nameAr: 'عباية', nameEn: 'Abaya', price: '360', workDays: '6', active: true });
  if (!saved.ok) throw new Error(JSON.stringify(saved));
  abaya = saved.id;
});

afterAll(async () => {
  await dropShops([shop.tenantId, other.tenantId]);
});

describe('measured again after the order was taken', () => {
  it('asks on the order and on the customer’s page, and changes nothing by itself', async () => {
    const o = await orderTaken();
    expect((await order(o)).newer).toBeNull();
    expect(await openWithEarlier(reception, o.customerId)).toEqual([]);

    const setId = await measureAgain(o, { chest: 1140, length: 1490 });
    const changes = [
      { measure: 'length', from: 1480, to: 1490 },
      { measure: 'chest', from: 1120, to: 1140 },
    ];
    const view = await order(o);
    expect(view.newer).toEqual({ setId, takenAt: expect.any(Date), changes, started: false });
    expect(view.items[0]?.measurements).toMatchObject({ values: MM, was: null });
    expect(await openWithEarlier(reception, o.customerId)).toEqual([
      { setId, takenAt: expect.any(Date), changes, started: false, orderId: o.orderId, number: o.number, profileId: o.profileId, stage: 'new', items: [{ quantity: 2, garment: expect.objectContaining({ nameAr: 'عباية' }) }] },
    ]);

    // The driver sees no measurements, so isn't asked; the workshop is told to ask.
    expect((await order(o, driver)).newer).toBeNull();
    await expect(openWithEarlier(driver, o.customerId)).rejects.toThrow(PermissionError);
    await advancePiece(owner, o.itemId, 'new');
    expect((await order(o)).newer?.started).toBe(true);
    const card = (await workerQueue(cutter, cutter.staffId))?.waiting.find((c) => c.itemId === o.itemId);
    expect(card).toMatchObject({ measurements: MM, was: null, measuredAgainAt: expect.any(Date) });
  });

  it('uses the new ones: the piece is made from them, the workshop sees what they were, and the timeline says so without the values', async () => {
    const o = await orderTaken();
    const setId = await measureAgain(o, { chest: 1140 });
    const send = { key: randomUUID(), print: 'a' };
    const answered = { ok: true, number: o.number, customerId: o.customerId, profileId: o.profileId };
    expect(await answerMeasurements(reception, o.orderId, setId, true, send)).toEqual(answered);
    // Pressed again after the connection dropped: the same answer, once in the timeline.
    expect(await answerMeasurements(reception, o.orderId, setId, true, send)).toEqual(answered);

    const view = await order(o);
    expect(view.newer).toBeNull();
    expect(view.items[0]?.measurements).toMatchObject({ setId, values: { ...MM, chest: 1140 }, was: { values: MM, at: expect.any(Date) } });
    expect(await openWithEarlier(reception, o.customerId)).toEqual([]);
    expect(view.events.filter((e) => e.detail.kind === 'measurements_changed').map((e) => e.detail)).toEqual([
      { kind: 'measurements_changed', takenAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT/), use: true },
    ]);
    const stored = await withTenant(shop.tenantId, (tx) => tx.orderEvent.findMany({ where: { orderId: o.orderId, kind: 'measurements_changed' }, select: { data: true, note: true } }));
    expect(JSON.stringify(stored)).not.toMatch(/1140|1120|chest/);

    await advancePiece(owner, o.itemId, 'new');
    await takePiece(cutter, o.itemId, 'cut', cutter.staffId);
    const card = (await workerQueue(cutter, cutter.staffId))?.mine.find((c) => c.itemId === o.itemId);
    expect(card).toMatchObject({ measurements: { ...MM, chest: 1140 }, was: { mm: MM, at: expect.any(Date) }, measuredAgainAt: null });
  });

  it('keeps the earlier ones, and asks again only when the person is measured once more', async () => {
    const o = await orderTaken();
    const setId = await measureAgain(o, { sleeve: 640 });
    expect(await answerMeasurements(owner, o.orderId, setId, false)).toMatchObject({ ok: true });
    const view = await order(o);
    expect(view.newer).toBeNull();
    expect(view.items[0]?.measurements).toMatchObject({ values: MM, was: null });
    expect(view.events[0]?.detail).toMatchObject({ kind: 'measurements_changed', use: false });
    // Answered already.
    expect(await answerMeasurements(owner, o.orderId, setId, true)).toEqual({ ok: false, reason: 'changed' });

    const check = await saveQuickCheck(reception, o.customerId, o.profileId, { length: '148', chest: '112', sleeve: '65' });
    if (!check.ok) throw new Error(JSON.stringify(check));
    expect((await order(o)).newer).toMatchObject({ setId: check.setId, changes: [{ measure: 'sleeve', from: 620, to: 650 }] });
    // The page opened before the second time asked about the first set.
    expect(await answerMeasurements(owner, o.orderId, setId, true)).toEqual({ ok: false, reason: 'changed' });
  });

  it('has nothing to ask when the check found the same values', async () => {
    const o = await orderTaken();
    const check = await saveQuickCheck(reception, o.customerId, o.profileId, { length: '148', chest: '112', sleeve: '62' });
    expect(check).toMatchObject({ ok: true });
    expect((await order(o)).newer).toBeNull();
    expect(await openWithEarlier(reception, o.customerId)).toEqual([]);
  });

  it('is only for those who take orders, in their own shop, while the order is in work', async () => {
    const o = await orderTaken();
    const setId = await measureAgain(o, { chest: 1140 });
    await expect(answerMeasurements(driver, o.orderId, setId, true)).rejects.toThrow(PermissionError);
    await expect(answerMeasurements(cutter, o.orderId, setId, true)).rejects.toThrow(PermissionError);
    expect(await answerMeasurements(foreign, o.orderId, setId, true)).toEqual({ ok: false, reason: 'notFound' });
    expect(await answerMeasurements(reception, 'x', setId, true)).toEqual({ ok: false, reason: 'notFound' });
    expect(await openWithEarlier(foreign, o.customerId)).toEqual([]);

    expect(await cancelOrder(reception, o.orderId, { reason: 'غيّر رأيه', refund: null })).toMatchObject({ ok: true });
    expect((await order(o)).newer).toBeNull();
    expect(await answerMeasurements(reception, o.orderId, setId, true)).toEqual({ ok: false, reason: 'closed' });
  });

  it('is past once the piece is ready', async () => {
    const o = await orderTaken();
    for (const stage of ['new', 'cut', 'sew', 'fin', 'qc'] as const) expect(await advancePiece(owner, o.itemId, stage)).toMatchObject({ ok: true });
    const setId = await measureAgain(o, { chest: 1140 });
    expect((await order(o)).newer).toBeNull();
    expect(await openWithEarlier(reception, o.customerId)).toEqual([]);
    expect(await answerMeasurements(reception, o.orderId, setId, true)).toEqual({ ok: false, reason: 'closed' });
  });
});
